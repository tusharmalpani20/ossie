import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import sharp from "sharp";
import * as Y from 'yjs';
import type { SQL } from "bun";
import { createId, decodeDraft, type DocumentAnnotation } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { cleanupExpiredCaptures } from "./capture-maintenance";
import { purgeExpiredProjects } from "./project-maintenance";
import { authenticatedMutation, type Session } from './core';
import { startCaptureInTransaction } from './capture-start';
import { commitExistingCaptureFinish } from './capture-existing-finish';
import { commitCaptureBatchOperation, readCaptureBatchOperation } from './capture-batch-operations';
import { commitCollaborationUpdate } from './collaboration-store';
import { mediaStorageConfig } from './media-storage';

let fixture: ReturnType<typeof createHttpFixture>; let db: SQL; let root: string;
beforeAll(async () => { root = await mkdtemp("/tmp/ossie-draft-"); fixture = createHttpFixture({ storageRoot: root }); await fixture.setup(); db = fixture.db; });
afterAll(async () => {
  await fixture?.teardown(); if (root) await rm(root, { recursive: true, force: true });
  console.info('Closed contents fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
const digest = (input: string) => createHash("sha256").update(input).digest("hex");
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${credential}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function login(client: Client) {
  const credential = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), code = randomBytes(32).toString("base64url");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  expect((await fixture.request("/api/extension/authorizations", client, { instanceId, operationId: crypto.randomUUID(), code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension("/session/exchange", credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
async function setup(label: string) {
  const actor = await fixture.signup(label); const org = await fixture.organization(actor.client, `${label}-org`);
  const created = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(created.status).toBe(201);
  return { actor, org, projectId: created.data.project.id as string };
}
const blank = (kind = "document", title = "Synthetic workflow") => ({ operationId: crypto.randomUUID(), kind, title, summary: "A synthetic saved Draft." });
async function capture(projectId: string, credential: string, kind = "document", count = 2, existingSessionId?: string) {
  let id = existingSessionId;
  if (!id) {
    const created = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind });
    expect(created.status).toBe(201); id = created.data.captureSession.id as string;
  }
  const actions = [];
  for (let i = 0; i < count; i++) {
    const bytes = await sharp({ create: { width: 32 + i, height: 24 + i, channels: 4, background: i % 2 ? "orange" : "purple" } }).png().toBuffer();
    const form = new FormData();
    form.set("screenshot", new File([bytes], "synthetic.png", { type: "image/png" }));
    form.set("metadata", JSON.stringify({ instruction: `Open synthetic button ${i + 1}`, pageTitle: `Page ${i + 1}`, sourceUrl: "https://name:password@example.test/path?private=yes#fragment", viewport: { width: 800, height: 600 }, click: { x: 0.25, y: 0.75 }, target: { tag: "button", role: "button" }, capturedAt: new Date().toISOString() }));
    const response = await fetch(`${fixture.origin}/api/extension/capture-sessions/${id}/actions/${crypto.randomUUID()}`, { method: "POST", headers: { Authorization: `Bearer ${credential}` }, body: form });
    expect(response.status).toBe(201); actions.push(await response.json());
  }
  const current = await extension(`/capture-sessions/${id}`, credential);
  return { id, revision: current.data.captureSession.revision, actions };
}

for (const kind of ['document', 'demo'] as const) test(`${kind}: existing capture Finish atomically inserts one batch and late owner failure rolls back every write`, async () => {
  const { actor, org, projectId } = await setup(`existing-finish-${kind}`), credential = await login(actor.client);
  const originalCapture = await capture(projectId, credential, kind, 1);
  const originalFinish = await extension(`/capture-sessions/${originalCapture.id}/finish`, credential,
    { ...finishProposal(originalCapture, kind), title: `Existing ${kind}` });
  expect(originalFinish.status).toBe(201);
  const created = await fixture.request(`/api/contents/${originalFinish.data.content.id}`, actor.client);
  expect(created.status).toBe(200);
  const contentId = created.data.content.id as string, draft = created.data.draft;
  const destination = kind === 'document'
    ? { type: 'existing' as const, kind, contentId, expectedGeneration: 1, expectedRevision: 1, placement: { sectionId: draft.sections[0].id, previousBlockId: draft.sections[0].blocks[0].id, nextBlockId: null } }
    : { type: 'existing' as const, kind, contentId, expectedGeneration: 1, expectedRevision: 1, placement: { chapterId: draft.chapters[0].id, previousScreenId: draft.chapters[0].screens[0].id, nextScreenId: null } };
  const auth = (await db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.credential_digest=${digest(credential)} AND s.kind='extension'`)[0] as Session;
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id as string;
  const started = await authenticatedMutation(db, auth, tx => startCaptureInTransaction(tx, auth,
    { projectId, instanceId, origin: fixture.origin }, { operationId: crypto.randomUUID(), destination }, new AbortController().signal));
  const saved = await capture(projectId, credential, kind, 2, started.captureSession.id as string);
  const scope = { sessionId: saved.id!, instanceId, origin: fixture.origin }, base = finishProposal(saved, kind);
  const marks = [{ id: createId(), type: 'highlight' as const, label: 'Retained annotation', x: .1, y: .2, width: .3, height: .2 }];
  const proposal = { operationId: kind === 'demo' ? base.operationId.toUpperCase() : base.operationId, revision: base.revision, destination,
    actions: base.actions.map((action, index) => kind === 'document' ? { ...action, annotations: index ? [] : marks, includeSourceLink: false } : action) };
  const pins = async () => ({
    content: await db`SELECT to_jsonb(c) row FROM contents c WHERE project_id=${projectId}`,
    draft: await db`SELECT to_jsonb(d) row FROM content_drafts d WHERE project_id=${projectId}`,
    history: await db`SELECT to_jsonb(h) row FROM content_history h WHERE project_id=${projectId} ORDER BY id`,
    audit: await db`SELECT to_jsonb(a) row FROM audit_events a WHERE project_id=${projectId} ORDER BY id`,
    references: await db`SELECT to_jsonb(r) row FROM media_references r WHERE project_id=${projectId} ORDER BY asset_id,reference_kind,reference_id`,
    assets: await db`SELECT to_jsonb(m) row FROM media_assets m WHERE project_id=${projectId} ORDER BY id`,
    actions: await db`SELECT to_jsonb(a) row FROM capture_actions a WHERE session_id=${saved.id} ORDER BY id`,
    files: await Promise.all((await db`SELECT original_key,thumbnail_key FROM media_assets WHERE project_id=${projectId} ORDER BY id`)
      .flatMap((row: { original_key: string; thumbnail_key: string }) => [row.original_key, row.thumbnail_key])
      .map(async (key: string) => createHash('sha256').update(Buffer.from(await Bun.file(`${root}/${key}`).arrayBuffer())).digest('hex'))),
    capture: await db`SELECT to_jsonb(s) row FROM capture_sessions s WHERE id=${saved.id}`,
    receipts: await db`SELECT to_jsonb(o) row FROM capture_finish_operations o WHERE project_id=${projectId} ORDER BY operation_id`,
    batchReceipts: await db`SELECT to_jsonb(o) row FROM capture_batch_operations o WHERE project_id=${projectId} ORDER BY operation_id`,
    watermarks: kind === 'document' ? await db`SELECT to_jsonb(w) row FROM document_step_watermarks w WHERE content_id=${contentId} ORDER BY step_id`
      : await db`SELECT to_jsonb(w) row FROM demo_screen_watermarks w WHERE content_id=${contentId} ORDER BY screen_id`,
    relatedWatermarks: kind === 'document' ? await db`SELECT to_jsonb(w) row FROM document_screenshot_watermarks w WHERE content_id=${contentId} ORDER BY step_id`
      : await db`SELECT to_jsonb(w) row FROM demo_guide_watermarks w WHERE content_id=${contentId} ORDER BY guide_id`,
    project: await db`SELECT revision,updated_at FROM projects WHERE id=${projectId}`,
  });
  const before = await pins(), failure = new Error('Owned late lease failure'); let checks = 0;
  const commit = (owner: () => Promise<void>) => commitExistingCaptureFinish(db, mediaStorageConfig({ storageRoot: root }), auth,
    scope, proposal, null, owner, new AbortController().signal);
  await expect(commit(async () => { if (++checks === 3) throw failure; })).rejects.toBe(failure);
  expect(checks).toBe(3); expect(await pins()).toEqual(before);
  const result = await commit(async () => {});
  expect(result.content.id).toBe(contentId); expect(result.content.revision).toBe(2);
  expect(result.captureSession.state).toBe('finished'); expect(result.update).toBeInstanceOf(Uint8Array);
  expect(result.batchSource.insertedIds).toHaveLength(2);
  const detail = await fixture.request(`/api/contents/${contentId}`, actor.client);
  expect(detail.data.draft.title).toBe(draft.title); expect(detail.data.draft.summary).toBe(draft.summary);
  const units = kind === 'document' ? detail.data.draft.sections[0].blocks : detail.data.draft.chapters[0].screens;
  const originals = kind === 'document' ? draft.sections[0].blocks : draft.chapters[0].screens;
  expect(units[0]).toEqual(originals[0]);
  expect(units.slice(1).map((unit: { id: string }) => unit.id)).toEqual(result.batchSource.insertedIds);
  if (kind === 'document') expect(units[1]).toMatchObject({ annotations: marks, sourceUrl: null });
  else expect(units.slice(1).map((screen: { overlays: { destination: object }[] }) => screen.overlays[0]!.destination)).toEqual([{ type: 'next' }, { type: 'finish' }]);
  const sealed = await pins();
  expect(sealed.content).toHaveLength(1); expect(sealed.history).toHaveLength(2); expect(sealed.receipts).toHaveLength(before.receipts.length + 1);
  expect(sealed.assets).toEqual(before.assets); expect(sealed.actions).toEqual(before.actions); expect(sealed.files).toEqual(before.files);
  expect(sealed.history[0]).toEqual(before.history[0]);
  expect(result.batchSource.anchors).toHaveLength(2);
  if (result.batchSource.kind === 'document') expect(result.batchSource.anchors.every(a => Number(a.screenshotSequence) > 0)).toBe(true);
  expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${saved.id}`).toHaveLength(0);
  const replay = await commit(async () => {});
  expect(replay.recovered).toBe(true); expect(replay.update).toBeNull(); expect(replay.batchSource).toEqual(result.batchSource);
  expect(await pins()).toEqual(sealed);
  // Scope CHECKs cannot prove the entire retained JSON grammar. Refuse malformed
  // recovery rather than admitting an incomplete batch into future actor Undo.
  for (const malformed of [{ ...result.batchSource, anchors: [] },
    { ...result.batchSource, generation: result.batchSource.generation + 1 },
    { ...result.batchSource, revision: result.batchSource.revision + 1 }]) {
    await db`UPDATE capture_finish_operations SET batch_source=${JSON.stringify(malformed)}::text::jsonb
      WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`;
    const corrupt = await pins();
    await expect(commit(async () => {})).rejects.toMatchObject({ status: 503 });
    expect(await pins()).toEqual(corrupt);
  }
  await db`UPDATE capture_finish_operations SET batch_source=${JSON.stringify(result.batchSource)}::text::jsonb
    WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`;
  expect(await pins()).toEqual(sealed);
  const portal = (await db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${actor.userId} AND s.kind='portal' ORDER BY s.expires_at DESC LIMIT 1`)[0] as Session;
  const undoId = crypto.randomUUID(), undoProposal = { generation: 1, action: 'remove' as const,
    sourceOperationId: proposal.operationId, expectedOperationId: proposal.operationId };
  const inverse = (operationId: string, input: typeof undoProposal | Omit<typeof undoProposal, 'action'> & { action: 'restore' },
    revision: number | null, owner: () => Promise<void> = async () => {}) =>
    commitCaptureBatchOperation(db, mediaStorageConfig({ storageRoot: root }), portal, contentId, operationId, input, revision, owner);
  expect((await readCaptureBatchOperation(db, portal, contentId, 1, undoId, async () => {})).operation).toBeNull();
  await expect(inverse(undoId, undoProposal, null)).rejects.toMatchObject({ status: 503 });
  await expect(inverse(crypto.randomUUID(), { ...undoProposal, action: 'restore' }, 2)).rejects.toMatchObject({ status: 409 });
  await expect(inverse(crypto.randomUUID(), { ...undoProposal, expectedOperationId: crypto.randomUUID() }, 2)).rejects.toMatchObject({ status: 409 });
  let inverseOwnerChecks = 0;
  await expect(inverse(undoId, undoProposal, 2, async () => {
    if (++inverseOwnerChecks === 2) throw Error('Lost inverse room owner after all writes');
  })).rejects.toThrow('Lost inverse room owner after all writes');
  expect(inverseOwnerChecks).toBe(2); expect(await pins()).toEqual(sealed);
  const undone = await inverse(undoId, undoProposal, 2);
  expect(undone.recovered).toBe(false); expect(undone.content.revision).toBe(3); expect(undone.draft).toEqual(draft);
  const undoPins = await pins();
  expect(undoPins.history).toHaveLength(3); expect(undoPins.batchReceipts).toHaveLength(1);
  expect(undoPins.files).toEqual(sealed.files); expect(undoPins.assets).toEqual(sealed.assets);
  const undoReplay = await inverse(undoId, undoProposal, null);
  expect(undoReplay.recovered).toBe(true); expect(undoReplay.update).toBeNull(); expect(undoReplay.operation).toEqual(undone.operation);
  expect((await readCaptureBatchOperation(db, portal, contentId, 1, undoId, async () => {})).operation).toEqual(undone.operation);
  await expect(inverse(undoId, { ...undoProposal, expectedOperationId: crypto.randomUUID() }, null)).rejects.toMatchObject({ status: 409 });
  expect(await pins()).toEqual(undoPins);
  const redoId = crypto.randomUUID(), redoProposal = { ...undoProposal, action: 'restore' as const, expectedOperationId: undoId };
  await expect(inverse(crypto.randomUUID(), { ...redoProposal, expectedOperationId: proposal.operationId }, 3)).rejects.toMatchObject({ status: 409 });
  expect(await pins()).toEqual(undoPins);
  const concurrentRedo = await Promise.all([inverse(redoId, redoProposal, 3), inverse(redoId, redoProposal, 3)]);
  expect(concurrentRedo.map(result => result.recovered).sort()).toEqual([false, true]);
  expect(concurrentRedo[0]!.operation).toEqual(concurrentRedo[1]!.operation);
  const redone = concurrentRedo.find(result => !result.recovered)!;
  expect(redone.content.revision).toBe(4); expect(redone.recovered).toBe(false); expect(redone.draft).toEqual(detail.data.draft);
  const redoPins = await pins();
  expect(redoPins.history).toHaveLength(4); expect(redoPins.batchReceipts).toHaveLength(2);
  expect(redoPins.files).toEqual(sealed.files); expect(redoPins.assets).toEqual(sealed.assets);
  expect((await inverse(redoId, redoProposal, null)).operation).toEqual(redone.operation);
  expect(await pins()).toEqual(redoPins);
  // A currently authorized peer rewrites equal title characters through the
  // production native commit. Canonical equality must not erase causal ownership.
  const peer = await fixture.signup(`existing-inverse-peer-${kind}`), guardedUnit = result.batchSource.insertedIds[1]!;
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const peerAuth = (await db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${peer.userId} AND s.kind='portal'`)[0] as Session;
  const admissionPins = await pins();
  await expect(commitCaptureBatchOperation(db, mediaStorageConfig({ storageRoot: root }), peerAuth, contentId, crypto.randomUUID(),
    { ...undoProposal, expectedOperationId: redoId }, 4, async () => {})).rejects.toMatchObject({ status: 409 });
  expect(await pins()).toEqual(admissionPins);
  const nativePeer = new Y.Doc();
  try {
    Y.applyUpdate(nativePeer, (await db`SELECT encoded_state FROM content_drafts WHERE content_id=${contentId}`)[0].encoded_state);
    const vector = Y.encodeStateVector(nativePeer), nodes = nativePeer.getMap('draft').get(kind === 'document' ? 'blocks' : 'screens') as Y.Map<Y.Map<unknown>>;
    const title = nodes.get(guardedUnit)!.get('title') as Y.Text, originalTitle = title.toString();
    nativePeer.transact(() => { title.delete(0, title.length); title.insert(0, originalTitle); });
    const peerResult = await commitCollaborationUpdate(db, peerAuth, contentId, 1, Y.encodeStateAsUpdate(nativePeer, vector), 4, async () => {});
    expect(peerResult.changed).toBe(false); expect(peerResult.revision).toBe(4); expect(peerResult.draft).toEqual(redone.draft);
  } finally { nativePeer.destroy(); }
  const peerPins = await pins();
  await expect(inverse(crypto.randomUUID(), { ...undoProposal, expectedOperationId: redoId }, 4)).rejects.toMatchObject({ status: 409 });
  expect(await pins()).toEqual(peerPins);
  // The new retained payload must not survive a stripped Project tombstone.
  await expect((async () => {
    await db`UPDATE capture_finish_operations SET project_id=NULL,session_id=NULL,content_id=NULL,proposal_digest=NULL
      WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`;
  })()).rejects.toThrow();
  expect(await pins()).toEqual(peerPins);
  const review = await fixture.request(`/api/projects/${projectId}/lifecycle`, actor.client);
  expect((await fixture.request(`/api/projects/${projectId}/delete`, actor.client,
    { revision: review.data.project.revision, dependencies: review.data.dependencies, confirmationName: review.data.project.name })).status).toBe(200);
  await db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${projectId}`;
  expect(await purgeExpiredProjects(db)).toEqual({ purged: 1, failed: 0 });
  expect((await db`SELECT project_id,session_id,content_id,proposal_digest,batch_source FROM capture_finish_operations
    WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`)[0]).toEqual({ project_id: null, session_id: null, content_id: null, proposal_digest: null, batch_source: null });
  const strippedBatchReceipts = await db`SELECT project_id,content_id,generation,action,source_operation_id,expected_operation_id,proposal_digest,revision
    FROM capture_batch_operations WHERE actor_id=${portal.user_id} AND operation_id IN(${undoId},${redoId})`;
  expect(strippedBatchReceipts).toEqual([
      { project_id: null, content_id: null, generation: null, action: null, source_operation_id: null, expected_operation_id: null, proposal_digest: null, revision: null },
      { project_id: null, content_id: null, generation: null, action: null, source_operation_id: null, expected_operation_id: null, proposal_digest: null, revision: null }]);
});
function finishProposal(saved: Awaited<ReturnType<typeof capture>>, kind = "document") {
  return { operationId: crypto.randomUUID(), revision: saved.revision, destination: { type: "new", kind }, title: "Reviewed capture", summary: "Reviewed synthetic instructions", actions: saved.actions.map((item, i) => ({ actionId: item.action.id, instruction: `Reviewed action ${i + 1}`, altText: `Synthetic screenshot with button ${i + 1}` })) };
}

test("blank Documents and Demos persist real Drafts, retained history and content-targeted audit", async () => {
  const { actor, projectId } = await setup("draft-blank");
  for (const kind of ["document", "demo"]) {
    const proposal = blank(kind); const result = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, proposal);
    expect(result.status).toBe(201); expect(result.data.content).toMatchObject({ projectId, kind, status: "draft", title: proposal.title, revision: 1, generation: 1 });
    expect(result.data.draft).toMatchObject({ schemaVersion: 1, kind, title: proposal.title, summary: proposal.summary });
    if (kind === "document") expect(result.data.draft.sections[0].blocks).toEqual([]);
    else expect(result.data.draft.chapters[0].screens).toEqual([]);
    const detail = await fixture.request(`/api/contents/${result.data.content.id}`, actor.client);
    expect(detail.status).toBe(200); expect(detail.data.draft).toEqual(result.data.draft);
    if (kind === "document") {
      const read = (version: string) => fixture.request(`/api/contents/${result.data.content.id}?knownDraft=${version}`, actor.client);
      expect((await read("1.1")).data).toEqual({ content: detail.data.content, draft: null });
      expect((await read("1.0")).data.draft).toEqual(result.data.draft);
      expect((await read("2.1")).data.draft).toEqual(result.data.draft);
    }
    expect(await db`SELECT id FROM content_history WHERE content_id=${result.data.content.id}`).toHaveLength(1);
    const stored = (await db`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${result.data.content.id}`)[0];
    const history = (await db`SELECT encoded_state,projection FROM content_history WHERE content_id=${result.data.content.id}`)[0];
    expect(decodeDraft(new Uint8Array(stored.encoded_state))).toEqual(detail.data.draft);
    expect(stored.projection).toEqual(detail.data.draft); expect(history.projection).toEqual(detail.data.draft);
    expect(Buffer.from(history.encoded_state)).toEqual(Buffer.from(stored.encoded_state));
    expect(await db`SELECT id FROM audit_events WHERE target_id=${result.data.content.id}`).toHaveLength(1);
  }
  expect((await fixture.request("/.well-known/ossie")).data.capabilities.capture).toBe(true);
});

test("blank creation is exact actor-idempotent across logins and isolates operation receipts", async () => {
  const { actor, projectId, org } = await setup("draft-replay"); const proposal = blank();
  const second = { cookie: "" }; expect((await fixture.request("/api/auth/signin", second, { email: "draft-replay@example.test", password: "test-password-123" })).status).toBe(200);
  const created = await Promise.all([actor.client, second].map(client => fixture.request(`/api/projects/${projectId}/contents`, client, proposal)));
  expect(created.map(item => item.status).sort()).toEqual([200, 201]);
  expect(created[0].data.content.id).toBe(created[1].data.content.id);
  expect((await fixture.request(`/api/projects/${projectId}/content-operations/${proposal.operationId}`, second)).data.content.id).toBe(created[0].data.content.id);
  expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, { ...proposal, title: "Conflicting title" })).status).toBe(409);
  const member = await fixture.signup("draft-replay-member"); await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  expect((await fixture.request(`/api/projects/${projectId}/content-operations/${proposal.operationId}`, member.client)).data.content).toBeNull();
  expect((await fixture.request(`/api/projects/${projectId}/contents`, member.client, blank("demo", "Member-owned Draft"))).status).toBe(201);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(2);
});

test("content collections use full title search, kind isolation and bounded deterministic pages", async () => {
  const { actor, projectId } = await setup("draft-pages");
  for (let i = 1; i <= 26; i++) expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blank("document", `Guide ${String(i).padStart(2, "0")}`))).status).toBe(201);
  expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blank("demo", "Guide demo"))).status).toBe(201);
  const page = await fixture.request(`/api/projects/${projectId}/contents?kind=document&sort=name&page=2&pageSize=25`, actor.client);
  expect(page.data).toMatchObject({ total: 26, totalAll: 26, page: 2, pageSize: 25 }); expect(page.data.items).toHaveLength(1); expect(page.data.items[0].title).toBe("Guide 26");
  const searched = await fixture.request(`/api/projects/${projectId}/contents?kind=document&q=Guide%2001&sort=name`, actor.client);
  expect(searched.data.total).toBe(1); expect(searched.data.totalAll).toBe(26); expect(searched.data.items[0].title).toBe("Guide 01");
  expect((await fixture.request(`/api/projects/${projectId}/contents?kind=demo`, actor.client)).data.total).toBe(1);
  for (const query of ["kind=unknown", "kind=document&pageSize=24", "kind=document&sort=invalid"]) expect((await fixture.request(`/api/projects/${projectId}/contents?${query}`, actor.client)).status).toBe(422);
});

test("content routes reject foreign tenants, removed members, cookie/bearer crossover and invalid proposals", async () => {
  const { actor, org, projectId } = await setup("draft-access"); const created = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blank());
  const outsider = await fixture.signup("draft-outsider");
  expect((await fixture.request(`/api/contents/${created.data.content.id}`, outsider.client)).status).toBe(404);
  expect((await fixture.request(`/api/projects/${projectId}/contents?kind=document`, outsider.client)).status).toBe(404);
  const member = await fixture.signup("draft-access-member"); await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId });
  expect((await fixture.request(`/api/contents/${created.data.content.id}`, member.client)).status).toBe(200);
  await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, actor.client, {});
  expect((await fixture.request(`/api/contents/${created.data.content.id}`, member.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${created.data.content.id}?knownDraft=1.1`, member.client)).status).toBe(404);
  for (const proposal of [{ ...blank(), title: "" }, { ...blank(), title: "x".repeat(256) }, { ...blank(), title: "NUL\0title" }, { ...blank(), kind: "publication" }, { ...blank(), draft: {} }]) expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, proposal)).status).toBe(422);
  expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blank(), { origin: "https://foreign.example" })).status).toBe(403);
  expect((await fixture.request(`/api/contents/${"Z".repeat(26)}`, actor.client)).status).toBe(404);
  const credential = await login(actor.client);
  expect((await fixture.request(`/api/contents/${created.data.content.id}`, { cookie: `ossie_session=${credential}` })).status).toBe(401);
});

test("Document Finish uses reviewed order and atomically transfers assets to Draft and retained history", async () => {
  const { actor, projectId } = await setup("draft-finish-doc"); const credential = await login(actor.client), saved = await capture(projectId, credential);
  const proposal = finishProposal(saved); proposal.actions.reverse();
  const result = await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal);
  expect(result.status).toBe(201); expect(result.data.captureSession).toMatchObject({ state: "finished", confirmedCount: 2 });
  const detail = await fixture.request(`/api/contents/${result.data.content.id}`, actor.client);
  const blocks = detail.data.draft.sections[0].blocks;
  expect(blocks).toHaveLength(2); expect(blocks.map((item: { assetId: string }) => item.assetId)).toEqual(saved.actions.map(item => item.asset.id).reverse());
  expect(blocks[0]).toMatchObject({ type: "step", title: "Reviewed action 2", altText: "Synthetic screenshot with button 2", sourceUrl: null, annotations: [] });
  expect(blocks[0].body.type).toBe("doc"); expect(blocks[0].body.content[0]).toEqual({ type: "markdown", text: "" });
  expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${saved.id}`).toHaveLength(0);
  for (const item of saved.actions) {
    const refs = await db`SELECT reference_kind FROM media_references WHERE asset_id=${item.asset.id}`;
    expect(refs.map((row: { reference_kind: string }) => row.reference_kind).sort()).toEqual(["draft", "history"]);
    expect((await fixture.request(`/api/projects/${projectId}/media/${item.asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(409);
  }
  expect(await db`SELECT id FROM content_history WHERE content_id=${result.data.content.id}`).toHaveLength(1);
  expect(await db`SELECT id FROM audit_events WHERE target_id=${result.data.content.id}`).toHaveLength(1);
});

test("reviewed Document annotations persist ordered native marks and recover exactly without changing capture originals", async () => {
  const { actor, projectId } = await setup("draft-finish-annotations");
  const credential = await login(actor.client), second = await login(actor.client), saved = await capture(projectId, credential, "document", 3);
  const marks: DocumentAnnotation[] = [
    { id: createId(), type: "highlight", label: "  Research entry 🐙  ", x: .1, y: .2, width: .3, height: .2 },
    { id: createId(), type: "arrow", label: "Follow this direction", x: .8, y: .7, endX: .2, endY: .1 },
    { id: createId(), type: "box", label: "Outline the workspace", x: .5, y: .3, width: .2, height: .4 },
    { id: createId(), type: "blur", label: "Appearance softening only", x: .2, y: .6, width: .2, height: .2 },
  ];
  const original = async () => ({
    actions: await db`SELECT to_jsonb(a) row FROM capture_actions a WHERE session_id=${saved.id} ORDER BY id`,
    assets: await db`SELECT to_jsonb(m) row FROM media_assets m WHERE project_id=${projectId} ORDER BY id`,
    files: await Promise.all((await db`SELECT original_key,sha256 FROM media_assets WHERE project_id=${projectId} ORDER BY id`)
      .map(async (row: { original_key: string; sha256: string }) => ({ digest: createHash("sha256").update(Buffer.from(await Bun.file(`${root}/${row.original_key}`).arrayBuffer())).digest("hex"), recordedDigest: row.sha256 }))),
  });
  const source = await original();
  expect(source.files.every(file => file.digest === file.recordedDigest)).toBe(true);
  const base = finishProposal(saved);
  // Reverse two selected actions and exclude the third; marks belong to the
  // action identity, not its original ordinal or today's thumbnail resolution.
  const proposal = { ...base, actions: [
    { ...base.actions[1]!, includeSourceLink: false, annotations: marks },
    { ...base.actions[0]!, annotations: [] },
  ] };
  const path = `/capture-sessions/${saved.id}/finish`;
  const results = await Promise.all([credential, second].map(token => extension(path, token, proposal)));
  expect(results.map(result => result.status).sort()).toEqual([200, 201]);
  const contentId = results[0].data.content.id as string;
  expect(results[1].data.content.id).toBe(contentId);
  const detail = await fixture.request(`/api/contents/${contentId}`, actor.client);
  expect(detail.status).toBe(200);
  const blocks = detail.data.draft.sections[0].blocks;
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toMatchObject({ assetId: saved.actions[1].asset.id, annotations: marks, sourceUrl: null });
  expect(blocks[1]).toMatchObject({ assetId: saved.actions[0].asset.id, annotations: [] });
  // Document marks are normalized; intrinsic dimensions belong to Media Assets.
  expect((await db`SELECT width,height FROM media_assets WHERE id=${blocks[0].assetId}`)[0]).toEqual({ width: 33, height: 25 });
  expect((await db`SELECT width,height FROM media_assets WHERE id=${blocks[1].assetId}`)[0]).toEqual({ width: 32, height: 24 });
  const current = (await db`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${contentId}`)[0];
  const history = (await db`SELECT encoded_state,projection FROM content_history WHERE content_id=${contentId}`)[0];
  expect(decodeDraft(new Uint8Array(current.encoded_state))).toEqual(detail.data.draft);
  expect(current.projection).toEqual(detail.data.draft);
  expect(history.projection).toEqual(detail.data.draft);
  expect(Buffer.from(history.encoded_state)).toEqual(Buffer.from(current.encoded_state));
  expect(await original()).toEqual(source);
  expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${saved.id}`).toHaveLength(0);
  for (const item of saved.actions.slice(0, 2)) {
    expect((await db`SELECT reference_kind FROM media_references WHERE asset_id=${item.asset.id}`)
      .map((row: { reference_kind: string }) => row.reference_kind).sort()).toEqual(["draft", "history"]);
  }
  expect(await db`SELECT asset_id FROM media_references WHERE asset_id=${saved.actions[2].asset.id}`).toHaveLength(0);
  const durable = async () => ({
    contents: await db`SELECT to_jsonb(c) row FROM contents c WHERE project_id=${projectId} ORDER BY id`,
    draft: await db`SELECT to_jsonb(d) row FROM content_drafts d WHERE content_id=${contentId}`,
    mediaReferences: await db`SELECT to_jsonb(r) row FROM media_references r WHERE asset_id IN (SELECT id FROM media_assets WHERE project_id=${projectId}) ORDER BY asset_id,reference_kind,reference_id`,
    project: await db`SELECT revision,updated_at FROM projects WHERE id=${projectId}`,
    history: await db`SELECT to_jsonb(h) row FROM content_history h WHERE project_id=${projectId} ORDER BY id`,
    audit: await db`SELECT to_jsonb(a) row FROM audit_events a WHERE project_id=${projectId} ORDER BY id`,
    receipt: await db`SELECT to_jsonb(o) row FROM capture_finish_operations o WHERE session_id=${saved.id}`,
    capture: await db`SELECT to_jsonb(s) row FROM capture_sessions s WHERE id=${saved.id}`,
  });
  const sealed = await durable();
  expect(sealed.contents).toHaveLength(1); expect(sealed.history).toHaveLength(1); expect(sealed.receipt).toHaveLength(1);
  expect(await db`SELECT id FROM audit_events WHERE target_id=${contentId}`).toHaveLength(1);
  const recovered = await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, second);
  const replayed = await extension(path, second, proposal);
  for (const result of [recovered, replayed]) {
    expect(result.status).toBe(200);
    expect(result.data.content).toEqual(results[0].data.content);
    expect(result.data.captureSession).toEqual(results[0].data.captureSession);
  }
  const changed = { ...proposal, actions: [{ ...proposal.actions[0]!, annotations: marks.map((mark, i) => i ? mark : { ...mark, label: "Changed reviewed intent" }) }, proposal.actions[1]!] };
  expect((await extension(path, credential, changed)).status).toBe(409);
  expect(await durable()).toEqual(sealed); expect(await original()).toEqual(source);
});

test("reviewed Document annotations reject invalid marks and Demo fields before writing a Draft", async () => {
  const { actor, projectId } = await setup("draft-annotations-invalid"), credential = await login(actor.client);
  const saved = await capture(projectId, credential, "document", 1), base = finishProposal(saved);
  const valid = { id: createId(), type: "highlight", label: "Workspace", x: .1, y: .1, width: .2, height: .2 };
  const before = await db`SELECT to_jsonb(s) row FROM capture_sessions s WHERE id=${saved.id}`;
  for (const annotations of [[{ ...valid, label: "   " }], [{ ...valid, x: .9 }], [valid, valid], [{ ...valid, type: "redact" }]]) {
    const proposal = { ...base, operationId: crypto.randomUUID(), actions: [{ ...base.actions[0]!, annotations }] };
    expect((await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal)).status).toBe(422);
  }
  const demo = await capture(projectId, credential, "demo", 1), demoBase = finishProposal(demo, "demo");
  expect((await extension(`/capture-sessions/${demo.id}/finish`, credential,
    { ...demoBase, actions: [{ ...demoBase.actions[0]!, annotations: [] }] })).status).toBe(422);
  expect(await db`SELECT to_jsonb(s) row FROM capture_sessions s WHERE id=${saved.id}`).toEqual(before);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
  expect(await db`SELECT id FROM content_history WHERE project_id=${projectId}`).toHaveLength(0);
  expect(await db`SELECT id FROM capture_finish_operations WHERE project_id=${projectId}`).toHaveLength(0);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation='capture.session.finished'`).toHaveLength(0);
});

test("Demo Finish stores intrinsic image geometry and accessible next/Finish guide hotspots", async () => {
  const { actor, projectId } = await setup("draft-finish-demo"); const credential = await login(actor.client), saved = await capture(projectId, credential, "demo");
  const paused = await extension(`/capture-sessions/${saved.id}/pause`, credential, { revision: saved.revision }); saved.revision = paused.data.captureSession.revision;
  const result = await extension(`/capture-sessions/${saved.id}/finish`, credential, finishProposal(saved, "demo")); expect(result.status).toBe(201);
  const screens = (await fixture.request(`/api/contents/${result.data.content.id}`, actor.client)).data.draft.chapters[0].screens;
  expect(screens).toHaveLength(2);
  for (let i = 0; i < screens.length; i++) {
    expect(screens[i]).toMatchObject({ assetId: saved.actions[i].asset.id, width: 32 + i, height: 24 + i, fit: "contain", altText: `Synthetic screenshot with button ${i + 1}` });
    expect(screens[i].overlays[0]).toMatchObject({ type: "guide", accessibleText: `Reviewed action ${i + 1}`, point: { x: 0.25, y: 0.75 }, trigger: "click", destination: { type: i ? "finish" : "next" } });
  }
});

test("concurrent exact Finish recovers once and rejects competing proposals or another operation", async () => {
  const { actor, projectId } = await setup("draft-finish-replay"); const credential = await login(actor.client), second = await login(actor.client), saved = await capture(projectId, credential);
  const proposal = finishProposal(saved), path = `/capture-sessions/${saved.id}/finish`;
  const results = await Promise.all([credential, second].map(token => extension(path, token, proposal)));
  expect(results.map(item => item.status).sort()).toEqual([200, 201]); expect(results[0].data.content.id).toBe(results[1].data.content.id);
  expect((await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, second)).data.content.id).toBe(results[0].data.content.id);
  expect((await extension(path, credential, { ...proposal, title: "Changed proposal" })).status).toBe(409);
  const competing = await extension(path, credential, { ...proposal, operationId: crypto.randomUUID() }); expect(competing.status).toBe(409); expect(competing.data.content.id).toBe(results[0].data.content.id);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(1);
  expect([409, 410]).toContain((await extension(`/capture-sessions/${saved.id}/resume`, credential, { revision: results[0].data.captureSession.revision })).status);
});

test("Finish rejects stale, wrong-kind, foreign/duplicate actions and unreviewed accessibility without creating content", async () => {
  const { actor, projectId } = await setup("draft-finish-invalid"); const credential = await login(actor.client), saved = await capture(projectId, credential), other = await capture(projectId, credential);
  const proposal = finishProposal(saved), path = `/capture-sessions/${saved.id}/finish`;
  for (const invalid of [
    { ...proposal, revision: 1 }, { ...proposal, destination: { type: "new", kind: "demo" } },
    { ...proposal, actions: [] }, { ...proposal, actions: [proposal.actions[0], proposal.actions[0]] },
    { ...proposal, actions: Array.from({ length: 201 }, () => proposal.actions[0]) },
    { ...proposal, actions: [{ ...proposal.actions[0], actionId: other.actions[0].action.id }] },
    { ...proposal, actions: [{ ...proposal.actions[0], actionId: "Z".repeat(26) }] },
    { ...proposal, actions: [{ ...proposal.actions[0], altText: "" }] },
    { ...proposal, actions: [{ ...proposal.actions[0], instruction: "" }] },
    { ...proposal, actions: [{ ...proposal.actions[0], typedValue: "forbidden" }] },
  ]) expect([409, 422]).toContain((await extension(path, credential, invalid)).status);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
  expect((await extension(`/capture-sessions/${saved.id}`, credential)).data.captureSession.state).toBe("active");
  expect((await extension(path, credential, { ...proposal, summary: "x".repeat(512 * 1024) })).status).toBe(413);
});

test("audit failure rolls back blank and Finish state, references, operation receipt and history", async () => {
  const { actor, projectId } = await setup("draft-rollback"); const credential = await login(actor.client), saved = await capture(projectId, credential), proposal = finishProposal(saved);
  await db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_draft_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'content.%' OR NEW.operation='capture.session.finished' THEN RAISE EXCEPTION 'synthetic rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_draft_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_draft_audit()`);
  const blankProposal = blank();
  try {
    expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blankProposal)).status).toBe(503);
    expect((await fixture.request(`/api/projects/${projectId}/content-operations/${blankProposal.operationId}`, actor.client)).data.content).toBeNull();
    expect((await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal)).status).toBe(503);
    expect((await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, credential)).data.content).toBeNull();
    expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
    expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${saved.id}`).toHaveLength(2);
    expect((await extension(`/capture-sessions/${saved.id}`, credential)).data.captureSession.state).toBe("active");
  } finally { await db.unsafe("DROP TRIGGER reject_draft_audit ON audit_events"); }
  expect((await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal)).status).toBe(201);
  expect((await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blankProposal)).status).toBe(201);
});

test("finished capture cleanup preserves exact result, Draft/history images and Project purge strips receipts", async () => {
  const { actor, projectId } = await setup("draft-retention"); const credential = await login(actor.client), saved = await capture(projectId, credential), proposal = finishProposal(saved);
  const finished = await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal); expect(finished.status).toBe(201);
  const blankProposal = blank("demo"), blankResult = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, blankProposal);
  await db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()-interval '1 second' WHERE id=${saved.id}`;
  expect((await cleanupExpiredCaptures(db)).failed).toBe(0);
  expect(await db`SELECT id FROM capture_actions WHERE session_id=${saved.id}`).toHaveLength(0);
  expect((await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, credential)).data.content.id).toBe(finished.data.content.id);
  expect((await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal)).data.content.id).toBe(finished.data.content.id);
  expect((await fixture.request(`/api/contents/${finished.data.content.id}`, actor.client)).status).toBe(200);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${projectId}`).toHaveLength(2);
  const review = await fixture.request(`/api/projects/${projectId}/lifecycle`, actor.client);
  expect(review.data.dependencies).toMatchObject({ documents: 1, demos: 1, mediaAssets: 2, captureSessions: 1 });
  expect((await fixture.request(`/api/projects/${projectId}/delete`, actor.client, { revision: review.data.project.revision, dependencies: review.data.dependencies, confirmationName: review.data.project.name })).status).toBe(200);
  expect((await fixture.request(`/api/contents/${finished.data.content.id}`, actor.client)).status).toBe(404);
  await db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${projectId}`;
  expect(await purgeExpiredProjects(db)).toEqual({ purged: 1, failed: 0 });
  for (const table of ["contents", "content_drafts", "content_history", "media_assets", "media_references", "capture_sessions", "capture_actions"]) expect(await db.unsafe(`SELECT * FROM ${table} WHERE project_id=$1::ulid`, [projectId])).toHaveLength(0);
  expect((await fixture.request(`/api/contents/${blankResult.data.content.id}`, actor.client)).status).toBe(404);
  const replacement = await fixture.request(`/api/organizations/${review.data.project.organizationId}/projects`, actor.client, { name: "Replacement", slug: "replacement" });
  expect(replacement.status).toBe(201);
  expect((await fixture.request(`/api/projects/${replacement.data.project.id}/contents`, actor.client, blankProposal)).status).toBe(410);
  expect(await db`SELECT id FROM contents WHERE project_id=${replacement.data.project.id}`).toHaveLength(0);
});

test("Finish status waits through a partial review body across independent extension logins", async () => {
  const { actor, projectId } = await setup("draft-finish-stream"); const credential = await login(actor.client), second = await login(actor.client), saved = await capture(projectId, credential);
  const proposal = finishProposal(saved), bytes = new TextEncoder().encode(JSON.stringify(proposal));
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 30)); } });
  const pending = fetch(`${fixture.origin}/api/extension/capture-sessions/${saved.id}/finish`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" }, body });
  const gate = `${actor.userId}:capture-finish-request:${saved.id}`;
  const waitForGate = async (granted: boolean) => {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const [lock] = await db`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND granted=${granted}
        AND classid=((hashtextextended(${gate},0)>>32)&4294967295)::oid
        AND objid=(hashtextextended(${gate},0)&4294967295)::oid AND objsubid=1) AS present`;
      if (lock.present) return;
      await Bun.sleep(10);
    }
    throw Error(`Finish request gate was not ${granted ? 'held' : 'waiting'}`);
  };
  let status: ReturnType<typeof extension> | undefined, closed = false;
  const complete = () => { if (!closed) { closed = true; controller.enqueue(bytes.subarray(30)); controller.close(); } };
  try {
    // Observe POST admission and the actual status lock wait instead of relying on elapsed time.
    await waitForGate(true);
    let resolved = false;
    status = extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, second).then(result => { resolved = true; return result; });
    await waitForGate(false);
    expect(resolved).toBe(false);
    complete();
    const result = await pending; expect(result.status).toBe(201);
    expect((await status).data.content.id).toBe((await result.json()).content.id);
  } finally {
    complete();
    await Promise.allSettled([pending, ...(status ? [status] : [])]);
  }
});

test("Finish freshly rejects capture expiry and session expiry after tenant lock waits", async () => {
  const { actor, org, projectId } = await setup("draft-finish-fresh"); const credential = await login(actor.client), saved = await capture(projectId, credential);
  await db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()+interval '150 milliseconds' WHERE id=${saved.id}`;
  let pending!: Promise<Awaited<ReturnType<typeof extension>>>;
  await db.begin(async tx => { await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`; pending = extension(`/capture-sessions/${saved.id}/finish`, credential, finishProposal(saved)); await Bun.sleep(250); });
  expect((await pending).status).toBe(410);
  const next = await capture(projectId, credential);
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE credential_digest=${digest(credential)}`;
  await db.begin(async tx => { await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`; pending = extension(`/capture-sessions/${next.id}/finish`, credential, finishProposal(next)); await Bun.sleep(250); });
  expect((await pending).status).toBe(401);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
});

test("blank creation status cannot report absence while a streamed proposal can still commit", async () => {
  const { actor, projectId } = await setup("draft-create-stream"); const second = { cookie: "" };
  expect((await fixture.request("/api/auth/signin", second, { email: "draft-create-stream@example.test", password: "test-password-123" })).status).toBe(200);
  const proposal = blank(), bytes = new TextEncoder().encode(JSON.stringify(proposal)); let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 20)); } });
  const pending = fetch(`${fixture.origin}/api/projects/${projectId}/contents`, { method: "POST", headers: { Cookie: actor.client.cookie, Origin: fixture.origin, "Content-Type": "application/json" }, body });
  await Bun.sleep(100); let resolved = false;
  const status = fixture.request(`/api/projects/${projectId}/content-operations/${proposal.operationId}`, second).then(result => { resolved = true; return result; });
  await Bun.sleep(100); const premature = resolved;
  controller.enqueue(bytes.subarray(20)); controller.close();
  const result = await pending; expect(result.status).toBe(201);
  expect((await status).data.content.id).toBe((await result.json()).content.id); expect(premature).toBe(false);
});

test("aborted review and blank bodies release recovery gates without receipts or partial Drafts", async () => {
  const { actor, projectId } = await setup("draft-body-abort"); const credential = await login(actor.client), saved = await capture(projectId, credential);
  const api = createApi(db, undefined, { storageRoot: root });
  for (const kind of ["blank", "finish"] as const) {
    const proposal = kind === "blank" ? blank() : finishProposal(saved), abort = new AbortController();
    const bytes = new TextEncoder().encode(JSON.stringify(proposal));
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes.subarray(0, 20)); } });
    const path = kind === "blank" ? `/api/projects/${projectId}/contents` : `/api/extension/capture-sessions/${saved.id}/finish`;
    const headers: Record<string, string> = kind === "blank" ? { Cookie: actor.client.cookie, Origin: fixture.origin, "Content-Type": "application/json" } : { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" };
    const pending = api(new Request(`${fixture.origin}${path}`, { method: "POST", headers, body, signal: abort.signal }));
    await Bun.sleep(100); abort.abort(); expect((await pending).status).toBe(408);
    const checked = kind === "blank" ? await fixture.request(`/api/projects/${projectId}/content-operations/${proposal.operationId}`, actor.client) : await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, credential);
    expect(checked.status).toBe(200); expect(checked.data.content).toBeNull();
    expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
  }
  expect((await extension(`/capture-sessions/${saved.id}/finish`, credential, finishProposal(saved))).status).toBe(201);
});

test("review omission preserves Library originals until staging expiry while selected history remains protected", async () => {
  const { actor, projectId } = await setup("draft-review-subset"); const credential = await login(actor.client), saved = await capture(projectId, credential, "document", 3);
  const proposal = finishProposal(saved); proposal.actions = [proposal.actions[1]!];
  const result = await extension(`/capture-sessions/${saved.id}/finish`, credential, proposal); expect(result.status).toBe(201);
  expect((await fixture.request(`/api/contents/${result.data.content.id}`, actor.client)).data.draft.sections[0].blocks).toHaveLength(1);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${projectId}`).toHaveLength(3);
  await db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()-interval '1 second' WHERE id=${saved.id}`;
  expect((await cleanupExpiredCaptures(db)).failed).toBe(0);
  const remaining = await db`SELECT id::text FROM media_assets WHERE project_id=${projectId}`;
  expect(remaining.map((row: { id: string }) => row.id)).toEqual([saved.actions[1].asset.id]);
  expect((await fixture.request(`/api/projects/${projectId}/media/${saved.actions[1].asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(409);
});

test("Finish rechecks Project membership after review streaming and hides another actor's result", async () => {
  const { actor, org, projectId } = await setup("draft-finish-member"); const member = await fixture.signup("draft-finish-member-user");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  const credential = await login(member.client), saved = await capture(projectId, credential), proposal = finishProposal(saved), ownerToken = await login(actor.client);
  expect((await extension(`/capture-sessions/${saved.id}/finish`, ownerToken, proposal)).status).toBe(404);
  expect((await extension(`/capture-sessions/${saved.id}/finish-operations/${proposal.operationId}`, ownerToken)).status).toBe(404);
  const bytes = new TextEncoder().encode(JSON.stringify(proposal)); let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 20)); } });
  const pending = fetch(`${fixture.origin}/api/extension/capture-sessions/${saved.id}/finish`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" }, body });
  await Bun.sleep(100);
  expect((await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, actor.client, {})).status).toBe(200);
  controller.enqueue(bytes.subarray(20)); controller.close(); expect((await pending).status).toBe(404);
  expect(await db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(0);
  expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${saved.id}`).toHaveLength(2);
});
