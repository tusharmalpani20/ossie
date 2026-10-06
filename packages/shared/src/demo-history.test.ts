import { expect, test } from "bun:test";
import { DEMO_HISTORY_FILTERS, DEMO_HISTORY_OPERATIONS, DEMO_HISTORY_EDIT_FIELDS, demoHistoryOperationInfo } from "./demo-history";

test("Demo creation identifies captured, duplicated and blank Demos, with a Demo-only unknown fallback", () => {
  expect(demoHistoryOperationInfo("content.draft.created", { source: "capture" })).toEqual({ type: "creation", label: "Demo created", summary: "Created from captured Screens." });
  expect(demoHistoryOperationInfo("content.draft.created", {})).toEqual({ type: "creation", label: "Demo created", summary: "Created a blank Demo." });
  expect(demoHistoryOperationInfo("content.draft.created", { source: "duplicate", sourceContentId: "private", sourceTitle: "private prose" })).toEqual({ type: "creation", label: "Demo created", summary: "Created by duplicating a saved Demo." });
  expect(demoHistoryOperationInfo("unrecognized.operation", { private: "private prose" })).toEqual({ type: "other", label: "Saved Demo change", summary: "Saved a Demo change." });
});
test("Native Demo summaries cover current positive fields in stable order without private prose or Document blocks", () => {
  const changes = { title: true, summary: true, chapterLabels: 1, screenLabels: 2, guideLabels: 1, guidePositions: 2, guideAppearances: 1, bodies: 2,
    guideTitle: "PRIVATE", body: "PRIVATE", point: { x: .5, y: .5 }, sectionLabels: 7, addedText: ["PRIVATE"] };
  expect(demoHistoryOperationInfo("content.draft.edited", { changes })).toEqual({ type: "editing", label: "Demo edited", summary: "Title edited; Summary edited; Chapter text edited; 2 Screen texts edited; Guide text edited; 2 Guide positions edited; Guide appearance edited; 2 Guide bodies edited." });
  expect(DEMO_HISTORY_EDIT_FIELDS.map(field => field.key)).toEqual(["title", "summary", "chapterLabels", "screenLabels", "guideLabels", "guidePositions", "guideAppearances", "bodies", "ctaLabels", "textNoteLabels", "textNoteBodies"]);
});
test("CTA text edits have readable history without retaining button prose", () => {
  expect(demoHistoryOperationInfo("content.draft.edited", {changes:{ctaLabels:2,titleText:"PRIVATE"}}).summary).toBe("2 CTA texts edited.");
});
test("Nonpositive, malformed and unknown native audit values do not produce searchable change claims", () => {
  for (const changes of [null, [], { title: "true", summary: 1 }, { chapterLabels: 0, screenLabels: -1, guideLabels: 1.5, guidePositions: "2", guideAppearances: NaN, bodies: Infinity },
    { bodies: Number.MAX_SAFE_INTEGER + 1, privateText: "PRIVATE" }])
    expect(demoHistoryOperationInfo("content.draft.edited", { changes })).toEqual({ type: "editing", label: "Demo edited", summary: "Demo edited." });
  expect(demoHistoryOperationInfo("content.draft.edited", null).summary).toBe("Demo edited.");
});
test("Every shipped Guide, Screen and Chapter lifecycle distinguishes insertion and ordinary deletion without exposing snapshots", () => {
  const privateSummary = { changes: { guideTitle: "PRIVATE", screenTitle: "PRIVATE", chapterTitle: "PRIVATE", body: "PRIVATE", placement: "PRIVATE", initial_guide: "PRIVATE", sourceOperationId: "PRIVATE" } };
  for (const [unit, prefix, label] of [["guide", "demo-guide", "Guide"], ["screen", "demo-screen", "Demo Screen"], ["chapter", "demo-chapter", "Demo Chapter"]] as const) {
    for (const [suffix, outcome, family] of [["created", "added", "insertion"], ["removed", "insertion undone", "insertion"], ["restored", "insertion restored", "insertion"], ["deleted", "deleted", "deletion"], ["delete_undone", "deletion undone", "deletion"], ["delete_redone", "deletion redone", "deletion"]] as const)
      expect(demoHistoryOperationInfo(`content.draft.demo_${unit}_${suffix}`, privateSummary)).toEqual({ type: `${prefix}-${family}`, label: `${label} ${outcome}`, summary: `${label} ${outcome}.` });
  }
});
test("Ordering and destination originals/inverses have fixed readable mappings, independent of raw private audit fields", () => {
  for (const [unit, label] of [["screen", "Demo Screen"], ["chapter", "Demo Chapter"]] as const)
    for (const [suffix, outcome] of [["moved", "moved"], ["move_undone", "move undone"], ["move_redone", "move redone"]] as const)
      expect(demoHistoryOperationInfo(`content.draft.demo_${unit}_${suffix}`, { changes: { title: "PRIVATE", fromPosition: 1, toPosition: 2 } })).toEqual({ type: `demo-${unit}-order`, label: `${label} ${outcome}`, summary: `${label} ${outcome}.` });
  for (const [suffix, label] of [["changed", "Guide destination changed"], ["undone", "Guide destination change undone"], ["redone", "Guide destination change redone"]])
    expect(demoHistoryOperationInfo(`content.draft.demo_guide_destination_${suffix}`, { changes: { url: "https://PRIVATE.test", screenId: "PRIVATE", chapterId: "PRIVATE" } })).toEqual({ type: "demo-guide-destination", label, summary: `${label}.` });
});
test("Filters expose exactly supported Demo families and each mapped operation has one filter", () => {
  expect(DEMO_HISTORY_FILTERS.map(filter => filter.value)).toEqual(["all", "creation", "editing", "demo-chapter-insertion", "demo-chapter-deletion", "demo-chapter-order", "demo-screen-insertion", "demo-screen-duplication", "demo-screen-deletion", "demo-screen-replacement", "demo-screen-order", "demo-guide-insertion", "demo-guide-deletion", "demo-guide-destination", "demo-cta-insertion", "demo-cta-deletion", "demo-cta-editing", "demo-highlight-insertion", "demo-highlight-deletion", "demo-highlight-editing", "demo-text-note-insertion", "demo-text-note-deletion", "demo-text-note-editing", "restoration", "other"]);
  expect(DEMO_HISTORY_OPERATIONS).toHaveLength(66);
  expect(new Set(DEMO_HISTORY_OPERATIONS.map(info => info.operation)).size).toBe(66);
  for (const info of DEMO_HISTORY_OPERATIONS) expect(DEMO_HISTORY_FILTERS.some(filter => filter.value === info.type)).toBe(true);
});

test("Demo whole-Draft restoration has its own filter and names a positive saved source revision without private metadata", () => {
  expect(demoHistoryOperationInfo("content.draft.restored", { sourceRevision: 117, sourceCreatedAt: "PRIVATE", sourceHistoryId: "PRIVATE", changes: { body: "PRIVATE", media: "PRIVATE" } }))
    .toEqual({ type: "restoration", label: "Draft restored", summary: "Working Draft restored from saved revision 117." });
  expect(DEMO_HISTORY_FILTERS).toContainEqual({ value: "restoration", label: "Restoration" });
});
test("Malformed or nonpositive restoration source revisions use the generic saved-history summary", () => {
  for (const sourceRevision of [undefined, null, 0, -1, 1.5, "117", Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
    expect(demoHistoryOperationInfo("content.draft.restored", { sourceRevision }))
      .toEqual({ type: "restoration", label: "Draft restored", summary: "Working Draft restored from saved history." });
  expect(demoHistoryOperationInfo("content.draft.restored", null).summary).toBe("Working Draft restored from saved history.");
  expect(demoHistoryOperationInfo("content.draft.restored", { sourceRevision: 1 }).summary).toBe("Working Draft restored from saved revision 1.");
});

test('Screen duplication and its inverses have a distinct readable filter without indexing private copied fields', () => {
  const summary = { sourceScreenTitle: 'PRIVATE', sourceScreenId: 'PRIVATE', screenTitle: 'PRIVATE', body: 'PRIVATE', duplicateSource: { guideIds: ['PRIVATE'] } };
  for (const [operation, label] of [
    ['content.draft.demo_screen_duplicated', 'Demo Screen duplicated'],
    ['content.draft.demo_screen_duplicate_undone', 'Demo Screen duplication undone'],
    ['content.draft.demo_screen_duplicate_redone', 'Demo Screen duplication redone'],
  ]) expect(demoHistoryOperationInfo(operation!, summary)).toEqual({ type: 'demo-screen-duplication', label, summary: `${label}.` });
});


test('Screen screenshot replacement and inverses expose fixed labels without private image or Guide metadata', () => {
  const summary = { changes: { screenTitle: 'PRIVATE SCREEN', altText: 'PRIVATE ALT', sourceAssetId: 'PRIVATE SOURCE', replacementAssetId: 'PRIVATE IMAGE', guides: [{ body: 'PRIVATE BODY' }] }, history: { before: 'PRIVATE SNAPSHOT' } };
  for (const [operation, label] of [
    ['content.draft.demo_screen_replaced', 'Demo Screen screenshot replaced'],
    ['content.draft.demo_screen_replacement_undone', 'Demo Screen screenshot replacement undone'],
    ['content.draft.demo_screen_replacement_redone', 'Demo Screen screenshot replacement redone'],
  ]) expect(demoHistoryOperationInfo(operation!, summary)).toEqual({ type: 'demo-screen-replacement', label, summary: `${label}.` });
  expect(DEMO_HISTORY_FILTERS).toContainEqual({ value: 'demo-screen-replacement', label: 'Screen screenshot replacement' });
});

test('CTA lifecycle and saved editing history use truthful fixed labels without private payloads', () => {
  for (const [suffix, family, label] of [
    ['created', 'insertion', 'CTA added'], ['removed', 'insertion', 'CTA insertion undone'],
    ['restored', 'insertion', 'CTA insertion restored'], ['deleted', 'deletion', 'CTA deleted'],
    ['delete_undone', 'deletion', 'CTA deletion undone'], ['delete_redone', 'deletion', 'CTA deletion redone'],
    ['changed', 'editing', 'CTA changed'], ['change_undone', 'editing', 'CTA change undone'],
    ['change_redone', 'editing', 'CTA change redone'],
  ] as const) expect(demoHistoryOperationInfo(`content.draft.demo_cta_${suffix}`, { title: 'PRIVATE', rect: 'PRIVATE', url: 'PRIVATE' }))
    .toEqual({ type: `demo-cta-${family}`, label, summary: `${label}.` });
});

test('coupled CTA Save and actor inverses have readable settings history',()=>{
 for(const [suffix,label] of [['saved','CTA settings saved'],['save_undone','CTA settings change undone'],['save_redone','CTA settings change redone']] as const)
  expect(demoHistoryOperationInfo(`content.draft.demo_cta_${suffix}`,{before:{destination:{url:'PRIVATE'}},after:{rect:{x:.2}}})).toEqual({type:'demo-cta-editing',label,summary:`${label}.`});
});


test('Highlight lifecycle and full settings Save histories name exact server operations without exposing private payloads', () => {
  const privateSummary = { highlightTitle:'PRIVATE TITLE', highlightId:'PRIVATE ID', placement:{screenId:'PRIVATE SCREEN'},
    before:{title:'PRIVATE OLD',tooltip:'PRIVATE TOOLTIP',rect:{x:.1},style:'outline'},
    after:{title:'PRIVATE NEW',tooltip:'<script>PRIVATE</script>',rect:{x:.2},color:'highlight'},
    sourceOperationId:'PRIVATE UUID', changes:{highlightLabels:7,highlightPositions:8,highlightAppearances:9} };
  for (const [suffix, family, label] of [
    ['created','insertion','Highlight added'], ['removed','insertion','Highlight insertion undone'],
    ['restored','insertion','Highlight insertion restored'], ['deleted','deletion','Highlight deleted'],
    ['delete_undone','deletion','Highlight deletion undone'], ['delete_redone','deletion','Highlight deletion redone'],
    ['saved','editing','Highlight settings saved'], ['save_undone','editing','Highlight settings change undone'],
    ['save_redone','editing','Highlight settings change redone'],
  ] as const) expect(demoHistoryOperationInfo(`content.draft.demo_highlight_${suffix}`, privateSummary))
    .toEqual({type:`demo-highlight-${family}`,label,summary:`${label}.`});
});

test('semantic Highlight Save does not invent raw native label count phrases or change legacy summary bytes', () => {
  expect(JSON.stringify(demoHistoryOperationInfo('content.draft.edited', {changes:{ctaLabels:2,highlightLabels:3,highlightPositions:2,highlightAppearances:1}})))
    .toBe('{"type":"editing","label":"Demo edited","summary":"2 CTA texts edited."}');
  expect(demoHistoryOperationInfo('content.draft.edited',{changes:{highlightLabels:3,highlightPositions:2,highlightAppearances:1}}))
    .toEqual({type:'editing',label:'Demo edited',summary:'Demo edited.'});
});


test('Text note lifecycle and rectangle Save history have truthful fixed labels without private rich prose', () => {
  const privateSummary = {noteId:'PRIVATE', before:{title:'PRIVATE NAME',body:{text:'PRIVATE BODY'},rect:{x:.1}}, after:{rect:{x:.2}}, sourceOperationId:'PRIVATE UUID'};
  for(const [suffix,family,label] of [
    ['created','insertion','Text note added'], ['removed','insertion','Text note insertion undone'],
    ['restored','insertion','Text note insertion restored'], ['deleted','deletion','Text note deleted'],
    ['delete_undone','deletion','Text note deletion undone'], ['delete_redone','deletion','Text note deletion redone'],
    ['saved','editing','Text note position saved'], ['save_undone','editing','Text note position change undone'],
    ['save_redone','editing','Text note position change redone'],
  ] as const) expect(demoHistoryOperationInfo(`content.draft.demo_text_note_${suffix}`,privateSummary))
    .toEqual({type:`demo-text-note-${family}`,label,summary:`${label}.`});
  expect(demoHistoryOperationInfo('content.draft.edited',{changes:{textNoteLabels:2},title:'PRIVATE'}).summary).toBe('2 Text note Names edited.');
  expect(demoHistoryOperationInfo('content.draft.edited',{changes:{textNoteLabels:1,textNoteBodies:2,bodies:1},body:'PRIVATE'}).summary).toBe('Guide body edited; Text note Name edited; 2 Text note bodies edited.');
});
