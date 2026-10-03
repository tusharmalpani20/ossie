import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentGif } from "./DocumentGif";
import { DocumentHistoryPreview } from "./DocumentHistoryPreview";
import type { DocumentDraft } from "@ossie/shared";

const gif = { id: "gif-block", type: "gif" as const, assetId: "gif-asset", altText: "References open beside the article" };

test("a saved GIF starts with a still and never requests the animated original", () => {
  const html = renderToStaticMarkup(<DocumentGif projectId="project" gif={gif} resetKey="generation-1" />);
  expect(html).toContain("/media/gif-asset/thumbnail");
  expect(html).not.toContain("/original");
  expect(html).toContain('alt="References open beside the article"');
  expect(html).toContain("Play GIF");
  expect(html).toContain("Informative");
});

test("explicit Decorative GIF renders empty image alt while retaining saved role", () => {
  const html = renderToStaticMarkup(<DocumentGif projectId="project" gif={{ ...gif, decorative: true, altText: "" }} resetKey="generation-1" />);
  expect(html).toContain('alt=""');
  expect(html).toContain("Decorative");
  expect(html).not.toContain("/original");
});

test("historical GIF preview needs no body and excludes GIFs from the Step count", () => {
  const step = (id: string, title: string) => ({ id, title, type: "step" as const,
    body: { type: "doc" as const, content: [{ type: "paragraph" as const, content: [] }] },
    sourceUrl: null, assetId: null, altText: "", annotations: [] });
  const draft: DocumentDraft = { schemaVersion: 1, kind: "document", title: "Research guide", summary: "",
    locale: "en", cover: null, icon: null, tags: [], sections: [{ id: "workflow", title: "Workflow",
      blocks: [gif, step("first", "Open article"), step("last", "Check sources")] }] };
  const html = renderToStaticMarkup(<DocumentHistoryPreview draft={draft} projectId="project"
    onImageFailure={() => {}} onLibrary={() => {}} />);
  expect(html).toContain("GIF block in Workflow");
  expect(html).toContain("1 Sections · 2 Steps");
  expect(html).toContain("Play GIF");
  expect(html).not.toContain("/original");
});

test("a destructive GIF review is static and retains description without playback controls", () => {
  const html = renderToStaticMarkup(<DocumentGif projectId="project" gif={gif} resetKey="deletion-review" previewOnly />);
  expect(html).toContain("/media/gif-asset/thumbnail");
  expect(html).toContain('alt="References open beside the article"');
  expect(html).toContain("Informative");
  expect(html).not.toContain("/original");
  expect(html).not.toContain("Play GIF");
});
