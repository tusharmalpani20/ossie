import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, createId, createDocumentSection, createDocumentStep, decodeDraft, removeDocumentStep, removeDocumentSection } from "@ossie/shared";
import { changedManagedSteps } from "./collaboration-step-causality";
import { changedManagedSections } from "./collaboration-section-causality";
import { collaborationScratch } from "./collaboration-store";
import { assertRawDraftRecords } from "./collaboration-records";
import { supportedCollaborationChange } from "./collaboration-differences";
import { changedScreenshotSteps } from "./collaboration-screenshot-causality";

function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  const sectionId = createId(), stepId = createId();
  const sectionGap = { previousSectionId: draft.sections[0]!.id, nextSectionId: null };
  createDocumentSection(doc, sectionId, "Notes", sectionGap, {});
  const stepGap = { sectionId, previousBlockId: null, nextBlockId: null };
  createDocumentStep(doc, stepId, "Step", stepGap, {});
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
  return { doc, sectionId, stepId, sectionGap, stepGap, block };
}

test("peer equal-source and away/back writes advance full Step and containing Section causality", () => {
  for (const away of [false, true]) {
    const f = fixture(), peer = new Y.Doc();
    try {
      const before = { state: Y.encodeStateAsUpdate(f.doc) };
      Y.applyUpdate(peer, before.state);
      const block = (peer.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.stepId)!;
      peer.transact(() => { if (away) block.set("sourceUrl", "https://example.test/changed"); block.set("sourceUrl", null); });
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer));
      const after = { state: Y.encodeStateAsUpdate(f.doc) };
      expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state));
      expect(changedManagedSteps(before, after)).toEqual([f.stepId]);
      expect(changedManagedSections(before, after)).toEqual([f.sectionId]);
      expect(changedManagedSteps(after, after)).toEqual([]);
      expect(changedManagedSections(after, after)).toEqual([]);
    } finally { peer.destroy(); f.doc.destroy(); }
  }
});

test("raw equal-source writes cannot mutate retained hidden Steps or parent-owned children", () => {
  for (const parent of [false, true]) {
    const f = fixture();
    try {
      if (parent) removeDocumentSection(f.doc, f.sectionId, f.sectionGap, {});
      else removeDocumentStep(f.doc, f.stepId, f.stepGap, {});
      const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
      f.block.set("sourceUrl", null);
      const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
      expect(after.draft).toEqual(before.draft);
      expect(after.steps).toEqual(before.steps);
      expect(() => assertRawDraftRecords(before, after)).toThrow("unsupported structure");
    } finally { f.doc.destroy(); }
  }
});

test("visible source edits pass real native admission and retain independent screenshot history", () => {
  const f = fixture();
  try {
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    f.block.set("sourceUrl", "https://example.test/guide");
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(() => assertRawDraftRecords(before, after)).not.toThrow();
    expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
    expect(changedManagedSteps(before, after)).toEqual([f.stepId]);
    expect(changedManagedSections(before, after)).toEqual([f.sectionId]);
    expect(changedScreenshotSteps(before, after)).toEqual([]);
    expect(after.steps[0]!.step).toEqual({ ...before.steps[0]!.step, sourceUrl: "https://example.test/guide" });
  } finally { f.doc.destroy(); }
});
