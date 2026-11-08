import { legacyParagraph } from './test-legacy-body';
import { expect, test, spyOn } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createId, createDocumentSection, removeDocumentSection, restoreDocumentSection, createDocumentStep, createDocumentText, createDocumentCallout, createDocumentHeader, createDocumentDivider, createDocumentGif, documentSectionRecords, decodeDraft, documentSectionPlacement, type DocumentDraft } from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftModernSectionController } from "./draft-modern-section-controller";
async function hash(value: unknown) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value))))].map(b => b.toString(16).padStart(2, "0")).join(""); }
function fixture(populated = false) {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "Unrelated summary").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, id = createId();
  createDocumentSection(doc, id, "Reviewed Section", { previousSectionId: draft.sections[0]!.id, nextSectionId: null }, {});
  const map = (doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(id)!, title = map.get("title") as Y.Text;
  title.delete(0, title.length); title.insert(0, "  Reviewed Section  ");
  if (populated) {
    let previous: string | null = null;
    for (const type of ["step", "text", "tip", "alert", "header", "divider", "gif"] as const) {
      const blockId = createId(), gap = { sectionId: id, previousBlockId: previous, nextBlockId: null };
      if (type === "step") {
        createDocumentStep(doc, blockId, "Instruction", gap, {});
        const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(blockId)!;
        block.set("assetId", createId()); (block.get("altText") as Y.Text).insert(0, "Protected screenshot");
        block.set("crop", { x: 0.1, y: 0.2, width: 0.7, height: 0.6 });
        (block.get("annotations") as Y.Array<unknown>).insert(0, [{ id: createId(), type: "highlight", x: 0.2, y: 0.3, width: 0.2, height: 0.2, label: "Saved mark" }]);
      } else if (type === "text") createDocumentText(doc, blockId, gap, {});
      else if (type === "tip" || type === "alert") createDocumentCallout(doc, blockId, type, gap, {});
      else if (type === "header") createDocumentHeader(doc, blockId, "Saved heading", gap, {});
      else if (type === "divider") createDocumentDivider(doc, blockId, gap, {});
      else createDocumentGif(doc, blockId, { assetId: createId(), altText: "Saved animation" }, gap, {});
      if (["step", "text", "tip"].includes(type)) {
        const body = ((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(blockId)!.get("body") as Y.XmlFragment);
        const text = new Y.XmlText(); legacyParagraph(body).insert(0, [text]); text.insert(0, "Saved bold body", { bold: {} });
      }
      previous = blockId;
    }
  }
  const section = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft).sections[1]!, placement = documentSectionPlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, id);
  const content = { id: createId(), projectId: createId(), kind: "document" as const, generation: 1, revision: 3 };
  const current = () => ({ content, draft: decodeDraft(Y.encodeStateAsUpdate(doc)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function saved(uuid: string, malformed = "", generation = 1) {
    const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    try {
      if (malformed !== "lifecycle") removeDocumentSection(copy, id, placement, {});
      if (malformed === "payload") { const text = ((copy.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(id)!.get("title") as Y.Text); text.insert(0, "Changed"); }
      const operation = { operationId: uuid, action: "delete", sectionId: id, placement, sectionDigest: await hash(section), sourceOperationId: null, generation: 1, revision: 4 };
      if (malformed === "extra") Object.assign(operation, { extra: true });
      if (malformed === "digest") operation.sectionDigest = "0".repeat(64);
      if (malformed === "source") operation.sourceOperationId = crypto.randomUUID() as never;
      if (malformed === "revision") operation.revision = 5;
      if (malformed === "placement") Object.assign(operation.placement, { extra: true });
      return { ...current(), content: { ...content, revision: malformed === "currentRevision" ? "4" as never : 4, generation }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation };
    } finally { copy.destroy(); }
  }
  return { doc, id, section, placement, content, current, saved };
}
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++) await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }
function controller(f: ReturnType<typeof fixture>, request: typeof api, older = () => {}, flush = async () => {}) {
  return new DraftModernSectionController(f.content.id, 1, f.doc, { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider, () => {}, async () => {}, () => true, flush, request, () => {}, () => true, older);
}
test("Section delete freezes exact native title and recovers lost commit via one GET only", async () => {
  const f = fixture(); let posts = 0, gets = 0, uuid = "", release = () => {};
  const request = (async (path: string, body?: any) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; uuid = path.split("/").at(-1)!; expect(body).toEqual({ generation: 1, action: "delete", sectionId: f.id, title: null, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null }); throw new ApiError("Lost response"); }
    gets++; expect(path).toBe(`/api/contents/${f.content.id}/section-operations/${uuid}?generation=1`); return f.saved(uuid);
  }) as typeof api;
  const c = controller(f, request, undefined, () => new Promise<void>(r => { release = r; })), review = structuredClone(f.section);
  let pending: Promise<any> | undefined;
  try { pending = c.delete(f.id, f.placement, 3, review); review.title = "Caller mutated"; release(); await until(() => c.view.unknown); c.dismissError(); expect(c.view.unknown).toBe(true); await c.check(); expect((await pending).action).toBe("delete"); expect(posts).toBe(1); expect(gets).toBe(1); expect((decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DocumentDraft).sections).toHaveLength(1); }
  finally { c.destroy(); await pending?.catch(() => {}); f.doc.destroy(); }
});
test("Section delete malformed receipt/static digest/full retained payload never merges", async () => {
  for (const malformed of ["extra", "digest", "source", "revision", "placement", "payload", "lifecycle", "currentRevision"]) {
    const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
    const c = controller(f, (async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split("/").at(-1)!, malformed)) as typeof api); let pending: Promise<any> | undefined;
    try { pending = c.delete(f.id, f.placement, 3, f.section).catch((e: Error) => e); await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});
test("Section review flushes but Delete preserves frozen reviewed revision", async () => {
  const f = fixture(); let flushed = false;
  const request = (async (path: string, body?: any) => { expect(flushed).toBe(true); if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 9 } }; expect(body.expectedRevision).toBe(3); throw new ApiError("Changed", 409); }) as typeof api;
  const c = controller(f, request, undefined, async () => { flushed = true; });
  try { const review = await c.reviewDeletion(f.id); expect(review).toMatchObject({ revision: 9, placement: f.placement }); expect(review.draft.sections[1]).toEqual(f.section); await expect(c.delete(f.id, f.placement, 3, f.section)).rejects.toThrow("Changed"); }
  finally { c.destroy(); f.doc.destroy(); }
});
test("Section absence ends unknown without resending", async () => {
  const f = fixture(); let posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => { if (path.endsWith(f.content.id)) return f.current(); if (body) { posts++; throw new ApiError("Lost"); } return f.current(); }) as typeof api); let pending: Promise<any> | undefined;
  try { pending = c.delete(f.id, f.placement, 3, f.section).catch((e: Error) => e); await until(() => c.view.unknown); await c.check(); expect(await pending).toBeInstanceOf(Error); expect(c.view).toMatchObject({ unknown: false, conflict: true }); expect(posts).toBe(1); }
  finally { c.destroy(); await pending; f.doc.destroy(); }
});
test("known different Section generation fences synchronously before deferred digest", async () => {
  const f = fixture(), value = await f.saved("unused", "", 2), digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(f.section)));
  let stale = false, hashing = false, release = (_v: ArrayBuffer) => {};
  const c = controller(f, (async (path: string) => path.endsWith(f.content.id) ? f.current() : { ...value, operation: { ...value.operation, operationId: path.split("/").at(-1)! } }) as typeof api, () => { stale = true; });
  const spy = spyOn(crypto.subtle, "digest").mockImplementation(() => { hashing = true; return new Promise<ArrayBuffer>(r => { release = r; }); }); let pending: Promise<any> | undefined;
  try { pending = c.delete(f.id, f.placement, 3, f.section).catch((e: Error) => e); await until(() => hashing); expect(stale).toBe(true); release(digest); expect((await pending).message).toContain("earlier Draft"); }
  finally { spy.mockRestore(); release(digest); c.destroy(); await pending; f.doc.destroy(); }
});


test("populated Section deletion retains all seven ordered payloads and nested identities", async () => {
  const f = fixture(true), sections = f.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>, blocks = f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const sectionMap = sections.get(f.id)!, title = sectionMap.get("title"), order = sectionMap.get("blockOrder");
  const identities = f.section.blocks.map(block => { const map = blocks.get(block.id)!; return { id: block.id, map, title: map.get("title"), alt: map.get("altText"), body: map.get("body"), marks: map.get("annotations") }; });
  const c = controller(f, (async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split("/").at(-1)!)) as typeof api);
  try {
    expect((await c.delete(f.id, f.placement, 3, f.section)).action).toBe("delete");
    const retained = documentSectionRecords(f.doc).find(record => record.id === f.id)!;
    expect(retained.section).toEqual(f.section); expect(retained.deleted).toBe(true); expect(f.section.blocks.map(block => block.type)).toEqual(["step", "text", "tip", "alert", "header", "divider", "gif"]);
    expect(sections.get(f.id)).toBe(sectionMap); expect(sectionMap.get("title")).toBe(title); expect(sectionMap.get("blockOrder")).toBe(order);
    for (const item of identities) { const map = blocks.get(item.id)!; expect(map).toBe(item.map); expect(map.get("title")).toBe(item.title); expect(map.get("altText")).toBe(item.alt); expect(map.get("body")).toBe(item.body); expect(map.get("annotations")).toBe(item.marks); expect(map.get("deleted")).toBe(true); }
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Section original deletion Undo sends immutable source and rejects restored wrong actual gap", async () => {
  const f = fixture(true), source = crypto.randomUUID(), sectionDigest = await hash(f.section);
  removeDocumentSection(f.doc, f.id, f.placement, {});
  const request = (async (path: string, body?: any) => {
    if (path.endsWith(f.content.id)) return f.current();
    expect(body).toMatchObject({ action: "restore", sourceOperationId: source, expectedOperationId: source, expectedRevision: null, title: null });
    const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    try {
      restoreDocumentSection(copy, f.id, { previousSectionId: null, nextSectionId: f.placement.previousSectionId }, {});
      return { ...f.current(), content: { ...f.content, revision: 4 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation: { operationId: path.split("/").at(-1)!, action: "restore", sectionId: f.id, placement: f.placement, sectionDigest, sourceOperationId: source, generation: 1, revision: 4 } };
    } finally { copy.destroy(); }
  }) as typeof api;
  const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), pending = c.inverse({ operationId: source, action: "delete", sectionId: f.id, placement: f.placement, sectionDigest, sourceOperationId: source, generation: 1, revision: 3 }, "undo", source).catch((e: Error) => e);
  try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
  finally { c.destroy(); await pending; f.doc.destroy(); }
});

test("Section last-active review refuses and disposed review cannot return private snapshot", async () => {
  const f = fixture(); removeDocumentSection(f.doc, f.id, f.placement, {});
  const c = controller(f, (async () => f.current()) as typeof api);
  try { await expect(c.reviewDeletion(f.placement.previousSectionId!)).rejects.toThrow("at least one Section"); }
  finally { c.destroy(); f.doc.destroy(); }
  const second = fixture(); let release = () => {};
  const closed = controller(second, (async () => second.current()) as typeof api, undefined, () => new Promise<void>(r => { release = r; }));
  const pending = closed.reviewDeletion(second.id); closed.destroy(); release();
  try { await expect(pending).rejects.toThrow("room closed"); }
  finally { second.doc.destroy(); }
});

test("Section delete also freezes the exact reviewed gap before native flush", async () => {
  const f = fixture(); let release = () => {}, submitted: unknown;
  const original = structuredClone(f.placement);
  const c = controller(f, (async (path: string, body?: any) => { if (path.endsWith(f.content.id)) return f.current(); submitted = structuredClone(body.placement); return f.saved(path.split("/").at(-1)!); }) as typeof api, undefined, () => new Promise<void>(r => { release = r; }));
  const gap = structuredClone(f.placement), pending = c.delete(f.id, gap, 3, f.section).catch((e: Error) => e);
  try { gap.previousSectionId = null; release(); await until(() => !c.view.pending); expect(submitted).toEqual(original); const result = await pending; if (result instanceof Error) throw result; expect(result.action).toBe("delete"); }
  finally { c.destroy(); f.doc.destroy(); }
});

test("modern Section controller preserves exact legacy inverse wire and lost-ack status", async () => {
  const f = fixture(); let uuid = "", posts = 0, gets = 0;
  const source = crypto.randomUUID(), titleDigest = "a".repeat(64);
  const request = (async (path: string, body?: any) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) {
      posts++; uuid = path.split("/").at(-1)!;
      expect(body).toEqual({ generation: 1, action: "remove", sectionId: f.id, title: null, placement: f.placement, expectedRevision: null, expectedOperationId: source, expectedTitleDigest: titleDigest });
      removeDocumentSection(f.doc, f.id, f.placement, {}); throw new ApiError("Legacy acknowledgement lost");
    }
    gets++; expect(path).toBe(`/api/contents/${f.content.id}/section-operations/${uuid}?generation=1`);
    return { ...f.current(), operation: { operationId: uuid, action: "remove", sectionId: f.id, placement: f.placement, titleDigest, generation: 1, revision: 4 } };
  }) as typeof api;
  const c = controller(f, request), pending = c.inverse({ operationId: source, action: "create", sectionId: f.id, placement: f.placement, titleDigest, generation: 1, revision: 3 }, "undo", source);
  try { await until(() => c.view.unknown); await c.check(); expect((await pending).action).toBe("remove"); expect(posts).toBe(1); expect(gets).toBe(1); expect(c.view.unknown).toBe(false); }
  finally { c.destroy(); f.doc.destroy(); }
});
