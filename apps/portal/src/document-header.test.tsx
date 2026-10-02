import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DocumentDraft } from "@ossie/shared";
import { DocumentHeader } from "./DocumentHeader";
import { groups } from "./draft-editor-fields";

test("Header renders the authored escaped title at fixed heading two without a body editor", () => {
  const html = renderToStaticMarkup(<DocumentHeader title="References <script>" />);
  expect(html).toBe('<h2 class="document-header-preview">References &lt;script&gt;</h2>');
});

test("Header outline exposes its native title without consuming Step numbers or changing reviewed gaps", () => {
  const body = { type: "doc" as const, content: [{ type: "paragraph" as const, content: [] }] };
  const step = (id: string) => ({ id, type: "step" as const, title: "Instruction", body, sourceUrl: null, assetId: null, altText: "", annotations: [] });
  const draft: DocumentDraft = {
    schemaVersion: 1, kind: "document", locale: "en", cover: null, icon: null, tags: [], title: "Guide", summary: "",
    sections: [{ id: "section", title: "Workflow", blocks: [step("first"), { id: "header", type: "header", title: "References" }, step("last")] }]
  };
  const outline = groups(draft), header = outline.find(item => item.id === "header")!;
  expect(header).toMatchObject({
    title: "Header: References", headerTitle: "References",
    fields: [{ path: { type: "header", id: "header", field: "title" }, label: "Header title", value: "References", maximum: 1000 }],
    anchor: { sectionId: "section", previousBlockId: "header", nextBlockId: "last" }
  });
  expect(outline.find(item => item.id === "last")!.title).toBe("Step 2: Instruction");
});
