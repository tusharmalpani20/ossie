import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  decodeDraft,
  getDocumentBody,
  documentSectionPlacement,
  moveDocumentSection,
  type DocumentSectionPlacement,
} from "@ossie/shared";
import {
  DraftSessionHistory,
  type MoveHistory,
  type TextHistory,
  type SectionMoveHistory,
} from "./draft-session-history";

test("Section inverses share chronology with native/block/Text entries and retain their own receipt guard on conflict", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  const placement = {
    sectionId: "section",
    previousBlockId: null,
    nextBlockId: null,
  };
  try {
    actor.edit({ type: "draft", field: "title" }, "Local title");
    actor.stopCapturing();
    history.confirmMove({
      operationId: "block-move",
      blockId: "block",
      before: placement,
      after: placement,
      revision: 2,
      generation: 1,
    });
    history.confirmText({
      operationId: "text-create",
      action: "create",
      blockId: "text",
      placement,
      bodyDigest: "original",
      revision: 3,
      generation: 1,
    });
    history.confirmSectionMove({
      operationId: "section-move",
      sectionId: "section",
      before: { previousSectionId: null, nextSectionId: "other" },
      after: { previousSectionId: "other", nextSectionId: null },
      revision: 4,
      generation: 1,
    });
    actor.edit({ type: "draft", field: "summary" }, "Local summary");
    actor.stopCapturing();
    const seen: string[] = [];
    const move = async (entry: MoveHistory) => {
      seen.push(entry.operationId);
      return { ...entry, operationId: "block-inverse" };
    };
    const text = async (
      entry: TextHistory,
      direction: "undo" | "redo",
      latest: string,
    ) => {
      expect(latest).toBe(
        direction === "undo" ? "text-create" : "text-inverse",
      );
      seen.push(entry.operationId);
      return { ...entry, operationId: "text-inverse" };
    };
    const section = async (entry: SectionMoveHistory) => {
      seen.push(entry.operationId);
      return { ...entry, operationId: "section-inverse" };
    };
    await history.run("undo", move, text, section);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("");
    await expect(
      history.run("undo", move, text, async () => {
        throw new Error("Peer moved Section");
      }),
    ).rejects.toThrow("Peer moved");
    expect(history.undo.length).toBe(4);
    expect(history.redo.length).toBe(1);
    await history.run("undo", move, text, section);
    await history.run("undo", move, text, section);
    await history.run("undo", move, text, section);
    await history.run("undo", move, text, section);
    expect(seen).toEqual(["section-move", "text-create", "block-move"]);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    await history.run("redo", move, text, section);
    await history.run("redo", move, text, section);
    await history.run("redo", move, text, section);
    await history.run("redo", move, text, section);
    await history.run("redo", move, text, section);
    expect(seen.slice(3)).toEqual([
      "block-inverse",
      "text-inverse",
      "section-inverse",
    ]);
    expect(history.undo.length).toBe(5);
    expect(history.redo.length).toBe(0);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe(
      "Local summary",
    );
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("two own Section moves Undo and Redo across native prose use the latest own guard and preserve nested identity", async () => {
  const { doc, ids, block } = sectionFixture();
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  const body = getDocumentBody(doc, block),
    original = readSections(doc).sections.map((section) => section.id);
  let latest = "",
    sequence = 0;
  let lastAfter = documentSectionPlacement(readSections(doc), ids[0]!);
  const apply = (
    source: DocumentSectionPlacement,
    destination: DocumentSectionPlacement,
  ) => {
    const result = moveDocumentSection(
      doc,
      { sectionId: ids[0]!, source, destination },
      {},
    );
    latest = `own-${++sequence}`;
    lastAfter = result.after;
    return {
      operationId: latest,
      sectionId: ids[0]!,
      before: source,
      after: destination,
      generation: 1,
      revision: sequence,
    };
  };
  const run = async (
    entry: SectionMoveHistory,
    direction: "undo" | "redo",
    guard: string,
  ) => {
    expect(guard).toBe(latest);
    const source = direction === "undo" ? entry.after : entry.before;
    expect(source).toEqual(lastAfter);
    return apply(source, direction === "undo" ? entry.before : entry.after);
  };
  const unused = async () => {
    throw new Error("Unexpected block move");
  };
  try {
    history.confirmSectionMove(
      apply(lastAfter, { previousSectionId: ids[2]!, nextSectionId: null }),
    );
    actor.edit({ type: "draft", field: "summary" }, "Own prose");
    actor.stopCapturing();
    history.confirmSectionMove(
      apply(lastAfter, { previousSectionId: ids[1]!, nextSectionId: ids[2]! }),
    );
    await history.run("undo", unused, undefined, run);
    expect(readSections(doc).sections.map((section) => section.id)).toEqual([
      ids[1]!,
      ids[2]!,
      ids[0]!,
    ]);
    await history.run("undo", unused, undefined, run);
    expect(readSections(doc).summary).toBe("");
    await history.run("undo", unused, undefined, run);
    expect(readSections(doc).sections.map((section) => section.id)).toEqual(
      original,
    );
    await history.run("redo", unused, undefined, run);
    await history.run("redo", unused, undefined, run);
    await history.run("redo", unused, undefined, run);
    expect(readSections(doc).sections.map((section) => section.id)).toEqual([
      ids[1]!,
      ids[0]!,
      ids[2]!,
    ]);
    expect(readSections(doc).summary).toBe("Own prose");
    expect(getDocumentBody(doc, block)).toBe(body);
    expect(history.unavailable).toBe("");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

import {
  sectionFixture,
  readSections,
} from "./draft-section-fixture.test-helper";
