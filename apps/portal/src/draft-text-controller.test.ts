import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  decodeDraft,
  createId,
  createDocumentText,
  removeDocumentText,
  restoreDocumentText,
  getDocumentBody,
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
      bodyDigest: Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [] }] })))).toString("hex"),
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
