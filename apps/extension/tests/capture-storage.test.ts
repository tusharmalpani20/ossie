import { expect, test } from "bun:test";
import { CaptureStorage, CAPTURE_STORAGE_KEY, CAPTURE_MAX_PNG_BYTES, type CaptureStorageAdapter } from "../src/capture-storage";
import type { CaptureRecord } from "../src/capture-types";
const id = "01K6DECKBR89TE8WT9PS38EVKN";
const uuid = "3b749df4-2b8a-45b1-89e4-a11f9ce4e612";
function record(): CaptureRecord {
  return { version: 1, scope: { instanceId: id, origin: "http://localhost:4000", actorId: id, organizationId: id, projectId: id, kind: "document", instanceLabel: "Local", organizationName: "Org", projectName: "Project" },
    createOperationId: uuid, serverReceipt: null, localState: "paused", pendingAction: null, finish: null, saved: null, error: null };
}
function fake() {
  let stored: Record<string, unknown> = {};
  let fail = false;
  const writes: Record<string, unknown>[] = [];
  const adapter: CaptureStorageAdapter = { get: async () => structuredClone(stored), set: async value => { if (fail) throw new Error("quota"); stored = { ...stored, ...structuredClone(value) }; writes.push(value); }, remove: async key => { if (fail) throw new Error("quota"); delete stored[key]; } };
  return { adapter, writes, fail: () => { fail = true; }, inject: (value: unknown) => { stored[CAPTURE_STORAGE_KEY] = value; } };
}
test("capture restart pauses recording and retains only exact bound pending operation", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  value.localState = "recording";
  value.pendingAction = { operationId: uuid, metadata: { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() }, pngDataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  await store.save(value, null);
  expect((await store.read({ restart: true }))?.localState).toBe("paused");
  expect((await store.read())?.createOperationId).toBe(uuid);
  expect((await store.read())?.pendingAction).toEqual(value.pendingAction);
  f.fail();
  await expect(store.save({ ...value, localState: "interrupted" }, uuid)).rejects.toThrow();
  expect((await store.read())?.pendingAction).toEqual(value.pendingAction);
  expect(JSON.stringify(f.writes)).not.toContain("tabId");
});
test("storage rejects private extra fields, mismatched scope, stale replacement and malformed persisted state", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  await expect(store.save({ ...value, credential: "secret" } as CaptureRecord, uuid)).rejects.toThrow();
  await expect(store.save({ ...value, scope: { ...value.scope, origin: "http://localhost:4001" } }, uuid)).rejects.toThrow();
  await expect(store.clear("unrelated")).rejects.toThrow();
  f.inject({ ...value, binding: { tabId: 3, nonce: "old" } });
  await expect(store.read()).rejects.toThrow();
});
test("quota and byte bounds preserve the last durable item without accepting another capture", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  const metadata = { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() };
  const bytes = Buffer.alloc(CAPTURE_MAX_PNG_BYTES + 1); bytes.set([137,80,78,71,13,10,26,10]);
  await expect(store.save({ ...value, pendingAction: { operationId: uuid, metadata, pngDataUrl: "data:image/png;base64," + bytes.toString("base64") } }, uuid)).rejects.toThrow();
  f.fail();
  await expect(store.save({ ...value, localState: "interrupted" }, uuid)).rejects.toThrow();
  expect((await store.read())?.localState).toBe("paused");
});

test("parallel writes serialize and freeze pending proposals without leaking a replacement across captures", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  const first = store.save({ ...value, error: "First" }, uuid);
  const second = store.save({ ...value, error: "Second" }, uuid);
  await Promise.all([first, second]); expect((await store.read())?.error).toBe("Second");
  const pending = { operationId: uuid, metadata: { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() }, pngDataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  await store.save({ ...value, pendingAction: pending }, uuid);
  await expect(store.save({ ...value, pendingAction: { ...pending, metadata: { ...pending.metadata, instruction: "Changed proposal" } } }, uuid)).rejects.toThrow();
  expect((await store.read())?.pendingAction?.metadata.instruction).toBe("Click button");
  await store.clear(uuid);
  const nextId = "3b749df4-2b8a-45b1-89e4-a11f9ce4e613";
  await store.save({ ...value, createOperationId: nextId }, null);
  await expect(store.clear(uuid)).rejects.toThrow();
  expect((await store.read())?.createOperationId).toBe(nextId);
});
