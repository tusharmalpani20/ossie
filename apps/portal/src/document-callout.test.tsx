import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentCallout } from "./DocumentCallout";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { groups } from "./draft-editor-fields";
import type { DocumentDraft, DraftBody } from "@ossie/shared";

test("saved Tip and Alert preserve rich content without asserting a live application error", () => {
  const body: DraftBody = {
    type: "doc", content: [{
      type: "paragraph", content: [
        { type: "text", text: "Read the original source", marks: [{ type: "bold" }] },
      ]
    }]
  };
  for (const type of ["tip", "alert"] as const) {
    const html = renderToStaticMarkup(<DocumentCallout type={type}><DocumentBodyRenderer body={body} /></DocumentCallout>);
    expect(html).toContain(type === "tip" ? ">Tip</p>" : ">Alert</p>");
    expect(html).toContain("<strong>Read the original source</strong>");
    expect(html).not.toContain('role="alert"');
  }
});

test("callout outline labels do not consume Step numbers and retain exact insertion gaps", () => {
  const body: DraftBody = { type: "doc", content: [{ type: "paragraph", content: [] }] };
  const step = (id: string) => ({ id, type: "step" as const, title: "Instruction", body, sourceUrl: null, assetId: null, altText: "", annotations: [] });
  const draft: DocumentDraft = {
    schemaVersion: 1, kind: "document", locale: "en", cover: null, icon: null, tags: [], title: "Guide", summary: "", sections: [{
      id: "section", title: "Workflow", blocks: [step("first"), { id: "tip", type: "tip", body }, { id: "alert", type: "alert", body }, step("last")],
    }]
  };
  const outline = groups(draft);
  expect(outline.find(item => item.id === "last")!.title).toBe("Step 2: Instruction");
  expect(outline.find(item => item.id === "tip")).toMatchObject({
    title: "Tip block", fields: [], calloutType: "tip",
    anchor: { sectionId: "section", previousBlockId: "tip", nextBlockId: "alert" }
  });
  expect(outline.find(item => item.id === "alert")!.title).toBe("Alert block");
});
