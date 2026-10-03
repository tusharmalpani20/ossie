import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createDocumentSection, createId, decodeDraft, type DocumentDraft } from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftModernSectionController } from "./draft-modern-section-controller";
import { generationOperationView as sectionGenerationView } from "./draft-generation-operation-view";
const fallback = { pending: false, unknown: false, conflict: false, error: "" };
async function until(fn: () => boolean) { for (let n = 0; n < 100 && !fn(); n++) await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }

test("stale facade retains exact unknown Section outcome and Check after Restore without old-state merge", async () => {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const sectionId = createId(), draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
  const placement = { previousSectionId: draft.sections[0]!.id, nextSectionId: null };
  createDocumentSection(doc, sectionId, "Retained Section", placement, {});
  const section = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft).sections[1]!;
  const bytes = Y.encodeStateAsUpdate(doc), restored = new Y.Doc();
  Y.applyUpdate(restored, bytes);
  (restored.getMap("draft").get("summary") as Y.Text).insert(0, "Restored generation prose");
  const restoredBytes = Y.encodeStateAsUpdate(restored), contentId = createId(), projectId = createId();
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(section))))].map(b => b.toString(16).padStart(2, "0")).join("");
  let operationId = "", posts = 0, gets = 0, stale = false;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${contentId}`) return { content: { id: contentId, projectId, kind: "document", generation: 1, revision: 3 }, draft: decodeDraft(bytes), stateBase64: Buffer.from(bytes).toString("base64") };
    if (body) { posts++; operationId = path.split("/").at(-1)!; throw new ApiError("Committed acknowledgement lost"); }
    gets++; expect(path).toBe(`/api/contents/${contentId}/section-operations/${operationId}?generation=1`);
    return { content: { id: contentId, projectId, kind: "document", generation: 2, revision: 1 }, draft: decodeDraft(restoredBytes), stateBase64: Buffer.from(restoredBytes).toString("base64"), operation: { operationId, action: "delete", sectionId, placement, sectionDigest: digest, sourceOperationId: null, generation: 1, revision: 4 } };
  }) as typeof api;
  const controller = new DraftModernSectionController(contentId, 1, doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true, async () => {}, request, () => {}, () => false, () => { stale = true; });
  const result = controller.delete(sectionId, placement, 3, section).catch((e: Error) => e);
  try {
    await until(() => controller.view.unknown);
    const generationView = sectionGenerationView(controller, fallback, true);
    expect(generationView.unknown).toBe(true); expect(generationView.pending).toBe(false);
    // The next stale publication must continue exposing Check, with a copy of
    // controller state rather than resetting or sharing mutable facade state.
    const published = sectionGenerationView(controller, fallback);
    expect(published.unknown).toBe(true); expect(published).not.toBe(controller.view);
    published.unknown = false; expect(controller.view.unknown).toBe(true);
    await controller.check();
    const outcome = await result; expect(outcome).toBeInstanceOf(Error); if (!(outcome instanceof Error)) throw new Error("Earlier result entered the new room"); expect(outcome.message).toContain("earlier Draft");
    expect(stale).toBe(true); expect(posts).toBe(1); expect(gets).toBe(1); expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    const settled = sectionGenerationView(controller, fallback);
    expect(settled.unknown).toBe(false); expect(settled.error).toContain("earlier Draft");
  } finally { controller.destroy(); await result; restored.destroy(); doc.destroy(); }
});

test("generation retirement closes resolved Section controller without private proposal state", () => {
  let destroyed = 0;
  const idle = { view: { ...fallback }, destroy() { destroyed++; } };
  expect(sectionGenerationView(idle, fallback, true)).toEqual(fallback); expect(destroyed).toBe(1);
  expect(sectionGenerationView(undefined, fallback)).toEqual(fallback);
  const pending = { view: { ...fallback, pending: true }, destroy() { destroyed++; } };
  expect(sectionGenerationView(pending, fallback, true).pending).toBe(true);
  expect(destroyed).toBe(1);
});
