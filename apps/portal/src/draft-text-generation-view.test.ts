import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createDocumentText, createId, decodeDraft, type DocumentDraft } from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftTextController } from "./draft-text-controller";
import { generationOperationView as textGenerationView } from "./draft-generation-operation-view";
const fallback = { pending: false, unknown: false, conflict: false, error: "" };
async function until(fn: () => boolean) { for (let n = 0; n < 100 && !fn(); n++) await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }

for (const phase of ["pending", "unknown"] as const) test(`Text ${phase} outcome survives facade retirement and exact old-generation Check without merge or success`, async () => {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "Original summary").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, blockId = createId();
  const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentText(doc, blockId, placement, {});
  const body = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft).sections[0]!.blocks[0]!;
  if (body.type !== "text") throw new Error();
  const bytes = Y.encodeStateAsUpdate(doc), restored = new Y.Doc(); Y.applyUpdate(restored, bytes);
  (restored.getMap("draft").get("summary") as Y.Text).insert(0, "Restored generation prose");
  const restoredBytes = Y.encodeStateAsUpdate(restored), contentId = createId(), projectId = createId();
  const bodyDigest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(body.body))))].map(b => b.toString(16).padStart(2, "0")).join("");
  let operationId = "", posts = 0, gets = 0, stale = false, success = false;
  const request = (async (path: string, proposal?: unknown) => {
    if (path === `/api/contents/${contentId}`) return { content: { id: contentId, projectId, kind: "document", generation: 1, revision: 3 }, draft: decodeDraft(bytes), stateBase64: Buffer.from(bytes).toString("base64") };
    if (proposal) { posts++; operationId = path.split("/").at(-1)!; throw new ApiError("Committed acknowledgement lost"); }
    gets++; expect(path).toBe(`/api/contents/${contentId}/text-operations/${operationId}?generation=1`);
    return { content: { id: contentId, projectId, kind: "document", generation: 2, revision: 1 }, draft: decodeDraft(restoredBytes), stateBase64: Buffer.from(restoredBytes).toString("base64"), operation: { operationId, action: "delete", blockId, placement, bodyDigest, sourceOperationId: null, generation: 1, revision: 4 } };
  }) as typeof api;
  let release = () => {};
  const controller = new DraftTextController(contentId, 1, doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true, request, () => {}, () => false, () => { stale = true; }, () => new Promise<void>(r => { release = r; }));
  const result = controller.delete(blockId, placement, 3, body.body).then(value => { success = true; return value; }, (e: Error) => e);
  try {
    // Poll can observe a new generation while the original submit is pending,
    // as well as after its acknowledgement becomes uncertain.
    if (phase === "pending") expect(textGenerationView(controller, fallback, true).pending).toBe(true);
    release(); await until(() => controller.view.unknown);
    const retired = textGenerationView(controller, fallback, true);
    expect(retired.unknown).toBe(true); expect(retired.pending).toBe(false);
    const published = textGenerationView(controller, fallback);
    expect(published.unknown).toBe(true); expect(published).not.toBe(controller.view);
    published.unknown = false; expect(controller.view.unknown).toBe(true);
    await controller.check();
    const outcome = await result; expect(outcome).toBeInstanceOf(Error); if (!(outcome instanceof Error)) throw new Error("Old Text outcome registered");
    expect(outcome.message).toContain("earlier Draft"); expect(success).toBe(false); expect(stale).toBe(true);
    expect(posts).toBe(1); expect(gets).toBe(1); expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    const settled = textGenerationView(controller, fallback);
    expect(settled.unknown).toBe(false); expect(settled.error).toContain("earlier Draft");
  } finally { release(); controller.destroy(); await result; restored.destroy(); doc.destroy(); }
});

test("Text generation state retires only settled controllers and never aliases view", () => {
  let destroyed = 0;
  const controller = { view: { ...fallback }, destroy() { destroyed++; } };
  expect(textGenerationView(controller, fallback, true)).toEqual(fallback); expect(destroyed).toBe(1);
  expect(textGenerationView(undefined, fallback)).toEqual(fallback);
});
