import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCaptureDraft, createId, type DemoDraft, type DemoOverlay } from "@ossie/shared";
import { DemoPlayback } from "./DemoPlayback";

function draft(count = 1): DemoDraft {
  return buildCaptureDraft("demo", "A public tour", "", Array.from({ length: count }, (_, index) => ({
    assetId: createId(), width: 800, height: 600, instruction: `Screen ${index + 1}`,
    altText: "Synthetic screenshot", sourceUrl: null, click: { x: .5, y: .5 },
  }))).canonical as DemoDraft;
}
function render(source: DemoDraft, publicLink = true) {
  return renderToStaticMarkup(<DemoPlayback draft={source} snapshotKey="test" verified
    context={publicLink ? "public-link" : "publication"} projectId="project"
    onClose={() => {}} onFailure={async () => true} />);
}
function cta(title: string): DemoOverlay {
  return { id: createId(), type: "cta", title, accessibleText: title, rect: { x: 0, y: 0, width: 1, height: 1 },
    trigger: "click", enabled: true, destination: { type: "finish" }, style: "primary" };
}

test("public Guide Finish has one concise instruction without duplicate completion rules", () => {
  const html = render(draft());
  expect(html.match(/Choose Finish Demo to complete this Demo\./g)).toHaveLength(1);
  expect(html).not.toContain("The last Screen needs an explicit Finish action");
  expect(html).not.toContain("Only an explicit Finish action completes the journey");
});
test("public Finish guidance names authored CTA labels, including multiple Finish choices", () => {
  const source = draft(), screen = source.chapters[0]!.screens[0]!;
  screen.overlays = [cta("Finish tour")];
  expect(render(source)).toContain("Choose Finish tour to complete this Demo.");
  screen.overlays.push(cta("Return to work"));
  expect(render(source)).toContain("Choose Finish tour or Return to work to complete this Demo.");
  expect(render(source)).not.toContain("Choose Finish Demo");
});
test("branch and Chapter destinations keep browsing guidance without inventing a local Finish control", () => {
  const source = draft(2), first = source.chapters[0]!.screens[0]!;
  expect(render(source)).toContain("Use a Finish action to complete this Demo.");
  expect(render(source)).not.toContain("Choose Finish Demo");
  const action = first.overlays[0]!;
  if (action.type !== "guide") throw new Error("Expected captured Guide");
  action.destination = { type: "chapter", chapterId: source.chapters[0]!.id };
  expect(render(source)).not.toContain("Choose Finish Demo");
});
test("saved copies avoid editor hints and public no-Finish has one truthful generic instruction", () => {
  expect(render(draft(), false)).not.toContain("The last Screen needs an explicit Finish action");
  const source = draft(); source.chapters[0]!.screens[0]!.overlays = [];
  const html = render(source);
  expect(html).toContain("This saved Screen has no navigation actions.");
  expect(html).toContain("Use a Finish action to complete this Demo.");
  expect(html).not.toContain("The last Screen needs an explicit Finish action");
  expect(html).not.toContain("Only an explicit Finish action completes the journey");
  expect(html).not.toContain("Choose Finish Demo");
});

test("the editor only suggests repairing a missing path to Finish in private drafts", () => {
  const source = draft(2), screens = source.chapters[0]!.screens;
  const first = screens[0]!, last = screens[1]!;
  const renderLast = (saved = false) => renderToStaticMarkup(<DemoPlayback draft={source} snapshotKey="test"
    verified focusedPreview initialNodeId={last.id} context={saved ? "publication" : undefined}
    projectId="project" onClose={() => {}} onFailure={async () => true} />);
  last.overlays = [];
  expect(renderLast()).toContain("Viewers can’t reach Finish");
  expect(renderLast(true)).not.toContain("Viewers can’t reach Finish");
  first.overlays = [cta("Complete")];
  last.overlays = [{ ...cta("Go back"), destination: { type: "screen", screenId: first.id } } as DemoOverlay];
  expect(renderLast()).not.toContain("Viewers can’t reach Finish");
});
