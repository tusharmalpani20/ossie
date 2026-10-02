import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentGif } from "./DocumentGif";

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
