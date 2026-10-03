import { expect, test } from "bun:test";
import { isDemoPreviewTransition } from "./demo-preview-route";
test("Preview transitions retain the same private content and surrounding route", () => {
  const editor = "/projects/p?view=demos&contentId=d";
  const preview = "/projects/p?contentId=d&view=demos&contentEdit=1&demoPreview=1";
  expect(isDemoPreviewTransition(editor, preview, "d")).toBe(true);
  expect(isDemoPreviewTransition(preview, editor, "d")).toBe(true);
  for (const destination of ["/projects/p?view=demos&contentId=other", "/projects/other?view=demos&contentId=d", "/projects/p?view=documents&contentId=d", "/projects/p?view=demos&contentId=d&history=1", "https://other.test/projects/p?view=demos&contentId=d"])
    expect(isDemoPreviewTransition(preview, destination, "d")).toBe(false);
  expect(isDemoPreviewTransition(editor, editor, "d")).toBe(false);
});
