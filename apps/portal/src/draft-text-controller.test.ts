import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  duplicateDocumentBlock, copiedDocumentBlock, type DocumentText, type DocumentBlockPlacement,
  buildBlankDraft,
  decodeDraft,
  createId,
  createDocumentText,
  removeDocumentText,
  restoreDocumentText,
  getDocumentBody,
  documentTextRecords,
} from "@ossie/shared";
import {
  DraftTextController,
  type TextProposal,
} from "./draft-text-controller";
import type { TextHistory } from "./draft-session-history";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";

test("lost Text creation response recovers the allocated block exactly once; remove/restore retains its fragment", async () => {
  const doc = new Y.Doc(),
    server = new Y.Doc();
  const initial = buildBlankDraft("document", "Guide", "");
  Y.applyUpdate(doc, initial.state);
  Y.applyUpdate(server, initial.state);
  const draft = decodeDraft(initial.state);
  if (draft.kind !== "document") throw new Error();
  const placement = {
    sectionId: draft.sections[0]!.id,
    previousBlockId: null,
    nextBlockId: null,
  };
  const content = {
    id: "content",
    projectId: createId(),
    kind: "document",
    generation: 1,
    revision: 1,
  } as ContentReceipt["content"];
  const provider = {
    unsyncedChanges: 0,
    flushPendingUpdates() {},
  } as HocuspocusProvider;
  const calls: { path: string; body?: TextProposal }[] = [],
    receipts = new Map<string, unknown>();
  let id = "",
    revision = 1;
  const request = async (path: string, body?: TextProposal) => {
    calls.push({ path, body });
    if (path === "/api/contents/content")
      return {
        content: { ...content, revision },
        draft: decodeDraft(Y.encodeStateAsUpdate(server)),
      };
    const uuid = path.split("/").at(-1)!.split("?")[0]!;
    if (!body) return receipts.get(uuid);
    if (body.action === "create") {
      id = createId();
      createDocumentText(server, id, body.placement, {});
    }
    if (body.action === "remove")
      removeDocumentText(server, id, body.placement, {});
    if (body.action === "restore")
      restoreDocumentText(server, id, body.placement, {});
    const operation: TextHistory = {
      operationId: uuid,
      action: body.action,
      blockId: id,
      placement: body.placement,
      bodyDigest: Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(documentTextRecords(server).find(record => record.id === id)!.body)))).toString("hex"),
      sourceOperationId: body.sourceOperationId,
      generation: 1,
      revision: ++revision,
    };
    const receipt = {
      content: { ...content, revision },
      draft: decodeDraft(Y.encodeStateAsUpdate(server)),
      operation,
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString(
        "base64",
      ),
    };
    receipts.set(uuid, receipt);
    if (body.action === "create") throw new ApiError("Lost response", 0);
    return receipt;
  };
  const controller = new DraftTextController(
    "content",
    1,
    doc,
    provider,
    () => {},
    async () => {},
    () => true,
    request as typeof api,
  );
  try {
    const promise = controller.create(placement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.view.unknown).toBe(true);
    expect(controller.view.error).toContain("Lost response");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(draft);
    await controller.check();
    const created = await promise;
    expect(created.blockId).toBe(id);
    expect(calls.filter((call) => call.body?.action === "create").length).toBe(
      1,
    );
    expect(calls[2]!.path).toBe(`${calls[1]!.path}?generation=1`);
    const fragment = getDocumentBody(doc, id);
    const removed = await controller.inverse(
      created,
      "undo",
      created.operationId,
    );
    expect(() => getDocumentBody(doc, id)).toThrow();
    await controller.inverse(created, "redo", removed.operationId);
    expect(getDocumentBody(doc, id)).toBe(fragment);
    const writes = calls.filter((call) => call.body).map((call) => call.body!);
    expect(writes[0]).toEqual({
      generation: 1,
      action: "create",
      blockId: null,
      placement,
      expectedRevision: 1,
      expectedOperationId: null,
      sourceOperationId: null,
    });
    expect(writes[1]).toEqual({
      generation: 1,
      action: "remove",
      blockId: id,
      placement,
      expectedRevision: null,
      expectedOperationId: created.operationId,
      sourceOperationId: created.operationId,
    });
    expect(writes[2]!.expectedOperationId).toBe(removed.operationId);
  } finally {
    controller.destroy();
    doc.destroy();
    server.destroy();
  }
});

test("Text status failure keeps the same unknown attempt; confirmed absence stops for fresh review without another POST", async () => {
  const doc = new Y.Doc();
  const initial = buildBlankDraft("document", "Guide", "");
  Y.applyUpdate(doc, initial.state);
  const draft = decodeDraft(initial.state);
  if (draft.kind !== "document") throw new Error();
  const placement = {
    sectionId: draft.sections[0]!.id,
    previousBlockId: null,
    nextBlockId: null,
  };
  const content = {
    id: "content",
    projectId: createId(),
    kind: "document",
    generation: 1,
    revision: 1,
  } as ContentReceipt["content"];
  const provider = {
    unsyncedChanges: 0,
    flushPendingUpdates() {},
  } as HocuspocusProvider;
  const writes: { path: string; body: TextProposal }[] = [];
  let status = 0;
  const request = async (path: string, body?: TextProposal) => {
    if (path === "/api/contents/content") return { content, draft };
    if (body) {
      writes.push({ path, body });
      throw new ApiError(
        writes.length === 1 ? "Lost" : "Gap changed",
        writes.length === 1 ? 503 : 409,
      );
    }
    if (++status === 1) throw new ApiError("Server unavailable", 503);
    return {
      content,
      draft,
      operation: null,
      stateBase64: Buffer.from(initial.state).toString("base64"),
    };
  };
  const controller = new DraftTextController(
    "content",
    1,
    doc,
    provider,
    () => {},
    async () => {},
    () => true,
    request as typeof api,
  );
  try {
    const promise = controller.create(placement),
      result = promise.then(
        () => null,
        (reason) => reason,
      );
    await new Promise((resolve) => setTimeout(resolve, 0));
    await controller.check();
    expect(controller.view.unknown).toBe(true);
    expect(writes.length).toBe(1);
    await controller.check();
    expect((await result).message).toContain("no saved receipt");
    expect(writes.length).toBe(1);
    expect(controller.view.conflict).toBe(true);
    expect(controller.view.unknown).toBe(false);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(draft);
  } finally {
    controller.destroy();
    doc.destroy();
  }
});

// Duplication uses actual native source/copy state; the transport supplies receipts only.

async function settleDuplicate(controller: DraftTextController) {
  const deadline = Date.now() + 1000;
  while (controller.view.pending && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 1));
  expect(controller.view.pending).toBe(false);
}
async function duplicateFixture(kind: "text", mode = "valid") {
  const doc = new Y.Doc(), server = new Y.Doc();
  Y.applyUpdate(server, buildBlankDraft("document", "Guide", "").state);
  const initial = decodeDraft(Y.encodeStateAsUpdate(server)); if (initial.kind !== "document") throw Error();
  const sourceId = createId(), newId = createId(), contentId = createId();
  const empty = { sectionId: initial.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentText(server, sourceId, empty, {});
  const sourceMap = (server.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(sourceId)!;
  const body = sourceMap.get("body") as Y.XmlFragment, paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
  text.insert(0, "  Rich 🐙 source  ", { bold: {} }); paragraph.insert(0, [text]);
  body.delete(0, body.length); body.insert(0, [paragraph]);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
  const reviewed = decodeDraft(Y.encodeStateAsUpdate(server)); if (reviewed.kind !== "document") throw Error();
  const source = reviewed.sections[0]!.blocks[0] as DocumentText;
  const sourceSnapshot = structuredClone(source);
  const placement: DocumentBlockPlacement = { ...empty, previousBlockId: sourceId };
  const content = { id: contentId, projectId: createId(), kind: "document", generation: 1, revision: 4 } as ContentReceipt["content"];
  const calls: { path: string; body?: unknown }[] = [];
  let receipt: unknown;
  const sha = async (value: unknown) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)))).toString("hex");
  const request = async (path: string, proposal?: TextProposal) => {
    calls.push({ path, body: proposal });
    if (path === `/api/contents/${contentId}`) return { content, draft: decodeDraft(Y.encodeStateAsUpdate(server)) };
    if (!proposal) return receipt;
    expect(proposal).toEqual({ generation: 1, action: "duplicate", blockId: sourceId, placement: { ...empty, previousBlockId: sourceId }, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null });
    const result = duplicateDocumentBlock(server, newId, sourceId, [], proposal.placement, {});
    const operation = { operationId: path.split("/").at(-1)!, action: "duplicate", blockId: newId, placement: proposal.placement,
      bodyDigest: await sha((result.block as DocumentText).body), sourceOperationId: null, generation: 1, revision: 5,
      duplicateSource: { blockId: sourceId, blockDigest: await sha(sourceSnapshot), annotationIds: [] } };
    if (mode === "metadata") (operation.duplicateSource as unknown as Record<string, unknown>).extra = true;
    if (mode === "sourceDigest") operation.duplicateSource.blockDigest = "0".repeat(64);
    if (mode === "marks") operation.duplicateSource.annotationIds = [createId()] as never;
    if (mode === "copyDigest") operation.bodyDigest = "0".repeat(64);
    if (mode === "sourceId") operation.blockId = sourceId;
    if (mode === "nativeSource") text.insert(0, "changed");
    if (mode === "nativeCopy") {
      const copiedBody = (server.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(newId)!.get("body") as Y.XmlFragment;
      (copiedBody.get(0) as Y.XmlElement).insert(0, [new Y.XmlText("changed")]);
    }
    if (mode === "nativeGap") {
      const section = (server.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(empty.sectionId)!;
      const order = section.get("blockOrder") as Y.Array<string>; order.delete(0, 2); order.insert(0, [newId, sourceId]);
    }
    receipt = { content: { ...content, revision: 5 }, operation, draft: decodeDraft(Y.encodeStateAsUpdate(server)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString("base64") };
    if (mode === "lost") throw new ApiError("Lost response", 0);
    return receipt;
  };
  const provider = { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider;
  const controller = new DraftTextController(contentId, 1, doc, provider, () => {}, async () => {}, () => true, request as typeof api, () => {}, () => true, () => {}, async () => {});
  return { doc, server, controller, source, placement, newId, calls, text, close() { controller.destroy(); doc.destroy(); server.destroy(); } };
}

test("duplicate freezes rich full source and destination and recovers a lost response using GET only", async () => {
  for (const kind of ["text"] as const) {
    const f = await duplicateFixture(kind, "lost");
    const original = structuredClone(f.source), destination = structuredClone(f.placement);
    const outcome = f.controller.duplicate(f.source, f.placement, 4); outcome.catch(() => {});
    try {
      f.source.body.content = []; f.placement.previousBlockId = null;
      await settleDuplicate(f.controller); expect(f.controller.view.unknown).toBe(true);
      await f.controller.check(); const operation = await outcome;
      expect(operation.blockId).toBe(f.newId); expect(operation.placement).toEqual(destination);
      const saved = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (saved.kind !== "document") throw Error();
      expect(saved.sections[0]!.blocks[1]).toEqual(copiedDocumentBlock(original, f.newId, []));
      expect(f.calls.filter(call => call.body)).toHaveLength(1);
      expect(f.calls.at(-1)!.path).toContain("?generation=1");
    } finally { f.close(); }
  }
});
test("duplicate rejects malformed provenance, copied payload and same-revision native source/copy/gap without merge", async () => {
  for (const mode of ["metadata", "sourceDigest", "marks", "copyDigest", "sourceId", "nativeSource", "nativeCopy", "nativeGap"]) {
    const f = await duplicateFixture("text", mode), before = Y.encodeStateAsUpdate(f.doc);
    const outcome = f.controller.duplicate(f.source, f.placement, 4); outcome.catch(() => {});
    try {
      await settleDuplicate(f.controller); expect(f.controller.view.unknown).toBe(true);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      await f.controller.check(); expect(f.controller.view.unknown).toBe(true);
      expect(f.calls.filter(call => call.body)).toHaveLength(1); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.close(); }
  }
});
test("duplicate requires unchanged full authority source, reviewed revision and exact gap before POST", async () => {
  for (const mode of ["source", "revision", "gap"]) {
    const f = await duplicateFixture("text");
    try {
      if (mode === "source") f.text.insert(0, "Foreign edit");
      if (mode === "gap") f.placement.previousBlockId = null;
      await expect(f.controller.duplicate(f.source, f.placement, mode === "revision" ? 3 : 4)).rejects.toThrow("Review it again");
      expect(f.calls.filter(call => call.body)).toHaveLength(0);
    } finally { f.close(); }
  }
});

test('a mismatched Text receipt pauses editing and a valid status read recovers without repeating creation', async () => {
  const initial = buildBlankDraft('document', 'Guide', ''), doc = new Y.Doc(), server = new Y.Doc();
  Y.applyUpdate(doc, initial.state); Y.applyUpdate(server, initial.state);
  const draft = decodeDraft(initial.state);
  if (draft.kind !== 'document') throw Error('Expected Document');
  const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  const content = { id: 'content', projectId: createId(), kind: 'document', generation: 1, revision: 1 };
  let receipt: unknown, writes = 0;
  const request = async (path: string, proposal?: TextProposal) => {
    if (path === '/api/contents/content') return { content, draft };
    if (!proposal) return receipt;
    writes++;
    const id = createId(), created = createDocumentText(server, id, placement, {});
    const operation = { operationId: path.split('/').at(-1)!, action: 'create', blockId: id, placement,
      sourceOperationId: null, generation: 1, revision: 2,
      bodyDigest: Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(created.body)))).toString('hex') };
    receipt = { content: { ...content, revision: 2 }, operation, stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString('base64') };
    return { ...receipt as object, operation: { ...operation, bodyDigest: '0'.repeat(64) } };
  };
  const controller = new DraftTextController('content', 1, doc, { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider,
    () => {}, async () => {}, () => true, request as typeof api);
  try {
    const completion = controller.create(placement);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(controller.view.unknown).toBe(true);
    expect(controller.view.error).toBe('We couldn’t verify the saved Text block. Check save status to try again.');
    await controller.check(); await completion;
    expect(controller.view.unknown).toBe(false);
    expect(documentTextRecords(doc)).toHaveLength(1);
    expect(writes).toBe(1);
  } finally { controller.destroy(); doc.destroy(); server.destroy(); }
});
