import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  decodeDraft,
  insertDocumentText,
  moveDocumentBlock,
  documentBlockPlacement,
} from "@ossie/shared";
import { DraftMoveController } from "./draft-move-controller";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  let draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const sectionId = draft.sections[0]!.id;
  const first = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
  const second = insertDocumentText(
    doc,
    { sectionId, beforeBlockId: null },
    {},
  );
  draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const move = {
    blockId: first,
    source: documentBlockPlacement(draft, first),
    destination: { sectionId, previousBlockId: second, nextBlockId: null },
  };
  const content = {
    id: "content",
    generation: 1,
    revision: 10,
  } as ContentReceipt["content"];
  const provider = {
    unsyncedChanges: 0,
    flushPendingUpdates() {},
  } as HocuspocusProvider;
  return { doc, draft, content, move, provider };
}
test("lost successful move response recovers exact receipt without another write or native echo", async () => {
  const f = fixture(),
    server = new Y.Doc();
  Y.applyUpdate(server, Y.encodeStateAsUpdate(f.doc));
  const calls: { path: string; body?: unknown }[] = [];
  let receipt: unknown;
  const request = async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (path === "/api/contents/content")
      return { content: f.content, draft: f.draft };
    if (body) {
      const operationId = path.split("/").at(-1)!;
      moveDocumentBlock(server, f.move, {});
      receipt = {
        content: { ...f.content, revision: 11 },
        draft: decodeDraft(Y.encodeStateAsUpdate(server)),
        operation: {
          operationId,
          blockId: f.move.blockId,
          before: f.move.source,
          after: f.move.destination,
          revision: 11,
          generation: 1,
        },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString(
          "base64",
        ),
      };
      throw new ApiError("Response lost", 0);
    }
    return receipt;
  };
  const controller = new DraftMoveController(
    "content",
    1,
    f.doc,
    f.provider,
    () => {},
    async () => {},
    () => true,
    request as typeof api,
  );
  const origins: unknown[] = [];
  f.doc.on("update", (_update, origin) => origins.push(origin));
  try {
    const result = controller.move(f.move);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.view.unknown).toBe(true);
    expect(controller.view.pending).toBe(false);
    await expect(controller.move(f.move)).rejects.toThrow("Resolve");
    await controller.check();
    const confirmed = await result;
    expect(confirmed.revision).toBe(11);
    expect(controller.view.unknown).toBe(false);
    expect(calls.filter((call) => call.body).length).toBe(1);
    expect(calls[2]!.path).toBe(`${calls[1]!.path}?generation=1`);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks.map((block) => block.id)).toEqual([
      f.move.destination.previousBlockId!,
      f.move.blockId,
    ]);
    expect(origins).toEqual([f.provider]);
  } finally {
    controller.destroy();
    f.doc.destroy();
    server.destroy();
  }
});
test("confirmed absence replays only the immutable UUID and reviewed anchors; stale rejection retains review state", async () => {
  const f = fixture();
  const writes: { path: string; body: unknown }[] = [];
  let posted = false;
  const request = async (path: string, body?: unknown) => {
    if (path === "/api/contents/content")
      return { content: f.content, draft: f.draft };
    if (body) {
      writes.push({ path, body });
      if (!posted) {
        posted = true;
        throw new ApiError("Response lost", 503);
      }
      throw new ApiError("Destination changed", 409);
    }
    return {
      content: f.content,
      draft: f.draft,
      operation: null,
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString("base64"),
    };
  };
  const controller = new DraftMoveController(
    "content",
    1,
    f.doc,
    f.provider,
    () => {},
    async () => {},
    () => true,
    request as typeof api,
  );
  try {
    const result = controller.move(f.move);
    const rejected = result.then(
      () => null,
      (reason) => reason,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    await controller.check();
    expect((await rejected).message).toBe("Destination changed");
    expect(writes.length).toBe(2);
    expect(writes[1]).toEqual(writes[0]);
    expect(controller.view.conflict).toBe(true);
    expect(controller.view.unknown).toBe(false);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.draft);
  } finally {
    controller.destroy();
    f.doc.destroy();
  }
});
test("forward operation waits for ACK and checks fresh authority; denial never submits a move", async () => {
  const f = fixture();
  let checked = 0,
    reads = 0;
  f.provider.unsyncedChanges = 1;
  const request = async () => {
    reads++;
    throw new ApiError("Unavailable", 403);
  };
  const controller = new DraftMoveController(
    "content",
    1,
    f.doc,
    f.provider,
    () => {},
    async () => {
      checked++;
    },
    () => true,
    request as typeof api,
  );
  try {
    const result = controller.move(f.move);
    const rejected = result.then(
      () => null,
      (reason) => reason,
    );
    expect(controller.view.pending).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(reads).toBe(0);
    f.provider.unsyncedChanges = 0;
    expect((await rejected).message).toBe("Unavailable");
    expect(reads).toBe(1);
    expect(checked).toBe(1);
    expect(controller.view.pending).toBe(false);
  } finally {
    controller.destroy();
    f.doc.destroy();
  }
});
