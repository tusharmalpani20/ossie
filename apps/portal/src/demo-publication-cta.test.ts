import { expect, test } from "bun:test";
import { createId } from "@ossie/shared";
import { validateDemoPublicationDraft } from "./demo-publication-response";
function fixture() { return { schemaVersion: 1, kind: "demo", title: "CTA copy", summary: "", cover: null,
  chapters: [{ id: createId(), title: "Chapter", screens: [{ id: createId(), title: "Screen", assetId: createId(), altText: "Screenshot", width: 800, height: 600, fit: "contain",
    overlays: [{ id: createId(), type: "cta", title: "Finish", accessibleText: "Complete Demo", rect: { x: .2, y: .4, width: .5, height: .15 }, trigger: "click", enabled: true, destination: { type: "finish" }, style: "primary" }] }] }] }; }
test("saved Demo response accepts strict CTA payloads without Guide-only fields", () => {
  const draft = fixture(); expect(() => validateDemoPublicationDraft(draft)).not.toThrow();
  draft.chapters[0]!.screens[0]!.overlays[0]!.style = "neutral";
  expect(() => validateDemoPublicationDraft(draft)).not.toThrow();
});
test("saved Demo response rejects forged CTA geometry, styles and extra fields", () => {
  for (const patch of [{ rect: { x: .9, y: .4, width: .5, height: .15 } }, { rect: { x: .2, y: .4, width: 0, height: .15 } }, { rect: { x: .2, y: .4, width: .5, height: NaN } }, { style: "custom-css" }, { style: new String("primary") }, { body: "Guide-only" }, { enabled: false }, { destination: { type: "url", url: "javascript:alert(1)" } }]) {
    const draft = fixture(); Object.assign(draft.chapters[0]!.screens[0]!.overlays[0]!, patch);
    expect(() => validateDemoPublicationDraft(draft)).toThrow();
  }
});
