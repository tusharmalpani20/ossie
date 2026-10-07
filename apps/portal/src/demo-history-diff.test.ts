import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import type { DemoDraft, DemoGuide } from "@ossie/shared";
import { demoHistoryChanges } from "./demo-history-diff";

function guide(id: string, destination: DemoGuide["destination"] = { type: "next" }): DemoGuide {
  return { id, type: "guide", title: "Continue", body: "Saved instruction\nSecond line", accessibleText: "Open the next view", point: { x: .25, y: .75 }, trigger: "click", enabled: true, destination };
}
function fixture(): DemoDraft {
  return { schemaVersion: 1, kind: "demo", title: "Demo", summary: "Recorded summary", cover: null, chapters: [
    { id: "a", title: "Start", screens: [
      { id: "one", title: "First", assetId: "asset-one", altText: "First capture", width: 800, height: 600, fit: "contain", overlays: [guide("g1")] },
      { id: "two", title: "Second", assetId: "asset-two", altText: "Second capture", width: 1200, height: 900, fit: "contain", overlays: [guide("g2", { type: "finish" })] },
    ] },
    { id: "b", title: "Later", screens: [
      { id: "three", title: "Third", assetId: "asset-three", altText: "Third capture", width: 640, height: 480, fit: "contain", overlays: [guide("g3", { type: "chapter", chapterId: "a" })] },
    ] },
  ] };
}

test("creation and full Chapter removal expose child values as separate readable fields", () => {
  const before = fixture(), creation = demoHistoryChanges(null, before);
  expect(creation.find(c => c.label === "Demo title")).toMatchObject({ before: null, after: "Demo" });
  expect(creation.some(c => c.after === "Saved instruction\nSecond line")).toBe(true);
  expect(creation.some(c => c.after === "Recorded Media Asset: asset-one")).toBe(true);
  expect(creation.some(c => c.after === "800 × 600 pixels")).toBe(true);
  expect(creation.some(c => c.after === "Click")).toBe(true);
  expect(creation.some(c => c.after === "Enabled")).toBe(true);
  const after = structuredClone(before); after.chapters.shift();
  const changes = demoHistoryChanges(before, after);
  expect(changes.some(c => c.before === "First capture" && c.after === null)).toBe(true);
  expect(changes.some(c => c.before === "Saved instruction\nSecond line" && c.after === null)).toBe(true);
  expect(changes.some(c => c.before === "Open the next view" && c.after === null)).toBe(true);
  expect(changes.some(c => c.before === "Left 25%; top 75%" && c.after === null)).toBe(true);
  expect(changes.some(c => c.before === "Finish" && c.after === null)).toBe(true);
  expect(changes.some(c => c.label.endsWith("resolved destination") && c.after?.includes("unavailable"))).toBe(true);
});

test("reordering Screens changes derived Next and Chapter resolution without changing authored targets", () => {
  const before = fixture(), after = structuredClone(before);
  after.chapters[0]!.screens.reverse();
  const changes = demoHistoryChanges(before, after);
  expect(changes.some(c => c.label === "Starting Screen" && c.before?.includes("First") && c.after?.includes("Second"))).toBe(true);
  expect(changes.some(c => c.label.endsWith("resolved destination") && c.before?.includes("Second") && c.after?.includes("Third"))).toBe(true);
  expect(changes.some(c => c.label.endsWith("resolved destination") && c.before?.includes("First") && c.after?.includes("Second"))).toBe(true);
  expect(changes.some(c => c.label.endsWith("authored destination"))).toBe(false);
});

test("duplicate titles do not hide reordered identities or confuse removed Guides", () => {
  const before = fixture();
  before.chapters[0]!.screens.forEach(s => { s.title = "Same"; });
  const after = structuredClone(before); after.chapters[0]!.screens.reverse();
  const changes = demoHistoryChanges(before, after), order = changes.find(c => c.label.endsWith("Screen order"));
  expect(order).toBeDefined(); expect(order!.before).not.toBe(order!.after);
  expect(changes.some(c => c.label === "Starting Screen" && c.before !== c.after)).toBe(true);
  const removed = structuredClone(before); requireScreenshot(removed.chapters[0]!.screens[0]!).overlays = [];
  const guideChanges = demoHistoryChanges(before, removed);
  expect(guideChanges.some(c => c.label.includes("Screen 1") && c.label.endsWith("body") && c.after === null)).toBe(true);
});

test("duplicate Chapter and Guide titles retain their distinct order and full Guide addition", () => {
  const before = fixture(); before.chapters.forEach(chapter => { chapter.title = "Same Chapter"; });
  requireScreenshot(before.chapters[0]!.screens[0]!).overlays.push(guide("g4", { type: "finish" }));
  const after = structuredClone(before); after.chapters.reverse();
  requireScreenshot(after.chapters[1]!.screens[0]!).overlays.reverse();
  const changes = demoHistoryChanges(before, after);
  const chapterOrder = changes.find(c => c.label === "Chapter order"), guideOrder = changes.find(c => c.label.endsWith("Guide order"));
  expect(chapterOrder).toBeDefined(); expect(chapterOrder!.before).not.toBe(chapterOrder!.after);
  expect(guideOrder).toBeDefined(); expect(guideOrder!.before).not.toBe(guideOrder!.after);
  const added = structuredClone(before), newGuide = guide("g5", { type: "screen", screenId: "three" });
  newGuide.appearance = { placement: "left", pointerVisible: false };
  requireScreenshot(added.chapters[0]!.screens[0]!).overlays.push(newGuide);
  const fields = demoHistoryChanges(before, added).filter(c => c.label.includes("Guide 3:"));
  for (const value of ["Saved instruction\nSecond line", "Open the next view", "Left 25%; top 75%", "Left", "Hidden", "Click", "Enabled"])
    expect(fields.some(c => c.before === null && c.after === value)).toBe(true);
  expect(fields.some(c => c.label.endsWith("authored destination") && c.after?.includes("Recorded Screen ID: three"))).toBe(true);
});

test("a Screen moved to another Chapter retains source fields and reports changed placement and Chapter resolution", () => {
  const before = fixture(), after = structuredClone(before), moved = after.chapters[0]!.screens.shift()!;
  after.chapters[1]!.screens.unshift(moved);
  const changes = demoHistoryChanges(before, after);
  expect(changes.some(c => c.label.endsWith("placement") && c.before?.includes("Start") && c.after?.includes("Later"))).toBe(true);
  expect(changes.some(c => c.label.endsWith("recorded screenshot"))).toBe(false);
  expect(changes.some(c => c.label.endsWith("body"))).toBe(false);
  expect(changes.some(c => c.label.includes("Guide 1: “Continue”") && c.label.endsWith("resolved destination") && c.before?.includes("First") && c.after?.includes("Second"))).toBe(true);
});

test("effective default appearance is equal, and pointer/placement differences are readable", () => {
  const before = fixture(), explicit = structuredClone(before);
  requireGuide(requireScreenshot(explicit.chapters[0]!.screens[0]!).overlays[0]!).appearance = { placement: "auto", pointerVisible: true };
  expect(demoHistoryChanges(before, explicit)).toEqual([]);
  requireGuide(requireScreenshot(explicit.chapters[0]!.screens[0]!).overlays[0]!).appearance = { placement: "bottom", pointerVisible: false };
  const changes = demoHistoryChanges(before, explicit);
  expect(changes).toHaveLength(2);
  expect(changes.some(c => c.before === "Automatic" && c.after === "Below")).toBe(true);
  expect(changes.some(c => c.before === "Shown" && c.after === "Hidden")).toBe(true);
});

test("metadata, Screen source and full Guide text/geometry/authored URL differences remain exact", () => {
  const before = fixture(), after = structuredClone(before), screen = requireScreenshot(after.chapters[0]!.screens[0]!), g = requireGuide(screen.overlays[0]!);
  after.title = "New Demo"; after.summary = "New summary"; after.chapters[0]!.title = "Renamed";
  screen.title = "Renamed Screen"; screen.altText = "Updated alt"; screen.assetId = "another-asset"; screen.width = 1024;
  g.title = "Go"; g.body = "New plain body"; g.accessibleText = "Visit example"; g.point = { x: 0, y: 1 };
  g.destination = { type: "url", url: "https://example.com/a?b=1&b=2#exact" };
  const changes = demoHistoryChanges(before, after);
  for (const value of ["New Demo", "New summary", "Renamed", "Renamed Screen", "Updated alt", "Recorded Media Asset: another-asset", "1024 × 600 pixels", "Go", "New plain body", "Visit example", "Left 0%; top 100%", "External URL: https://example.com/a?b=1&b=2#exact"])
    expect(changes.some(c => c.after === value)).toBe(true);
});

test("specific target identities are retained even when missing, and canonical-equal snapshots have no invented diff", () => {
  const before = fixture(), after = structuredClone(before);
  requireGuide(requireScreenshot(after.chapters[0]!.screens[0]!).overlays[0]!).destination = { type: "screen", screenId: "unavailable-screen" };
  const changes = demoHistoryChanges(before, after);
  expect(changes.some(c => c.after?.includes("unavailable-screen"))).toBe(true);
  expect(changes.some(c => c.label.endsWith("resolved destination") && c.after?.includes("unavailable"))).toBe(true);
  expect(demoHistoryChanges(before, structuredClone(before))).toEqual([]);
});

test("mixed history names CTA geometry, style and destinations without inventing Guide body or point fields", () => {
  const before=fixture();requireScreenshot(before.chapters[0]!.screens[0]!).overlays.push({id:"cta",type:"cta",title:"Continue",accessibleText:"Finish this Demo",rect:{x:.2,y:.3,width:.5,height:.2},trigger:"click",enabled:true,destination:{type:"screen",screenId:"two"},style:"primary"});
  const after=structuredClone(before),cta=requireScreenshot(after.chapters[0]!.screens[0]!).overlays.find(overlay=>overlay.id==="cta")!;
  if(cta.type!=="cta")throw Error("Expected CTA");cta.rect.x=.4;cta.style="neutral";cta.destination={type:"finish"};
  const changes=demoHistoryChanges(before,after);
  expect(changes.find(change=>change.label.includes("CTA rectangle"))?.after).toBe("Left 40%; top 30%; width 50%; height 20%");
  expect(changes.find(change=>change.label.includes("CTA style"))?.after).toBe("Neutral");
  expect(changes.find(change=>change.label.includes("authored destination"))?.after).toBe("Finish");
  expect(changes.some(change=>change.label.includes("CTA")&&(/ · body$| · point$/.test(change.label)))).toBe(false);
  expect(changes.some(change=>change.label.includes("Guide"))).toBe(false);
});

test("Highlight history retains visual and plain tooltip fields without action or destination claims", () => {
  const draft = fixture();
  requireScreenshot(draft.chapters[0]!.screens[0]!).overlays = [{ id: "h1", type: "highlight", title: "Navigation area", tooltip: "<b>Plain tooltip</b>", rect: { x: .1, y: .2, width: .3, height: .4 }, style: "scrim", intensity: "high", color: "highlight", enabled: true }];
  const changes = demoHistoryChanges(null, draft).filter(change => change.label.startsWith("Highlight 1:"));
  expect(changes.some(change => change.after === "<b>Plain tooltip</b>")).toBe(true);
  expect(changes.some(change => change.after === "Left 10%; top 20%; width 30%; height 40%")).toBe(true);
  expect(changes.some(change => change.after === "Scrim")).toBe(true);
  expect(changes.some(change => change.after === "High")).toBe(true);
  expect(changes.some(change => change.after === "Highlight")).toBe(true);
  expect(changes.some(change => /destination|trigger|accessible text/.test(change.label))).toBe(false);
  const after = structuredClone(draft); requireScreenshot(after.chapters[0]!.screens[0]!).overlays = [];
  const removal = demoHistoryChanges(draft, after).filter(change => change.label.startsWith("Highlight 1:"));
  expect(removal.some(change => change.before === "<b>Plain tooltip</b>" && change.after === null)).toBe(true);
});

test('Text note formatting-only history retains both rich bodies and honest passive geometry', () => {
  const before = fixture();
  requireScreenshot(before.chapters[0]!.screens[0]!).overlays = [{id:'note',type:'text',title:'Review checklist',
    body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Read the checklist'}]}]},
    rect:{x:.1,y:.2,width:.4,height:.3},enabled:true}];
  const originalNote = requireScreenshot(before.chapters[0]!.screens[0]!).overlays[0]!;
  if (originalNote.type !== 'text') throw Error('Expected original Text note');
  const after = structuredClone(before), note = requireScreenshot(after.chapters[0]!.screens[0]!).overlays[0]!;
  if (note.type !== 'text') throw Error('Expected Text note');
  note.body = {type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Read the checklist',marks:[{type:'bold'}]}]}]};
  note.rect.x = .3;
  const changes = demoHistoryChanges(before, after);
  const body = changes.find(change => change.label.includes('Text note 1:') && change.label.endsWith(' · body'));
  expect(body?.richBody?.before).toEqual(originalNote.body);
  expect(body?.richBody?.after).toEqual(note.body);
  expect(changes.find(change => change.label.endsWith('Text note rectangle'))?.after).toBe('Left 30%; top 20%; width 40%; height 30%');
  expect(changes.some(change => /destination|trigger|accessible text/.test(change.label))).toBe(false);
  const added = demoHistoryChanges(null, before).filter(change => change.label.startsWith('Text note 1:'));
  expect(added.find(change => change.label.endsWith(' · body'))?.richBody?.before).toBeNull();
  expect(added.find(change => change.label.endsWith(' · body'))?.richBody?.after).toEqual(originalNote.body);
});

const cropText = 'Source image fractions (0–1): left 0.1; top 0.2; width 0.5; height 0.6';
test('literal crop addition, creation and removal expose geometry separately from image fit', () => {
  const before = fixture(), cropped = structuredClone(before);
  requireScreenshot(cropped.chapters[0]!.screens[0]!).crop = {x:.1,y:.2,width:.5,height:.6};
  const added = demoHistoryChanges(before, cropped);
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({before:null,after:cropText});
  expect(added[0]!.label).toEndWith(' · retained crop');
  const creation = demoHistoryChanges(null, cropped);
  expect(creation.find(change => change.label.endsWith(' · retained crop'))).toMatchObject({before:null,after:cropText});
  expect(creation.filter(change => change.label.endsWith(' · image fit')).every(change => change.after === 'Contain')).toBe(true);
  expect(demoHistoryChanges(cropped, before)).toEqual([{...added[0]!,before:cropText,after:null}]);
  expect(requireScreenshot(before.chapters[0]!.screens[0]!).crop).toBeUndefined();
});

test('literal crop changes remain visible without rounding tiny saved differences', () => {
  const before = fixture();
  requireScreenshot(before.chapters[0]!.screens[0]!).crop = {x:.1,y:.2,width:.5,height:.6};
  const after = structuredClone(before);
  requireScreenshot(after.chapters[0]!.screens[0]!).crop!.x = .10000000000000002;
  const changes = demoHistoryChanges(before, after);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({before:cropText,after:'Source image fractions (0–1): left 0.10000000000000002; top 0.2; width 0.5; height 0.6'});
  expect(demoHistoryChanges(before, structuredClone(before))).toEqual([]);
});

test('legacy screenshots and screenshot-free Welcome/Finish cards have no crop history row', () => {
  const legacy = fixture();
  expect(demoHistoryChanges(null, legacy).some(change => change.label.endsWith(' · retained crop'))).toBe(false);
  expect(demoHistoryChanges(legacy, structuredClone(legacy))).toEqual([]);
  for (const cardKind of ['welcome','finish'] as const) {
    const draft = fixture();
    draft.chapters[0]!.screens = [{id:'card',title:'Card',cardKind,body:{type:'doc',content:[{type:'paragraph',content:[]}]},overlays:[{id:'action',type:'cta',title:'Continue',accessibleText:'Continue',rect:{x:.1,y:.2,width:.5,height:.2},trigger:'click',enabled:true,destination:{type:'finish'},style:'primary'}]}];
    const creation = demoHistoryChanges(null, draft);
    expect(creation.filter(change => change.label.includes('“Card”')).some(change => /retained crop|image fit/.test(change.label))).toBe(false);
    expect(demoHistoryChanges(draft, structuredClone(draft))).toEqual([]);
  }
});
