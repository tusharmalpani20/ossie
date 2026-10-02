import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  decodeDraft,
  createId,
  createDocumentSection,
  removeDocumentSection,
  restoreDocumentSection,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import {
  DraftSectionLifecycleController,
  type SectionProposal,
} from "./draft-section-lifecycle-controller";
import type { ContentReceipt } from "./content-types";

test("lost Section creation checks the exact UUID, recovers once and reuses its original title digest for identity-preserving inverses", async () => {
  const doc = new Y.Doc(),
    server = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const placement = {
      previousSectionId: draft.sections[0]!.id,
      nextSectionId: null,
    },
    id = createId();
  const content = {
    id: "content",
    generation: 1,
    revision: 10,
  } as ContentReceipt["content"];
  const provider = {
    unsyncedChanges: 0,
    flushPendingUpdates() {},
  } as HocuspocusProvider;
  const writes: { path: string; body: SectionProposal }[] = [],
    reads: string[] = [];
  let receipt: unknown,
    statusAttempts = 0;
  const request = async (path: string, body?: unknown) => {
    if (path === "/api/contents/content")
      return { content, draft: decodeDraft(Y.encodeStateAsUpdate(server)) };
    if (body) {
      const proposal = body as SectionProposal;
      writes.push({ path, body: proposal });
      if (proposal.action === "create")
        createDocumentSection(server, id, proposal.title!, placement, {});
      else if (proposal.action === "remove")
        removeDocumentSection(server, id, placement, {});
      else restoreDocumentSection(server, id, placement, {});
      receipt = {
        content,
        draft: decodeDraft(Y.encodeStateAsUpdate(server)),
        operation: {
          operationId: path.split("/").at(-1)!,
          action: proposal.action,
          sectionId: id,
          placement,
          titleDigest: "original-review-title",
          revision: 10 + writes.length,
          generation: 1,
        },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString(
          "base64",
        ),
      };
      if (proposal.action === "create") throw new ApiError("Response lost", 0);
      return receipt;
    }
    reads.push(path);
    if (++statusAttempts === 1)
      throw new ApiError("Temporarily unavailable", 503);
    return receipt;
  };
  const controller = new DraftSectionLifecycleController(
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
    const pending = controller.create("Review", placement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.view.unknown).toBe(true);
    expect(
      (decodeDraft(Y.encodeStateAsUpdate(doc)) as typeof draft).sections.length,
    ).toBe(1);
    await expect(controller.create("Replacement", placement)).rejects.toThrow(
      "Resolve",
    );
    await controller.check();
    expect(controller.view.unknown).toBe(true);
    expect(writes.length).toBe(1);
    await controller.check();
    const created = await pending;
    expect(created.sectionId).toBe(id);
    expect(writes.length).toBe(1);
    expect(reads).toEqual([
      `${writes[0]!.path}?generation=1`,
      `${writes[0]!.path}?generation=1`,
    ]);
    expect(writes[0]!.path).toContain("/section-operations/");
    expect(writes[0]!.body).toEqual({
      generation: 1,
      action: "create",
      sectionId: null,
      title: "Review",
      placement,
      expectedRevision: 10,
      expectedOperationId: null,
      expectedTitleDigest: null,
    });
    const section = (
      doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>
    ).get(id)!;
    const title = section.get("title"),
      order = section.get("blockOrder");
    const removed = await controller.inverse(
      created,
      "undo",
      "own-move-inverse",
    );
    expect(writes[1]!.body).toEqual({
      generation: 1,
      action: "remove",
      sectionId: id,
      title: null,
      placement,
      expectedRevision: null,
      expectedOperationId: "own-move-inverse",
      expectedTitleDigest: "original-review-title",
    });
    await controller.inverse(created, "redo", removed.operationId);
    expect(section.get("title")).toBe(title);
    expect(section.get("blockOrder")).toBe(order);
    expect(writes[2]!.body.expectedTitleDigest).toBe(created.titleDigest);
    expect(origins).toEqual([provider, provider, provider]);
    expect(controller.view.unknown).toBe(false);
  } finally {
    controller.destroy();
    doc.destroy();
    server.destroy();
  }
});
