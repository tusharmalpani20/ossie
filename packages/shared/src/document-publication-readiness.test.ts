import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, createId, decodeDraft } from "./index";
import {
  createDocumentGif,
  removeDocumentGif,
  restoreDocumentGif,
} from "./document-gif-lifecycle";
import type { DocumentBlock, DocumentDraft, DraftBody } from "./draft-types";
import { documentPublicationReadiness } from "./document-publication-readiness";

const emptyBody: DraftBody = {
  type: "doc",
  content: [{ type: "paragraph", content: [] }],
};
function draft(blocks: DocumentBlock[] = []): DocumentDraft {
  return {
    schemaVersion: 1,
    kind: "document",
    title: "Setup guide",
    summary: "Metadata is not reader content",
    locale: "en",
    cover: null,
    icon: null,
    tags: [],
    sections: [{ id: "section", title: "Named Section", blocks }],
  };
}
function prose(text: string): DraftBody {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

describe("Document publication readiness", () => {
  test("hidden retained media neither qualifies nor appears in visible media counts", () => {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
      const sections = doc.getMap("draft").get("sections") as Y.Map<unknown>;
      const placement = {
        sectionId: [...sections.keys()][0]!,
        previousBlockId: null,
        nextBlockId: null,
      };
      const id = createId(),
        assetId = createId();
      createDocumentGif(
        doc,
        id,
        { assetId, altText: "Animated instruction" },
        placement,
        {},
      );
      removeDocumentGif(doc, id, placement, {});
      const before = Y.encodeStateAsUpdate(doc);
      const visible = decodeDraft(before) as DocumentDraft;
      const result = documentPublicationReadiness(visible);
      expect(result.ready).toBe(false);
      expect(result.assetIds).toEqual([]);
      expect(result.counts.blockCount).toBe(0);
      expect(result.counts.mediaCount).toBe(0);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
      restoreDocumentGif(doc, id, placement, {});
      const restored = documentPublicationReadiness(
        decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft,
      );
      expect(restored.ready).toBe(true);
      expect(restored.assetIds).toEqual([assetId]);
    } finally {
      doc.destroy();
    }
  });
  test("names the exact title and content locations for an empty Document", () => {
    const source = draft();
    source.title = " \t\n";
    expect(documentPublicationReadiness(source)).toEqual({
      ready: false,
      issues: [
        { code: "title-required", location: { field: "title" } },
        { code: "content-required", location: { field: "sections" } },
      ],
      counts: {
        sectionCount: 1,
        blockCount: 0,
        stepCount: 0,
        mediaCount: 0,
        substantiveBlockCount: 0,
      },
      assetIds: [],
    });
  });

  test("metadata, Dividers, whitespace and hard breaks are not substantive", () => {
    const source = draft([
      { id: "divider", type: "divider" },
      { id: "empty", type: "text", body: emptyBody },
      { id: "space", type: "tip", body: prose(" \t\n\u00a0") },
      {
        id: "breaks",
        type: "alert",
        body: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "hardBreak" }],
            },
          ],
        },
      },
    ]);
    const result = documentPublicationReadiness(source);
    expect(result.ready).toBe(false);
    expect(result.issues).toEqual([
      { code: "content-required", location: { field: "sections" } },
    ]);
    expect(result.counts).toEqual({
      sectionCount: 1,
      blockCount: 4,
      stepCount: 0,
      mediaCount: 0,
      substantiveBlockCount: 0,
    });
  });

  test("prose nested in supported lists qualifies without a Step or screenshot", () => {
    const body: DraftBody = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [] },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              type: "text",
                              text: "Follow this instruction",
                              marks: [{ type: "bold" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    for (const type of ["text", "tip", "alert"] as const) {
      const result = documentPublicationReadiness(
        draft([{ id: "prose", type, body }]),
      );
      expect(result.ready).toBe(true);
      expect(result.issues).toEqual([]);
      expect(result.counts.substantiveBlockCount).toBe(1);
      expect(result.counts.stepCount).toBe(0);
      expect(result.assetIds).toEqual([]);
    }
  });

  test("a named manual Step or Header alone qualifies", () => {
    const step: DocumentBlock = {
      id: "manual",
      type: "step",
      title: "Open Settings",
      body: emptyBody,
      sourceUrl: null,
      assetId: null,
      altText: "",
      annotations: [],
    };
    for (const block of [
      step,
      {
        id: "heading",
        type: "header",
        title: "Install the client",
      } satisfies DocumentBlock,
    ]) {
      const result = documentPublicationReadiness(draft([block]));
      expect(result.ready).toBe(true);
      expect(result.counts.substantiveBlockCount).toBe(1);
      expect(result.counts.stepCount).toBe(block.type === "step" ? 1 : 0);
      expect(result.assetIds).toEqual([]);
    }
  });

  test("a GIF qualifies and visible media IDs are sorted and distinct across Sections", () => {
    const source = draft([
      { id: "gif", type: "gif", assetId: "z-asset", altText: "Animation" },
    ]);
    expect(documentPublicationReadiness(source).ready).toBe(true);
    source.sections.push({
      id: "second",
      title: "More",
      blocks: [
        {
          id: "step",
          type: "step",
          title: "Continue",
          body: emptyBody,
          sourceUrl: null,
          assetId: "a-asset",
          altText: "Settings",
          annotations: [],
        },
        {
          id: "gif-again",
          type: "gif",
          assetId: "z-asset",
          altText: "Animation again",
        },
      ],
    });
    const result = documentPublicationReadiness(source);
    expect(result.assetIds).toEqual(["a-asset", "z-asset"]);
    expect(result.counts).toEqual({
      sectionCount: 2,
      blockCount: 3,
      stepCount: 1,
      mediaCount: 2,
      substantiveBlockCount: 3,
    });
  });

  test("nonblank content still requires a title and neither source nor result aliases are rewritten", () => {
    const source = draft([
      { id: "text", type: "text", body: prose("  Keep literal prose  ") },
    ]);
    source.title = "\u00a0";
    const before = JSON.stringify(source);
    const result = documentPublicationReadiness(source);
    expect(result.ready).toBe(false);
    expect(result.issues).toEqual([
      { code: "title-required", location: { field: "title" } },
    ]);
    expect(result.counts.substantiveBlockCount).toBe(1);
    result.assetIds.push("unrelated");
    expect(JSON.stringify(source)).toBe(before);
  });
});
