import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, duplicateDocumentBlock,
  createDocumentText, createDocumentCallout, createDocumentHeader, createDocumentDivider,
  createDocumentGif, removeDocumentStep, restoreDocumentStep, removeDocumentText,
  restoreDocumentText, removeDocumentCallout, restoreDocumentCallout,
  removeDocumentHeader, restoreDocumentHeader, removeDocumentDivider, restoreDocumentDivider,
  removeDocumentGif, restoreDocumentGif, editDraftLabel, moveDocumentBlock,
  type DocumentDraft, type DocumentBlock, type DocumentBlockPlacement,
} from "@ossie/shared";
import { DraftSessionHistory, type HistoryDirection } from "./draft-session-history";

function fixture() {
  const doc = new Y.Doc({ gc: false });
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId: createId(), width: 800, height: 600, instruction: "Source Step",
    altText: "Original screenshot", sourceUrl: "https://example.test/source", click: { x: .2, y: .3 },
  }]).state);
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
  const sectionId = draft().sections[0]!.id;
  const gap = (): DocumentBlockPlacement => ({
    sectionId, previousBlockId: draft().sections[0]!.blocks.at(-1)!.id, nextBlockId: null,
  });
  for (const kind of ["text", "tip", "alert", "header", "divider", "gif"] as const) {
    const id = createId();
    if (kind === "text") createDocumentText(doc, id, gap(), {});
    else if (kind === "tip" || kind === "alert") createDocumentCallout(doc, id, kind, gap(), {});
    else if (kind === "header") createDocumentHeader(doc, id, "Saved Header", gap(), {});
    else if (kind === "divider") createDocumentDivider(doc, id, gap(), {});
    else createDocumentGif(doc, id, { assetId: createId(), altText: " Padded motion ", decorative: true }, gap(), {});
  }
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  return { doc, draft, blocks, actor, history, gap,
    close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
function digest(value: unknown) { return new Bun.CryptoHasher("sha256").update(JSON.stringify(value)).digest("hex"); }
function duplicate(f: ReturnType<typeof fixture>, source: DocumentBlock, revision = 2) {
  const id = createId(), placement = f.gap();
  const annotationIds = source.type === "step" ? source.annotations.map(() => createId()) : [];
  const copy = duplicateDocumentBlock(f.doc, id, source.id, annotationIds, placement, {}).block;
  const operation = {
    operationId: crypto.randomUUID(), action: "duplicate" as const, sourceOperationId: null,
    duplicateSource: { blockId: source.id, blockDigest: digest(source), annotationIds },
    placement, generation: 1, revision,
  };
  if (source.type === "step") f.history.confirmStep({ ...operation, stepId: id, stepDigest: digest(copy) });
  else if (source.type === "text") f.history.confirmText({ ...operation, blockId: id, bodyDigest: digest(copy) });
  else if (source.type === "tip" || source.type === "alert") f.history.confirmCallout({ ...operation, blockId: id, calloutType: source.type, blockDigest: digest(copy) });
  else if (source.type === "header") f.history.confirmHeader({ ...operation, headerId: id, headerDigest: digest(copy) });
  else if (source.type === "divider") f.history.confirmDivider({ ...operation, dividerId: id, dividerDigest: digest(copy) });
  else f.history.confirmGif({ ...operation, gifId: id, gifDigest: digest(copy) });
  const frozenOperation = structuredClone(operation);
  // The controller receipt is owned by history; caller mutation must not rewrite it.
  operation.duplicateSource.blockDigest = "0".repeat(64);
  operation.duplicateSource.annotationIds.splice(0);
  return { id, copy, operation: frozenOperation, placement };
}
function visibility(f: ReturnType<typeof fixture>, block: DocumentBlock, placement: DocumentBlockPlacement, direction: HistoryDirection) {
  const remove = direction === "undo";
  if (block.type === "step") (remove ? removeDocumentStep : restoreDocumentStep)(f.doc, block.id, placement, {});
  else if (block.type === "text") (remove ? removeDocumentText : restoreDocumentText)(f.doc, block.id, placement, {});
  else if (block.type === "tip" || block.type === "alert") (remove ? removeDocumentCallout : restoreDocumentCallout)(f.doc, block.id, placement, {});
  else if (block.type === "header") (remove ? removeDocumentHeader : restoreDocumentHeader)(f.doc, block.id, placement, {});
  else if (block.type === "divider") (remove ? removeDocumentDivider : restoreDocumentDivider)(f.doc, block.id, placement, {});
  else (remove ? removeDocumentGif : restoreDocumentGif)(f.doc, block.id, placement, {});
}

test("all seven duplicate kinds share one chronology and hide/restore their original copy identities", async () => {
  const f = fixture();
  try {
    const originals = f.draft().sections[0]!.blocks;
    const copies = originals.map((source, index) => duplicate(f, source, index + 2));
    const containers = copies.map(({ id }) => f.blocks.get(id));
    const expectedOrder = [...copies].reverse().map(copy => copy.id);
    const seen: string[] = [];
    const inverse = <T extends { operationId: string; sourceOperationId?: string | null; action: string; placement: DocumentBlockPlacement; revision: number }>(entry: T, direction: HistoryDirection, id: string) => {
      const saved = copies.find(copy => copy.id === id)!;
      expect(entry.action).toBe("duplicate");
      expect(entry.sourceOperationId).toBe(saved.operation.operationId);
      expect(entry).toHaveProperty("duplicateSource", saved.operation.duplicateSource);
      expect(f.blocks.get(id)).toBe(containers[copies.indexOf(saved)]);
      seen.push(id);
      visibility(f, saved.copy, entry.placement, direction);
      return { ...entry, action: direction === "undo" ? "remove" as const : "restore" as const, operationId: crypto.randomUUID(), revision: entry.revision + 1 };
    };
    const run = (direction: HistoryDirection) => f.history.run(direction,
      async () => { throw Error("Unexpected move"); },
      async (entry, direction) => inverse(entry, direction, entry.blockId),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, direction) => inverse(entry, direction, entry.stepId),
      async (entry, direction) => inverse(entry, direction, entry.blockId),
      async (entry, direction) => inverse(entry, direction, entry.headerId),
      async (entry, direction) => inverse(entry, direction, entry.dividerId),
      async (entry, direction) => inverse(entry, direction, entry.gifId));
    for (let i = 0; i < copies.length; i++) await run("undo");
    expect(seen).toEqual(expectedOrder);
    expect(f.draft().sections[0]!.blocks).toEqual(originals);
    for (let i = 0; i < copies.length; i++) await run("redo");
    expect(seen.slice(copies.length)).toEqual(copies.map(copy => copy.id));
    expect(f.draft().sections[0]!.blocks).toEqual([...originals, ...copies.map(copy => copy.copy)]);
    expect(f.blocks.size).toBe(14);
  } finally { f.close(); }
});

function stepRun(f: ReturnType<typeof fixture>, saved: ReturnType<typeof duplicate>, conflict = false) {
  return (direction: HistoryDirection) => f.history.run(direction,
    async entry => {
      moveDocumentBlock(f.doc, { blockId: entry.blockId, source: direction === "undo" ? entry.after : entry.before, destination: direction === "undo" ? entry.before : entry.after }, {});
      return { ...entry, operationId: crypto.randomUUID() };
    }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    async (entry, direction, latest) => {
      expect(entry.sourceOperationId).toBe(saved.operation.operationId);
      expect(entry.action).toBe("duplicate");
      const last = f.history.redo.at(-1);
      expect(latest).toBe(last?.type === "move" ? last.move.operationId : entry.operationId);
      if (conflict) throw Error("A peer changed this copy");
      visibility(f, saved.copy, entry.placement, direction);
      return { ...entry, action: direction === "undo" ? "remove" : "restore", operationId: crypto.randomUUID() };
    });
}

test("copy native title/body undo precedes hide and preserves independent nested containers and peer source edits", async () => {
  const f = fixture();
  try {
    const source = f.draft().sections[0]!.blocks[0]!;
    const saved = duplicate(f, source), copy = f.blocks.get(saved.id)!;
    const containers = [copy, copy.get("title"), copy.get("body"), copy.get("annotations")];
    editDraftLabel(f.doc, { type: "step", id: source.id, field: "title" }, "Peer source rename", {});
    f.actor.edit({ type: "step", id: saved.id, field: "title" }, "Own copied instruction");
    f.actor.stopCapturing();
    const body = copy.get("body") as Y.XmlFragment;
    const paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
    text.insert(0, "Own copy prose", { bold: {} }); paragraph.insert(0, [text]);
    f.doc.transact(() => { body.delete(0, body.length); body.insert(0, [paragraph]); }, f.actor.origin);
    f.actor.stopCapturing();
    const run = stepRun(f, saved);
    await run("undo"); await run("undo");
    expect(f.draft().sections[0]!.blocks.find(block => block.id === saved.id)).toEqual(saved.copy);
    await run("undo");
    expect(copy.get("deleted")).toBe(true);
    await run("redo"); await run("redo"); await run("redo");
    const current = f.draft().sections[0]!.blocks.find(block => block.id === saved.id)!;
    expect(current).toHaveProperty("title", "Own copied instruction");
    expect(current).toHaveProperty("body.content.0.content.0.text", "Own copy prose");
    expect([copy, copy.get("title"), copy.get("body"), copy.get("annotations")]).toEqual(containers);
    expect(copy.get("body")).not.toBe(f.blocks.get(source.id)!.get("body"));
    expect(f.draft().sections[0]!.blocks[0]).toHaveProperty("title", "Peer source rename");
  } finally { f.close(); }
});

test("own move inverse advances duplicate guard; peer conflict retains original receipt until Skip", async () => {
  const f = fixture();
  try {
    const saved = duplicate(f, f.draft().sections[0]!.blocks[0]!);
    const destination = { sectionId: saved.placement.sectionId, previousBlockId: null, nextBlockId: f.draft().sections[0]!.blocks[0]!.id };
    moveDocumentBlock(f.doc, { blockId: saved.id, source: saved.placement, destination }, {});
    f.history.confirmMove({ operationId: crypto.randomUUID(), blockId: saved.id, before: saved.placement, after: destination, generation: 1, revision: 3 });
    const run = stepRun(f, saved, true);
    await run("undo");
    editDraftLabel(f.doc, { type: "step", id: saved.id, field: "title" }, "Peer changed copy", {});
    const bytes = Y.encodeStateAsUpdate(f.doc);
    await expect(run("undo")).rejects.toThrow("peer changed");
    expect(f.history.undo).toHaveLength(1);
    expect(f.history.undo[0]).toHaveProperty("step.sourceOperationId", saved.operation.operationId);
    expect(f.history.undo[0]).toHaveProperty("step.duplicateSource", saved.operation.duplicateSource);
    expect(f.history.unavailable).toContain("remains in history");
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    f.history.skip("undo");
    expect(f.history.undo).toHaveLength(0);
    expect(f.draft().sections[0]!.blocks.find(block => block.id === saved.id)).toHaveProperty("title", "Peer changed copy");
  } finally { f.close(); }
});
