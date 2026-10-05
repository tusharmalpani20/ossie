import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft, createDocumentStep, createId, decodeDraft,
  historyOperationInfo, type DocumentDraft,
} from "@ossie/shared";
import { collaborationChanges, supportedCollaborationChange } from "./collaboration-differences";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "Summary", [{
    assetId: createId(), width: 4, height: 4, instruction: "Captured Step", altText: "Source image",
    sourceUrl: "https://example.test/original", click: { x: .2, y: .3 },
  }]).state);
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
  const section = draft().sections[0]!, id = createId();
  createDocumentStep(doc, id, "Screenshot-less Step", { sectionId: section.id, previousBlockId: section.blocks[0]!.id, nextBlockId: null }, {});
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  return { doc, draft, blocks, capturedId: section.blocks[0]!.id, emptyId: id };
}

test("visible captured and screenshot-less Step sources set/change/clear through canonical admission", () => {
  const f = fixture();
  try {
    let before = f.draft();
    const maps = [...f.blocks.values()], containers = maps.map(block => [block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")]);
    for (const [id, url] of [[f.capturedId, "https://example.test/changed"], [f.emptyId, "http://localhost:8080/source"], [f.capturedId, null]] as const) {
      f.blocks.get(id)!.set("sourceUrl", url);
      const after = f.draft();
      expect(supportedCollaborationChange(before, after)).toBe(true);
      expect(collaborationChanges(before, after)).toMatchObject({ sourceLinks: 1, stepLabels: 0, bodies: 0 });
      expect(after.sections[0]!.blocks.find(block => block.id === id)).toHaveProperty("sourceUrl", url);
      expect(maps.map(block => [block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")])).toEqual(containers);
      before = after;
    }
  } finally { f.doc.destroy(); }
});

test("source permission does not admit asset/mark/Crop/role/identity/order or Section changes", () => {
  const f = fixture();
  try {
    const before = f.draft();
    const mutations: ((draft: DocumentDraft) => void)[] = [
      draft => { const block = draft.sections[0]!.blocks[0]!; if (block.type === "step") block.assetId = createId(); },
      draft => { const block = draft.sections[0]!.blocks[0]!; if (block.type === "step") block.annotations = [{ id: createId(), type: "box", x: .1, y: .1, width: .2, height: .2, label: "New mark" }]; },
      draft => { const block = draft.sections[0]!.blocks[0]!; if (block.type === "step") block.crop = { x: .1, y: .1, width: .8, height: .8 }; },
      draft => { const block = draft.sections[0]!.blocks[0]!; if (block.type === "step") block.decorative = true; },
      draft => { draft.sections[0]!.blocks[0]!.id = createId(); },
      draft => { draft.sections[0]!.blocks.reverse(); },
      draft => { draft.sections[0]!.id = createId(); },
      draft => { draft.sections.push({ id: createId(), title: "Added Section", blocks: [] }); },
    ];
    for (const mutate of mutations) {
      const after = structuredClone(before), block = after.sections[0]!.blocks[0]!;
      if (block.type !== "step") throw Error("Step required");
      block.sourceUrl = "https://example.test/reviewed";
      mutate(after);
      expect(supportedCollaborationChange(before, after)).toBe(false);
    }
    expect(f.draft()).toEqual(before);
  } finally { f.doc.destroy(); }
});

test("native source values retain existing HTTP URL grammar and explicit null removal", () => {
  const f = fixture();
  try {
    const block = f.blocks.get(f.capturedId)!;
    for (const value of ["", "javascript:alert(1)", "file:///private", "https://user:password@example.test/path", "https://example.test/path?secret=1", "https://example.test/path#private", "https://example.test/" + "x".repeat(2048), 42, new Y.Text("https://example.test/")]) {
      block.set("sourceUrl", value);
      expect(() => f.draft()).toThrow();
    }
    block.set("sourceUrl", null);
    expect(f.draft().sections[0]!.blocks[0]).toHaveProperty("sourceUrl", null);
  } finally { f.doc.destroy(); }
});

test("source-link accounting is additive, readable and contains no URL values", () => {
  const f = fixture();
  try {
    const before = f.draft(), noChange = collaborationChanges(before, before);
    expect(noChange).not.toHaveProperty("sourceLinks");
    expect(JSON.stringify(noChange)).toBe(JSON.stringify({
      title: false, summary: false, sectionLabels: 0, headerLabels: 0, stepLabels: 0,
      chapterLabels: 0, screenLabels: 0, guideLabels: 0, guidePositions: 0, bodies: 0, addedText: [], removedText: [],
    }));
    f.blocks.get(f.capturedId)!.set("sourceUrl", "https://example.test/private-label");
    const one = collaborationChanges(before, f.draft());
    expect(historyOperationInfo("content.draft.edited", { changes: one }).summary).toBe("Step source link edited.");
    f.blocks.get(f.emptyId)!.set("sourceUrl", "https://example.test/another-label");
    const both = collaborationChanges(before, f.draft());
    expect(both).toMatchObject({ sourceLinks: 2 });
    expect(historyOperationInfo("content.draft.edited", { changes: both }).summary).toBe("2 Step source links edited.");
    expect(JSON.stringify(both)).not.toContain("https:");
    expect(JSON.stringify(both)).not.toContain("private-label");
    const unrelated = structuredClone(before); unrelated.title = "New title";
    expect(collaborationChanges(before, unrelated)).not.toHaveProperty("sourceLinks");
    expect(historyOperationInfo("content.draft.edited", { changes: collaborationChanges(before, unrelated) }).summary).toBe("Title edited.");
  } finally { f.doc.destroy(); }
});
