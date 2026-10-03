import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  decodeDraft,
  createId,
  createDocumentSection,
  removeDocumentSection,
  restoreDocumentSection,
  documentSectionRecords,
  createDocumentText,
  removeDocumentText,
  restoreDocumentText,
  getDocumentBody,
  documentSectionPlacement,
  moveDocumentSection,
  type DocumentDraft,
} from "@ossie/shared";
import {
  DraftSessionHistory,
  type TextHistory,
  type SectionMoveHistory,
  type SectionLifecycleHistory,
} from "./draft-session-history";

test("own Section creation enters chronology and refuses a failed guarded inverse without dropping history", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  try {
    history.confirmSectionLifecycle({
      operationId: "create",
      action: "create",
      sectionId: "section",
      placement: { previousSectionId: "original", nextSectionId: null },
      titleDigest: "original-title",
      generation: 1,
      revision: 2,
    });
    await expect(
      history.run(
        "undo",
        async () => {
          throw new Error("Unexpected block move");
        },
        undefined,
        undefined,
        async (_entry, _direction, latest) => {
          expect(latest).toBe("create");
          throw new Error("Peer added a block to this Section");
        },
      ),
    ).rejects.toThrow("Peer added");
    expect(history.undo.length).toBe(1);
    expect(history.redo.length).toBe(0);
    expect(history.unavailable).toContain("remains in history");
    history.skip("undo");
    expect(history.undo.length).toBe(0);
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("Section insertion, native labels/body, Text lifecycle and Section moves Undo/Redo retain identities and distinct receipt guards", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const origin = {},
    actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  const initial = read(doc).sections[0]!.id,
    sectionId = createId();
  const placement = { previousSectionId: initial, nextSectionId: null };
  createDocumentSection(doc, sectionId, "Review", placement, origin);
  const root = doc.getMap("draft"),
    sections = root.get("sections") as Y.Map<Y.Map<unknown>>;
  const sectionMap = sections.get(sectionId)!,
    sectionTitle = sectionMap.get("title"),
    sectionOrder = sectionMap.get("blockOrder");
  let sectionMoveGuard = "",
    sectionStructureGuard = "section-create",
    textGuard = "text-create";
  const textId = createId(),
    textPlacement = { sectionId, previousBlockId: null, nextBlockId: null };
  try {
    history.confirmSectionLifecycle({
      operationId: "section-create",
      action: "create",
      sectionId,
      placement,
      titleDigest: "Review",
      generation: 1,
      revision: 2,
    });
    actor.edit(
      { type: "section", id: sectionId, field: "title" },
      "Review changes",
    );
    actor.stopCapturing();
    createDocumentText(doc, textId, textPlacement, origin);
    history.confirmText({
      operationId: "text-create",
      action: "create",
      blockId: textId,
      placement: textPlacement,
      bodyDigest: "empty",
      generation: 1,
      revision: 3,
    });
    const fragment = getDocumentBody(doc, textId),
      paragraph = fragment.get(0) as Y.XmlElement;
    doc.transact(() => {
      const text = new Y.XmlText();
      paragraph.insert(0, [text]);
      text.insert(0, "Own prose");
    }, actor.origin);
    actor.stopCapturing();
    const moveBefore = documentSectionPlacement(read(doc), sectionId),
      moveAfter = { previousSectionId: null, nextSectionId: initial };
    moveDocumentSection(
      doc,
      { sectionId, source: moveBefore, destination: moveAfter },
      origin,
    );
    sectionMoveGuard = sectionStructureGuard = "section-move";
    history.confirmSectionMove({
      operationId: sectionMoveGuard,
      sectionId,
      before: moveBefore,
      after: moveAfter,
      generation: 1,
      revision: 4,
    });
    const noBlockMove = async () => {
      throw new Error("Unexpected block move");
    };
    const text = async (
      entry: TextHistory,
      direction: "undo" | "redo",
      latest: string,
    ) => {
      expect(latest).toBe(textGuard);
      if (direction === "undo")
        removeDocumentText(doc, textId, entry.placement, origin);
      else restoreDocumentText(doc, textId, entry.placement, origin);
      textGuard = direction === "undo" ? "text-remove" : "text-restore";
      return { ...entry, operationId: textGuard };
    };
    const move = async (
      entry: SectionMoveHistory,
      direction: "undo" | "redo",
      latest: string,
    ) => {
      expect(latest).toBe(sectionMoveGuard);
      moveDocumentSection(
        doc,
        {
          sectionId,
          source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after,
        },
        origin,
      );
      sectionMoveGuard = sectionStructureGuard =
        direction === "undo" ? "section-move-inverse" : "section-move-redo";
      return { ...entry, operationId: sectionMoveGuard };
    };
    const lifecycle = async (
      entry: SectionLifecycleHistory,
      direction: "undo" | "redo",
      latest: string,
    ) => {
      expect(latest).toBe(sectionStructureGuard);
      if (!("titleDigest" in entry)) throw new Error("Expected legacy Section history");
      expect(entry.titleDigest).toBe("Review");
      if (direction === "undo")
        removeDocumentSection(doc, sectionId, entry.placement, origin);
      else restoreDocumentSection(doc, sectionId, entry.placement, origin);
      sectionStructureGuard =
        direction === "undo" ? "section-remove" : "section-restore";
      return {
        ...entry,
        operationId: sectionStructureGuard,
        action:
          direction === "undo" ? ("remove" as const) : ("restore" as const),
      };
    };
    for (let n = 0; n < 5; n++)
      await history.run("undo", noBlockMove, text, move, lifecycle);
    expect(read(doc).sections.map((section) => section.id)).toEqual([initial]);
    expect(
      documentSectionRecords(doc).find((section) => section.id === sectionId),
    ).toEqual({ id: sectionId, managed: true, deleted: true, title: "Review", section: { id: sectionId, title: "Review", blocks: [] } });
    expect(sectionMap.get("title")).toBe(sectionTitle);
    expect(sectionMap.get("blockOrder")).toBe(sectionOrder);
    for (let n = 0; n < 5; n++)
      await history.run("redo", noBlockMove, text, move, lifecycle);
    expect(read(doc).sections.map((section) => section.id)).toEqual([
      sectionId,
      initial,
    ]);
    expect(read(doc).sections[0]!.title).toBe("Review changes");
    expect(getDocumentBody(doc, textId)).toBe(fragment);
    expect((fragment.get(0) as Y.XmlElement).toString()).toContain("Own prose");
    expect(sections.get(sectionId)).toBe(sectionMap);
    expect(sectionMap.get("title")).toBe(sectionTitle);
    expect(history.unavailable).toBe("");
    expect(history.undo.length).toBe(5);
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("native Undo corrects an invalid active Section title but cannot edit the retained hidden title", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  const initial = read(doc).sections[0]!.id,
    id = createId(),
    placement = { previousSectionId: initial, nextSectionId: null };
  createDocumentSection(doc, id, "Review", placement, {});
  const section = (
    doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>
  ).get(id)!;
  const title = section.get("title") as Y.Text;
  const noMove = async () => {
    throw new Error("Unexpected move");
  };
  try {
    doc.transact(() => {
      title.delete(0, title.length);
      title.insert(0, "x".repeat(256));
    }, actor.origin);
    actor.stopCapturing();
    expect(() => read(doc)).toThrow();
    await history.run("undo", noMove);
    expect(read(doc).sections[1]!.title).toBe("Review");
    expect(history.unavailable).toBe("");
    actor.edit({ type: "section", id, field: "title" }, "Reviewed title");
    actor.stopCapturing();
    removeDocumentSection(doc, id, placement, {});
    const bytes = Y.encodeStateAsUpdate(doc);
    await history.run("undo", noMove);
    expect(history.unavailable).toContain("cannot be applied");
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    expect(
      documentSectionRecords(doc).find((section) => section.id === id)?.title,
    ).toBe("Reviewed title");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

function read(doc: Y.Doc): DocumentDraft {
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  return draft;
}
