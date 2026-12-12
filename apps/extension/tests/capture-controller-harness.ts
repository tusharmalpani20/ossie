// Each scenario runs in a fresh process: Chrome globals/controller state cannot leak.
import assert from "node:assert/strict";
import { CaptureController } from "../src/capture-controller";
import { CaptureStorage, CAPTURE_STORAGE_KEY, type CaptureStorageAdapter } from "../src/capture-storage";
import { CaptureError, type CaptureTransport } from "../src/capture-transport";
import { CapturePageNavigationError, CapturePageRateLimitError } from "../src/capture-page";
import type { CaptureScope, CapturePageEvent, PageBinding, PageSnapshot, ServerCaptureReceipt } from "../src/capture-types";

const scenario = Bun.argv[2]!;
const extensionId = "a".repeat(32);
(globalThis as unknown as { chrome: unknown }).chrome = { runtime: { id: extensionId } };
const ids = {
  instance: "01K6DECKBR89TE8WT9PS38EVK1", actor: "01K6DECKBR89TE8WT9PS38EVK2", organization: "01K6DECKBR89TE8WT9PS38EVK3",
  project: "01K6DECKBR89TE8WT9PS38EVK4", session: "01K6DECKBR89TE8WT9PS38EVK5", action: "01K6DECKBR89TE8WT9PS38EVK6",
  asset: "01K6DECKBR89TE8WT9PS38EVK7", content: "01K6DECKBR89TE8WT9PS38EVK8",
};
const scope: CaptureScope = { instanceId: ids.instance, actorId: ids.actor, organizationId: ids.organization, projectId: ids.project, kind: "document", origin: "http://localhost:4000", instanceLabel: "Local", organizationName: "Organization", projectName: "Project" };
const time = "2026-10-02T12:00:00.000Z";
// This harness owns its process, so receipt expiry and event time share one fixed clock.
Date.now = () => Date.parse(time);
let server: ServerCaptureReceipt = { id: ids.session, instanceId: ids.instance, origin: scope.origin, organizationId: ids.organization, projectId: ids.project, kind: "document", state: "active", revision: 1, confirmedCount: 0, startedAt: time, updatedAt: time, recoveryDeadline: "2026-11-01T12:00:00.000Z", contentId: null, finishedAt: null };
let stored: Record<string, unknown> = {};
let quotaFails = false;
const writes: Record<string, unknown>[] = [];
let writing: ((value: Record<string, unknown>) => Promise<void>) | null = null;
const adapter: CaptureStorageAdapter = {
  get: async () => structuredClone(stored),
  set: async value => { if (quotaFails) throw new Error("Synthetic quota failure"); stored = { ...stored, ...structuredClone(value) }; writes.push(structuredClone(value)); if(writing)await writing(value); },
  remove: async key => { if (quotaFails) throw new Error("Synthetic quota failure"); delete stored[key]; },
};
const storage = new CaptureStorage(adapter);
const snapshot: PageSnapshot = { href: "https://synthetic.test/", title: "Synthetic", viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 0 } };
const pngDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
let binding!: PageBinding;
let screenshots = 0, binds = 0;
const enabled: boolean[] = [];
const released: (PageBinding | null)[] = [];
let pixels: (() => Promise<string>) | null = null;
let tabRead: (() => Promise<void>) | null = null;
let documentReplaced = false;
let currentDocumentUrl = snapshot.href, currentDocumentId = 'synthetic-document';
let currentTabId = 7;
let bindRead: (() => Promise<void>) | null = null;
const documentChecks: PageBinding[] = [];
const browser = {
  currentTab: async () => { await tabRead?.(); return { id: currentTabId, windowId: 9, url: currentDocumentUrl, title: snapshot.title }; },
  bindCapturePage: async (tabId: number, windowId: number, nonce: string, origin?: string) => {
    // The actual page driver requires a cryptographically random32byte nonce.
    assert.match(nonce, /^[A-Za-z0-9_-]{43}$/);
    const documentUrl = currentDocumentUrl, documentId = currentDocumentId;
    if (origin && new URL(documentUrl).origin !== origin) throw new Error("The site changed.");
    binds++; await bindRead?.();
    binding = { tabId, windowId, documentId, nonce, documentUrl };
    return { binding, snapshot: structuredClone(snapshot) };
  },
  setCapturePageEnabled: async (_binding: PageBinding, value: boolean) => { enabled.push(value); },
  verifyCapturePageDocument: async (page: PageBinding) => {
    documentChecks.push(page);
    if (documentReplaced) throw new Error("The document changed.");
  },
  releaseCapturePage: async (page: PageBinding | null, keepBadgeLocator = false) => {
    const record = await storage.read();
    assert(keepBadgeLocator || !record || record.saved, "An early handoff must preserve the replacement indicator locator");
    released.push(page);
  },
  capturePagePixels: async (_binding: PageBinding, _snapshot: PageSnapshot, current: () => boolean) => {
    screenshots++; assert.equal(current(), true);
    return pixels ? pixels() : pngDataUrl;
  },
};
function sender(change: Partial<chrome.runtime.MessageSender> = {}): chrome.runtime.MessageSender {
  return { id: extensionId, tab: { id: binding.tabId, windowId: binding.windowId } as chrome.tabs.Tab, frameId: 0, documentId: binding.documentId, ...change };
}
const metadata = { instruction: "Click button", pageTitle: "Synthetic", sourceUrl: snapshot.href, viewport: snapshot.viewport, click: { x: 0.25, y: 0.75 }, target: { tag: "button", role: "button" }, capturedAt: time };
function event(): CapturePageEvent { return { action: "captureEvent", nonce: binding.nonce, event: "click", metadata: structuredClone(metadata), snapshot: structuredClone(snapshot) }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { resolve, promise }; }
type Call = { path: string; body: unknown };
const calls: Call[] = [];
const actionResult = { action: { id: ids.action, assetId: ids.asset, captureSessionId: ids.session, projectId: ids.project }, confirmedCount: 1 };
let upload: ((path: string, body: FormData) => Promise<unknown>) | null = null;
let finish: ((body: unknown) => Promise<unknown>) | null = null;
let savedAction: typeof actionResult | null = null;
let finishResult: { content: { id: string; projectId: string; kind: string; title: string } } | null = null;
let finishStatusUnavailable = false;
let reviewPage: unknown;
const fakeNetwork = {
  json: async <T>(actualScope: CaptureScope, path: string, body?: unknown): Promise<T> => {
    assert.deepEqual(actualScope, scope, "Every request must retain its original frozen scope");
    calls.push({ path, body });
    if (path.endsWith("/capture-sessions") && body) return { captureSession: structuredClone(server) } as T;
    if (body instanceof FormData) {
      const retained = await storage.read();
      assert(retained?.pendingAction, "Screenshot and exact operation must be durable before upload");
      assert(path.endsWith(retained.pendingAction.operationId));
      assert.equal(body.get("metadata"), JSON.stringify(retained.pendingAction.metadata));
      assert.deepEqual(Buffer.from(await (body.get("screenshot") as Blob).arrayBuffer()), Buffer.from(pngDataUrl.slice(22), "base64"));
      if (upload) return await upload(path, body) as T;
      savedAction = structuredClone(actionResult); server = { ...server, revision: 2, confirmedCount: 1 };
      return structuredClone(actionResult) as T;
    }
    if (path.includes('/actions?page=')) return reviewPage as T;
    if (/\/actions\//.test(path)) return { ...(savedAction ?? { action: null }) } as T;
    if (/\/finish-operations\//.test(path)) {
      if (finishStatusUnavailable) throw new CaptureError("Synthetic reconciliation unavailable", 403);
      return structuredClone(finishResult ?? { content: null }) as T;
    }
    if (path.endsWith("/finish") && body) {
      const retained = await storage.read(); assert.deepEqual(retained?.finish?.proposal, body, "Finish proposal must precede request durably");
      if (finish) return await finish(body) as T;
      finishResult = { content: { id: ids.content, projectId: ids.project, kind: "document", title: "Reviewed" } };
      return structuredClone(finishResult) as T;
    }
    if (body && /\/(pause|resume|discard)$/.test(path)) {
      const action = path.split("/").at(-1)!;
      server = { ...server, state: action === "resume" ? "active" : action === "discard" ? "discarded" : "paused", revision: server.revision + 1 };
      return { captureSession: structuredClone(server) } as T;
    }
    if (path.endsWith(ids.session)) return { captureSession: structuredClone(server) } as T;
    throw new Error("Unexpected fixture network request");
  },
  preview: async () => ({ dataUrl: "data:image/webp;base64,fixture" }),
};
const transport = fakeNetwork as unknown as CaptureTransport;
const controller = new CaptureController(storage, transport, async () => structuredClone(scope), browser);
await controller.start("document");
assert.equal((await controller.state())?.status, "recording");

if (scenario === "shortcut-review") {
  await controller.event(event(), sender());
  await controller.toggleRecordingShortcut();
  assert.equal((await controller.state())?.status, "paused");
  await controller.toggleRecordingShortcut();
  assert.equal((await controller.state())?.status, "recording");
  await controller.review();
  const reviewed = await controller.state();
  assert.equal(reviewed?.status, "reviewing");
  await controller.toggleRecordingShortcut();
  assert.deepEqual(await controller.state(), reviewed);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
} else if (scenario === "badge-review" || scenario === "badge-empty") {
  const finishBadge = { action: "captureEvent", event: "review", nonce: binding.nonce } as const;
  await assert.rejects(() => controller.event(finishBadge, sender({documentId: "other"})));
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
  if (scenario === "badge-review") {
    await controller.event(event(), sender());
    assert.equal((await controller.state())?.progress?.latest[0]?.instruction, "Click button");
  }
  const pendingReview = controller.event(finishBadge, sender());
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  await pendingReview;
  await controller.event({ ...finishBadge, event: "controls" }, sender());
  assert.equal((await controller.state())?.status, scenario === "badge-empty" ? "paused" : "reviewing");
  assert.equal(finishResult, null);
} else if (scenario.startsWith('retake-')) {
  await controller.event(event(), sender());await controller.review();
  const original={id:ids.action,assetId:ids.asset,sequence:1,instruction:'Click button',pageTitle:'Synthetic',sourceUrl:snapshot.href,viewport:{width:800,height:600},click:{x:.25,y:.75},capturedAt:time};
  reviewPage={items:[original],total:1,totalAll:1,page:1,pageSize:25};
  const review={title:'Reviewed title',summary:'Retained summary',actions:[{actionId:ids.action,instruction:'Edited original instruction',altText:'Original alt',includeSourceLink:false,annotations:[{id:ids.asset,type:'box' as const,x:.1,y:.2,width:.3,height:.2,label:'Old image mark'}],redactionOperationId:'11111111-1111-4111-8111-111111111111'}],excluded:[],selectedActionId:ids.action};
  if(scenario==='retake-cancel-race') {
    const entered=deferred<void>(),release=deferred<void>();
    tabRead=async()=>{entered.resolve();await release.promise;};
    const job=controller.armRetake(ids.session,ids.action,review);await entered.promise;
    const cancel=controller.cancelRetake(ids.session,(await storage.read())!.retake!.pending!.operationId);release.resolve();await job;await cancel;
    assert.equal(controller.heartbeat(sender(),binding.nonce).recording,false,'Queued cancellation must stop fresh binding too');
    assert.equal((await storage.read())!.retake!.pending,null);assert.equal(screenshots,1);
  }else {
  await controller.armRetake(ids.session,ids.action,review);
  const armed=(await storage.read())!;
  assert.deepEqual(armed.retake!.review,review);assert.equal(armed.retake!.pending!.sourceActionId,ids.action);
  assert.equal(controller.heartbeat(sender(),binding.nonce).recording,true);
  if(scenario==='retake-restart') {
    const recovered=new CaptureController(storage,transport,async()=>scope,browser);
    assert.equal((await recovered.state())!.status,'paused');
    await assert.rejects(()=>recovered.resume(armed.retake!.pending!.operationId),/authority ended/);
    assert.deepEqual((await storage.read())!.retake,armed.retake);assert.equal(screenshots,1);
  }else if(scenario==='retake-resume') {
    const operationId = armed.retake!.pending!.operationId;
    await assert.rejects(() => controller.discard('different session'), /changed/);
    assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
    await controller.pause();
    await controller.toggleRecordingShortcut();
    assert.equal((await controller.state())!.status, 'paused');
    await assert.rejects(() => controller.resume('previous retake'), /changed/);
    await assert.rejects(() => controller.resume(), /changed/);
    await controller.resume(operationId);
    assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
    await controller.cancelRetake(ids.session, operationId);
    await assert.rejects(() => controller.resume(operationId), /changed/);
    assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
    assert.deepEqual((await storage.read())!.retake!.review, review);
  }else if(scenario==='retake-cancel') {
    await controller.cancelRetake(ids.session, armed.retake!.pending!.operationId);
    assert.equal(controller.heartbeat(sender(),binding.nonce).recording,false);
    assert.equal((await storage.read())!.retake!.pending,null);
    assert.deepEqual((await storage.read())!.retake!.review,review);assert.equal(screenshots,1);
  }else {
    const candidateId='01K6DECKBR89TE8WT9PS38EVK9';
    let retakeUploads=0;
    upload=async(path)=>{assert.equal((await controller.state())!.retakeUploading,true);
      await assert.rejects(()=>controller.discard(armed.serverReceipt!.id), /Wait for the retake upload/);
      retakeUploads++;assert(path.endsWith(armed.retake!.pending!.operationId));server={...server,revision:server.revision+1,confirmedCount:2};savedAction={action:{...actionResult.action,id:candidateId},confirmedCount:2};if(scenario==='retake-lost-ack')throw new CaptureError('Synthetic lost Retake acknowledgement');return savedAction;};
    if(scenario==='retake-lost-ack') await assert.rejects(()=>controller.event(event(),sender()),/Synthetic lost Retake acknowledgement/);
    else await controller.event(event(),sender());
    if(scenario==='retake-lost-ack') {
      assert.equal((await controller.state())!.retakeUploading,undefined);
      assert.equal((await storage.read())!.pendingAction!.operationId,armed.retake!.pending!.operationId);
      const recovered=new CaptureController(storage,transport,async()=>scope,browser);
      await recovered.check();assert.equal(retakeUploads,1);assert.equal(screenshots,2);
      assert.equal((await recovered.state())!.canRetake,false);
    }
    const captured=(await storage.read())!;
    assert.equal(controller.heartbeat(sender(),binding.nonce).recording,false);
    assert.equal(captured.localState,'reviewing');assert.equal(captured.pendingAction,null);
    assert.equal(captured.retake!.pending,null);assert.equal(captured.retake!.results[0]!.candidateActionId,candidateId);
    assert.equal(captured.retake!.results[0]!.choice,null);
    assert.deepEqual(captured.retake!.review.actions,review.actions);
    await assert.rejects(()=>controller.finish({title:'Reviewed',summary:'',actions:review.actions}),/retake/i);
    if(scenario==='retake-choice-candidate'||scenario==='retake-choice-original') {
      reviewPage={items:[original,{...original,id:candidateId,sequence:2,viewport:{width:1024,height:768},click:{x:.6,y:.4}}],total:2,totalAll:2,page:1,pageSize:25};
      const choice=scenario==='retake-choice-candidate'?'candidate':'original';
      const fields=choice==='candidate'?{instruction:review.actions[0]!.instruction,altText:'',includeSourceLink:false}:undefined;
      await controller.chooseRetake(ids.session,armed.retake!.pending!.operationId,choice,fields);
      const selected=(await storage.read())!.retake!;
      assert.equal(selected.results[0]!.choice,choice);
      assert.equal(selected.review.title,review.title);assert.equal(selected.review.summary,review.summary);
      assert.deepEqual(selected.review.actions,choice==='candidate'?[{actionId:candidateId,...fields!}]:review.actions);
      assert.equal(selected.review.selectedActionId,choice==='candidate'?candidateId:ids.action);
      await assert.rejects(()=>controller.chooseRetake(ids.session,armed.retake!.pending!.operationId,choice,fields),/unresolved retake/);
    }
  }
  }
} else if (scenario === "pause") {
  const entered = deferred<void>(), release = deferred<unknown>();
  upload = async () => { entered.resolve(); return release.promise; };
  const pending = controller.event(event(), sender()); await entered.promise;
  assert.equal((await storage.read())?.pendingAction !== null, true);
  const paused = controller.pause();
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false, "Pause must bypass a stalled network queue synchronously");
  assert.equal(enabled.at(-1), false);
  assert.equal((await controller.state())?.pending, true);
  server = { ...server, revision: 2, confirmedCount: 1 }; release.resolve(actionResult);
  await pending; await paused;
  assert.equal((await controller.state())?.status, "paused");
  assert.equal((await storage.read())?.pendingAction, null);
} else if (scenario === "restart") {
  const original = await storage.read(); assert(original);
  assert.equal((await controller.state())?.canResume, true);
  const restarted = new CaptureController(new CaptureStorage(adapter), transport, async () => structuredClone(scope), browser);
  assert.equal((await restarted.state())?.status, "paused");
  assert.equal((await restarted.state())?.canResume, false);
  assert.equal(restarted.heartbeat(sender(), binding.nonce).recording, false);
  await assert.rejects(() => restarted.resume(), /authority ended|restarted/);
  assert.equal(binds, 1, "Stored tab numbers cannot silently rebind after restart");
  assert.equal((await storage.read())?.createOperationId, original.createOperationId);
  assert.equal((await restarted.state())?.canContinueOnTab, true);
  const rebound = await restarted.continueOnTab(ids.session);
  assert.equal(rebound?.status, 'recording');
  assert.equal(rebound?.session?.id, ids.session);
  assert.equal(binds, 2);
  assert.deepEqual(released, [null], "Use the cleanup locator only after an explicit handoff");
  assert.equal(JSON.stringify(stored).includes('"tabId"'), false);
} else if (scenario === "quota") {
  const before = structuredClone(stored); quotaFails = true;
  await assert.rejects(() => controller.event(event(), sender()), /storage|capture/i);
  assert.equal(calls.filter(call => call.body instanceof FormData).length, 0);
  assert.deepEqual(stored, before, "Quota failure preserves the last durable recovery item");
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
} else if (scenario === "sender") {
  for (const bad of [sender({ id: "b".repeat(32) }), sender({ frameId: 1 }), sender({ documentId: "new-document" }), sender({ tab: { id: 8, windowId: 9 } as chrome.tabs.Tab })]) {
    await assert.rejects(() => controller.event(event(), bad), /not bound/);
  }
  await assert.rejects(() => controller.event({ ...event(), nonce: "different" }, sender()), /not bound/);
  assert.equal(screenshots, 0); assert.equal(calls.filter(call => call.body instanceof FormData).length, 0);
  controller.tabChanged(8, 9);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
} else if (scenario === "lost-ack") {
  upload = async () => { savedAction = structuredClone(actionResult); server = { ...server, revision: 2, confirmedCount: 1 }; throw new CaptureError("Synthetic lost acknowledgement"); };
  await assert.rejects(() => controller.event(event(), sender()), /lost acknowledgement/);
  const original = (await storage.read())?.pendingAction; assert(original);
  assert.equal((await controller.state())?.canContinueOnTab, false);
  await assert.rejects(() => controller.continueOnTab(ids.session), /pending work/);
  await controller.check();
  assert.equal(calls.filter(call => call.body instanceof FormData).length, 1, "An existing action receipt must prevent re-upload");
  assert(calls.some(call => call.path.endsWith('/actions/' + original.operationId) && call.body === undefined));
  assert.equal((await storage.read())?.pendingAction, null);
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
} else if (scenario === "absent-replay") {
  upload = async () => { throw new CaptureError("Synthetic interrupted submission"); };
  await assert.rejects(() => controller.event(event(), sender()));
  const original = (await storage.read())?.pendingAction; assert(original);
  upload = null;
  const offset = calls.length;
  await controller.check();
  const recovery = calls.slice(offset);
  assert.equal(recovery[0]?.path.endsWith('/actions/' + original.operationId), true); assert.equal(recovery[0]?.body, undefined);
  const replay = recovery.find(call => call.body instanceof FormData); assert(replay);
  assert.equal(replay.path.endsWith(original.operationId), true);
  assert.equal((await storage.read())?.pendingAction, null);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  assert.equal((await controller.state())?.status, "paused");
} else if (scenario === "pause-pixels") {
  const entered = deferred<void>(), release = deferred<string>();
  pixels = async () => { entered.resolve(); return release.promise; };
  const pending = controller.event(event(), sender()); await entered.promise;
  const paused = controller.pause(); assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  release.resolve(pngDataUrl); await assert.rejects(() => pending, /interrupted/); await paused;
  assert.equal((await storage.read())?.pendingAction, null); assert.equal(calls.filter(call => call.body instanceof FormData).length, 0);
} else if (scenario === 'finish-freeze-queued' || scenario === 'finish-freeze-write') {
  await controller.event(event(),sender());await controller.review();
  const entered=deferred<void>(),release=deferred<void>();
  writing=async value=>{if((value[CAPTURE_STORAGE_KEY] as {finish:unknown}).finish){entered.resolve();await release.promise;}};
  finish=async()=>{throw new CaptureError('Synthetic lost Finish acknowledgement');};
  const proposal={title:'Reviewed',summary:'',actions:[{actionId:ids.action,instruction:'Click button',altText:'Synthetic page',
    annotations:[{id:ids.asset,type:'box' as const,x:.1,y:.2,width:.3,height:.2,label:'  Original <mark> 🐙  '},
      {id:ids.content,type:'blur' as const,x:.5,y:.6,width:.1,height:.2,label:'Visual blur'}]}]};
  const original=structuredClone(proposal);
  const pending=controller.finish(proposal);const rejected=pending.then(()=>null,error=>error);
  if(scenario==='finish-freeze-queued'){proposal.actions[0]!.annotations.reverse();proposal.actions[0]!.annotations[0]!.label='Changed before queued read';}
  await entered.promise;
  proposal.actions[0]!.annotations.reverse();proposal.actions[0]!.annotations[0]!.x=.7;
  writing=null;release.resolve();assert.match(String(await rejected),/lost Finish/);
  const restarted=await new CaptureStorage(adapter).read({restart:true});assert(restarted?.finish);
  assert.deepEqual(restarted.finish.proposal.actions,original.actions);
  assert.deepEqual(calls.find(call=>call.path.endsWith('/finish')&&call.body)?.body,restarted.finish.proposal);
  finish=null;const offset=calls.length;await controller.checkFinish();
  assert(calls[offset]?.path.endsWith('/finish-operations/'+restarted.finish.operationId));
  assert.deepEqual(calls.slice(offset).find(call=>call.path.endsWith('/finish')&&call.body)?.body,restarted.finish.proposal);
  assert.equal((await controller.state())?.status,'saved');
} else if (scenario === "save-removes-badge") {
  await controller.event(event(), sender());
  await controller.review();
  assert.equal(enabled.at(-1), false);
  assert.equal(released.length, 0);
  await controller.finish({ title: "Reviewed", summary: "", actions: [{ actionId: ids.action, instruction: "Click button", altText: "Synthetic page" }] });
  assert.equal((await controller.state())?.status, "saved");
  assert.deepEqual(released, [binding]);
} else if (scenario === "discard-removes-badge") {
  server = { ...server, state: "expired" };
  await controller.discard();
  assert.equal(await controller.state(), null);
  assert.deepEqual(released, [binding]);
} else if (scenario === "restart-discard-removes-badge") {
  await controller.pause();
  const recovered = new CaptureController(new CaptureStorage(adapter), transport, async () => structuredClone(scope), browser);
  assert.equal(recovered.heartbeat(sender(), binding.nonce).recording, false);
  await recovered.discard();
  assert.equal(await recovered.state(), null);
  assert.deepEqual(released, [null]);
} else if (scenario === "finish") {
  await controller.event(event(), sender()); await controller.review();
  finish = async () => { throw new CaptureError("Synthetic lost Finish acknowledgement"); };
  const proposal = { title: "Reviewed", summary: "", actions: [{ actionId: ids.action, instruction: "Click button", altText: "Synthetic page", includeSourceLink: false,
    annotations: [{ id: ids.action, type: 'arrow' as const, x: .8, y: .1, endX: .2, endY: .9, label: '  Choose <Workspace> 🐙  ' }] }] };
  await assert.rejects(() => controller.finish(proposal), /lost Finish/);
  const retained = (await storage.read())?.finish; assert(retained);
  assert.equal(retained.proposal.actions[0]?.includeSourceLink, false);
  assert.deepEqual(retained.proposal.actions[0]?.annotations, proposal.actions[0]!.annotations);
  proposal.actions[0]!.annotations[0]!.label = 'Changed caller after submission';
  proposal.actions[0]!.includeSourceLink = true;
  await assert.rejects(() => controller.finish(proposal), /pending/);
  assert.deepEqual((await storage.read())?.finish, retained);
  await assert.rejects(() => controller.finish({ ...proposal, title: "Changed" }), /pending/);
  await assert.rejects(() => controller.discard(), /Finish result/);
  assert.equal(released.length, 0);
  finish = null;
  const offset = calls.length; await controller.checkFinish();
  assert.equal(calls[offset]?.path.endsWith('/finish-operations/' + retained.operationId), true);
  const replay = calls.slice(offset).find(call => call.path.endsWith('/finish') && call.body); assert(replay);
  assert.deepEqual(replay.body, retained.proposal);
  assert.equal((await controller.state())?.status, "saved");
  assert.equal((await storage.read())?.finish, null);
  assert.equal((await controller.state())?.saved?.id, ids.content);
  assert.deepEqual(released, [binding]);
} else if (["finish-409", "finish-422", "finish-retry-rejected", "finish-status-unavailable"].includes(scenario)) {
  await controller.event(event(), sender()); await controller.review();
  const proposal = { title: "Reviewed", summary: "", actions: [{ actionId: ids.action, instruction: "Click button", altText: "Synthetic page" }] };
  const retry = scenario === "finish-retry-rejected";
  finish = async () => { throw new CaptureError("Synthetic rejected proposal", retry ? 0 : scenario === "finish-422" ? 422 : 409); };
  if (scenario === "finish-status-unavailable") {
    finishStatusUnavailable = true;
    await assert.rejects(() => controller.finish(proposal), /reconciliation unavailable/);
    const retained = (await storage.read())?.finish; assert(retained);
    assert.equal((await controller.state())?.finishUnknown, true);
    await assert.rejects(() => controller.finish({ ...proposal, title: "Corrected" }), /pending/);
    assert.equal(calls.filter(call => call.path.endsWith('/finish') && call.body).length, 1);
    assert.deepEqual((await storage.read())?.finish, retained);
  } else {
    if (retry) {
      await assert.rejects(() => controller.finish(proposal), /rejected proposal/);
      assert((await storage.read())?.finish);
      finish = async () => { throw new CaptureError("Synthetic rejected proposal", 422); };
      await controller.checkFinish();
    } else await controller.finish(proposal);
    const submissions = calls.filter(call => call.path.endsWith('/finish') && call.body);
    assert.equal(submissions.length, retry ? 2 : 1, "Definite rejection cannot silently issue a new operation");
    if (retry) assert.deepEqual(submissions[0]!.body, submissions[1]!.body);
    const rejected = submissions[0]!.body as { operationId: string };
    const lastPost = calls.lastIndexOf(submissions.at(-1)!);
    assert.equal(calls[lastPost + 1]?.path.endsWith('/finish-operations/' + rejected.operationId), true);
    assert.equal(calls[lastPost + 1]?.body, undefined);
    assert.equal(calls[lastPost + 2]?.path.endsWith(ids.session), true, "Current session must be read after confirmed absence");
    assert.equal((await controller.state())?.status, "reviewing");
    assert.equal((await controller.state())?.finishUnknown, false);
    assert.match((await controller.state())?.error ?? "", /Review the current steps/);
    assert.equal((await storage.read())?.finish, null);
    await controller.review();
    finish = null;
    await controller.finish({ ...proposal, title: "Corrected" });
    const corrected = calls.filter(call => call.path.endsWith('/finish') && call.body).at(-1)!.body as { operationId: string; title: string };
    assert.notEqual(corrected.operationId, rejected.operationId, "Only explicit corrected Finish gets a new identity");
    assert.equal(corrected.title, "Corrected");
    assert.equal((await controller.state())?.status, "saved");
  }
} else if (scenario === "invalid-finish") {
  await controller.event(event(), sender()); await controller.review();
  await assert.rejects(() => controller.finish({ title: "Reviewed", summary: "", actions: [{ actionId: ids.action, instruction: "", altText: "" }] }));
  assert.equal((await storage.read())?.finish, null);
  assert.equal(calls.filter(call => call.path.endsWith('/finish') && call.body).length, 0);
  assert.equal((await controller.state())?.status, "reviewing");
} else if (scenario === 'review-metadata' || scenario === 'invalid-review-time') {
  await controller.event(event(), sender()); await controller.review();
  const confirmed={id:ids.action,assetId:ids.asset,sequence:1,instruction:'Click button',pageTitle:'Synthetic',sourceUrl:snapshot.href,viewport:{width:800,height:600},click:{x:.25,y:.75},capturedAt:time};
  const page=(item:unknown)=>({items:[item],total:1,totalAll:1,page:1,pageSize:25});
  if(scenario==='review-metadata'){
    reviewPage=page(confirmed);const result=await controller.actions(1);
    assert.equal(result.items[0]!.capturedAt,'2026-10-02T12:00:00.000Z','Broker must propagate event time, not receipt time');
    assert.deepEqual(result.items[0]!.viewport,{width:800,height:600});assert.deepEqual(result.items[0]!.click,{x:.25,y:.75});
    result.items[0]!.viewport.width=1;result.items[0]!.click.x=1;
    assert.deepEqual(confirmed.viewport,{width:800,height:600});assert.deepEqual(confirmed.click,{x:.25,y:.75});
  }else{
    const {capturedAt,...missing}=confirmed;
    for(const wrong of [missing,...[undefined,null,0,{},'not-a-date','x'.repeat(41),'2026-02-30T12:00:00.000Z','2026-10-02T12:00:00+00:00'].map(capturedAt=>({...confirmed,capturedAt}))]){
      reviewPage=page(wrong);await assert.rejects(()=>controller.actions(1),CaptureError,'Invalid event time must never reach review');
    }
  }
} else if (scenario === 'section-navigation') {
  controller.tabUpdated(7, { status: 'loading' }, { url: snapshot.href + '#beginning' });
  controller.tabUpdated(7, { url: snapshot.href + '#cities' }, { url: snapshot.href + '#cities' });
  assert.equal((await controller.state())?.status, 'recording');
  await controller.event(event(), sender());
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
  // The action popup may open while Chromium reports the same fragment's load complete.
  controller.tabUpdated(7, { status: 'complete' }, { url: snapshot.href + '#cities' });
  assert.equal((await controller.state())?.status, 'recording');
  assert.deepEqual(documentChecks, [binding]);
  // A reload can retain the same exact URL but replace the document.
  documentReplaced = true;
  currentDocumentId = 'new-loaded-document';
  controller.tabUpdated(7, { status: 'complete' }, { url: snapshot.href + '#cities' });
  await Bun.sleep(0);
  assert.equal(binds, 2);
  assert.equal(binding.documentId, 'new-loaded-document');
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
} else if (scenario === 'same-origin-navigation') {
  const old = binding, oldSender = sender();
  pixels = async () => { throw new CapturePageNavigationError(false); };
  await controller.event(event(), oldSender);
  assert.match((await controller.state())?.notice ?? '', /click was skipped/);
  assert.equal(controller.heartbeat(oldSender, old.nonce).recording, false);
  assert(!calls.some(call => call.body instanceof FormData), 'Uncertain pixels must never be persisted or uploaded');
  currentDocumentUrl = 'https://synthetic.test/another-page'; currentDocumentId = 'next-document';
  controller.tabUpdated(7, { status: 'loading', url: currentDocumentUrl }, { url: currentDocumentUrl, status: 'loading' });
  assert.equal(binds, 1);
  controller.tabUpdated(7, { status: 'complete' }, { url: currentDocumentUrl, status: 'complete' });
  await Bun.sleep(0);
  assert.equal(controller.heartbeat(oldSender, old.nonce).recording, false);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
  assert.equal(binding.documentUrl, currentDocumentUrl);
  assert.notEqual(binding.nonce, old.nonce);
  pixels = null;
  await controller.event(event(), sender());
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
  assert.equal((await controller.state())?.notice, undefined);
} else if (scenario === 'navigation-superseded') {
  const entered = deferred<void>(), release = deferred<void>();
  bindRead = () => { entered.resolve(); return release.promise; };
  currentDocumentUrl = 'https://synthetic.test/first'; currentDocumentId = 'first';
  controller.tabUpdated(7, { url: currentDocumentUrl }); await entered.promise;
  currentDocumentUrl = 'https://synthetic.test/second'; currentDocumentId = 'second';
  controller.tabUpdated(7, { status: 'loading', url: currentDocumentUrl });
  controller.tabUpdated(7, { status: 'complete' }, { url: currentDocumentUrl });
  bindRead = null; release.resolve(); await Bun.sleep(0);
  assert.equal(binds, 3);
  assert.equal(binding.documentId, 'second');
  assert.deepEqual(enabled, [true, true], 'Only the original and latest documents were enabled');
  const pauseEntered = deferred<void>(), pauseRelease = deferred<void>();
  bindRead = () => { pauseEntered.resolve(); return pauseRelease.promise; };
  currentDocumentUrl = 'https://synthetic.test/third'; currentDocumentId = 'third';
  controller.tabUpdated(7, { url: currentDocumentUrl }); await pauseEntered.promise;
  const pause = controller.pause(); pauseRelease.resolve(); await pause;
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  assert.equal(enabled.filter(Boolean).length, 2, 'Pause prevents enabling a collector injected in flight');
} else if (scenario === 'cross-origin-navigation') {
  currentDocumentUrl = 'https://unapproved.test/'; currentDocumentId = 'unapproved';
  controller.tabUpdated(7, { status: 'complete', url: currentDocumentUrl }); await Bun.sleep(0);
  assert.equal((await controller.state())?.status, 'interrupted');
  assert.equal((await controller.state())?.activeOriginalTab, false);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  assert.equal(binds, 1);
  assert.equal(screenshots, 0);
  await assert.rejects(() => controller.resume(), /changed sites/);
} else if (scenario === 'browser-screenshot-rate-limit') {
  pixels = async () => { throw new CapturePageRateLimitError('Chrome screenshot quota'); };
  await controller.event(event(), sender());
  const waiting = await controller.state();
  assert.equal(waiting?.status, 'recording');
  assert.match(waiting?.notice ?? '', /faster than Chrome/);
  assert.equal(waiting?.pending, false);
  assert(!calls.some(call => call.body instanceof FormData));
  pixels = null;
  await controller.event(event(), sender());
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
} else if (scenario === 'continue-on-another-tab') {
  const original = binding, oldSender = sender();
  await assert.rejects(() => controller.continueOnTab(ids.session), /pending work/);
  assert.equal(binds, 1);
  await controller.event(event(), sender());
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
  currentTabId = 8;
  currentDocumentUrl = 'https://another-site.test/'; currentDocumentId = 'new-tab';
  controller.tabChanged(currentTabId, 9);
  await Bun.sleep(0);
  const interrupted = await controller.state();
  assert.equal(interrupted?.status, 'interrupted');
  assert.equal(interrupted?.activeOriginalTab, false);
  assert.equal(interrupted?.canContinueOnTab, true);
  await assert.rejects(() => controller.resume(), /original capture tab/);
  await assert.rejects(() => controller.continueOnTab(ids.action), /original capture/);
  bindRead = async () => { throw new Error('No Chrome authorization'); };
  const requestCount = calls.length;
  await assert.rejects(() => controller.continueOnTab(ids.session), /Open Ossie from the browser toolbar/);
  assert.equal(calls.length, requestCount);
  assert.equal((await controller.state())?.status, 'interrupted');
  bindRead = null;
  const sameSession = await controller.continueOnTab(ids.session);
  assert.equal(sameSession?.status, 'recording');
  assert.equal(sameSession?.session?.id, ids.session);
  assert.equal(sameSession?.session?.confirmedCount, 1);
  assert.deepEqual(sameSession?.scope, scope);
  assert.equal(sameSession?.activeOriginalTab, true);
  assert.deepEqual(released, [original]);
  assert.equal(controller.heartbeat(oldSender, original.nonce).recording, false);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
  upload = async () => {
    server = { ...server, revision: server.revision + 1, confirmedCount: 2 };
    return { ...actionResult, confirmedCount: 2 };
  };
  await controller.event(event(), sender());
  assert.equal(calls.filter(call => call.body instanceof FormData).length, 2);
  assert.equal((await controller.state())?.session?.confirmedCount, 2);
} else if (scenario === 'continue-on-tab-pause-race') {
  await controller.pause();
  currentTabId = 8;
  currentDocumentId = 'second';
  const entered = deferred<void>(), release = deferred<void>();
  bindRead = () => { entered.resolve(); return release.promise; };
  const transition = controller.continueOnTab(ids.session);
  await entered.promise;
  const pause = controller.pause();
  release.resolve();
  await transition; await pause;
  assert.equal((await controller.state())?.status, 'paused');
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, false);
  assert.equal(enabled.filter(Boolean).length, 1, 'The replacement tab cannot enable after Pause.');
} else if (scenario === 'click-while-saving') {
  const entered = deferred<void>(), release = deferred<unknown>();
  upload = async () => { entered.resolve(); return release.promise; };
  const first = controller.event(event(), sender()); await entered.promise;
  await controller.event(event(), sender());
  assert.match((await controller.state())?.notice ?? '', /another screenshot was saving/);
  server = { ...server, revision: 2, confirmedCount: 1 }; release.resolve(actionResult); await first;
  assert.equal((await controller.state())?.session?.confirmedCount, 1);
  assert.equal(controller.heartbeat(sender(), binding.nonce).recording, true);
  assert.equal(screenshots, 1);
} else throw new Error("Unknown controller scenario");
process.stdout.write(JSON.stringify({ passed: true, scenario }));
