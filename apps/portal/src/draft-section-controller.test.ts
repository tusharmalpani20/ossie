import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  documentSectionPlacement,
  moveDocumentSection,
  getDocumentBody,
} from "@ossie/shared";
import { DraftSectionController } from "./draft-section-controller";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import {
  sectionFixture,
  readSections,
} from "./draft-section-fixture.test-helper";

test("lost Section move acknowledgment recovers its exact receipt once and preserves attached body identity", async () => {
  const { doc, ids, block } = sectionFixture(),
    server = new Y.Doc();
  Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
  const body = getDocumentBody(doc, block),
    draft = readSections(doc);
  const move = {
    sectionId: ids[0]!,
    source: documentSectionPlacement(draft, ids[0]!),
    destination: { previousSectionId: ids[2]!, nextSectionId: null },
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
  const calls: { path: string; body?: unknown }[] = [];
  let receipt: unknown;
  const request = async (path: string, proposal?: unknown) => {
    calls.push({ path, body: proposal });
    if (path === "/api/contents/content") return { content, draft };
    if (proposal) {
      moveDocumentSection(server, move, {});
      receipt = {
        content: { ...content, revision: 11 },
        draft: readSections(server),
        operation: {
          operationId: path.split("/").at(-1)!,
          sectionId: move.sectionId,
          before: move.source,
          after: move.destination,
          generation: 1,
          revision: 11,
        },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString(
          "base64",
        ),
      };
      throw new ApiError("Response lost", 0);
    }
    return receipt;
  };
  const controller = new DraftSectionController(
    "content",
    1,
    doc,
    provider,
    () => {},
    async () => {},
    () => true,
    request as typeof api,
  );
  const origins: unknown[] = [];
  doc.on("update", (_update, origin) => origins.push(origin));
  try {
    const pending = controller.move(move);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.view.unknown).toBe(true);
    expect(readSections(doc).sections.map((section) => section.id)).toEqual(
      ids,
    );
    await expect(controller.move(move)).rejects.toThrow("Resolve");
    await controller.check();
    expect((await pending).revision).toBe(11);
    expect(calls.filter((call) => call.body).length).toBe(1);
    expect(calls[1]!.path).toContain("/section-move-operations/");
    expect(calls[1]!.body).toEqual({
      generation: 1,
      move,
      expectedRevision: 10,
      expectedMoveOperationId: null,
    });
    expect(calls[2]!.path).toBe(`${calls[1]!.path}?generation=1`);
    expect(readSections(doc).sections.map((section) => section.id)).toEqual([
      ids[1]!,
      ids[2]!,
      ids[0]!,
    ]);
    expect(getDocumentBody(doc, block)).toBe(body);
    expect(
      readSections(doc).sections[2]!.blocks.map((block) => block.id),
    ).toEqual([block]);
    expect(origins).toEqual([provider]);
    expect(controller.view.unknown).toBe(false);
  } finally {
    controller.destroy();
    doc.destroy();
    server.destroy();
  }
});
