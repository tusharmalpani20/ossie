import { expect, test } from "bun:test";
import { DOCUMENT_HISTORY_FILTERS, historyOperationInfo } from "./document-history";
test("ordinary Header deletion history is separate from insertion and does not disclose its native title", () => {
  for (const [operation, label] of [["header_deleted", "Header deleted"], ["header_deletion_undone", "Header deletion undone"], ["header_deletion_redone", "Header deletion redone"]]) {
    expect(historyOperationInfo(`content.draft.${operation}`, { changes: { title: "private" } })).toEqual({ type: "header-deletion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "header-deletion", label: "Header deletion" });
});
test("ordinary GIF deletion history distinguishes deletion Undo/Redo from insertion and file erasure", () => {
  for (const [operation, label] of [["gif_deleted", "GIF deleted"], ["gif_deletion_undone", "GIF deletion undone"], ["gif_deletion_redone", "GIF deletion redone"]]) {
    expect(historyOperationInfo(`content.draft.${operation}`, { changes: { assetId: "private", altText: "private" } })).toEqual({ type: "gif-deletion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "gif-deletion", label: "GIF deletion" });
});
test("ordinary Divider deletion history distinguishes its Undo/Redo from insertion", () => {
  for (const [operation, label] of [["divider_deleted", "Divider deleted"], ["divider_deletion_undone", "Divider deletion undone"], ["divider_deletion_redone", "Divider deletion redone"]]) {
    expect(historyOperationInfo(`content.draft.${operation}`, { changes: { sourceOperationId: "private" } })).toEqual({ type: "divider-deletion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "divider-deletion", label: "Divider deletion" });
});
test("manual Step insertion history names lifecycle changes without exposing the retained Step", () => {
  const metadata = { changes: { stepId: "private-id", title: "private title", stepDigest: "private digest" } };
  expect(historyOperationInfo("content.draft.step_created", metadata)).toEqual({ type: "step-insertion", label: "Step added", summary: "Step added." });
  expect(historyOperationInfo("content.draft.step_removed", metadata)).toEqual({ type: "step-insertion", label: "Step insertion undone", summary: "Step insertion undone." });
  expect(historyOperationInfo("content.draft.step_restored", metadata)).toEqual({ type: "step-insertion", label: "Step insertion restored", summary: "Step insertion restored." });
});
test("removal inverse history distinguishes restoring a screenshot from returning to screenshot-less state", () => {
  expect(historyOperationInfo("content.draft.screenshot-removal-undone", { changes: { assetId: "private" } })).toEqual({
    type: "screenshot-removal", label: "Screenshot removal undone",
    summary: "Step screenshot, marks, crop and description restored to their state before removal; original files remain unchanged.",
  });
  expect(historyOperationInfo("content.draft.screenshot-removal-redone", {})).toEqual({
    type: "screenshot-removal", label: "Screenshot removal redone",
    summary: "Step returned to its screenshot-less state; its text, original files and earlier saved states remain unchanged.",
  });
});
test("replacement inverse history distinguishes restoring the prior screenshot from reapplying its replacement", () => {
  expect(historyOperationInfo("content.draft.screenshot-replacement-undone", { changes: { sourceAssetId: "private", assetId: "private" } })).toEqual({
    type: "screenshot-replacement", label: "Screenshot replacement undone",
    summary: "Step screenshot, marks, crop and description returned to their state before replacement; original files remain unchanged.",
  });
  expect(historyOperationInfo("content.draft.screenshot-replacement-redone", {})).toEqual({
    type: "screenshot-replacement", label: "Screenshot replacement redone",
    summary: "Reviewed replacement reapplied to the Step; original files and earlier saved states remain unchanged.",
  });
});
test("saved annotation inverses retain their direction and actual change summaries", () => {
  expect(historyOperationInfo("content.draft.annotations-undone", {
    changes: { annotationsRemoved: 2, crop: true, altText: true, sourceOperationId: "private" },
  })).toEqual({ type: "annotations", label: "Screenshot annotations undone", summary: "2 Annotations removed; Screenshot crop changed; Screenshot alt text edited." });
  expect(historyOperationInfo("content.draft.annotations-redone", {
    changes: { annotationsAdded: 2, decorative: true },
  })).toEqual({ type: "annotations", label: "Screenshot annotations redone", summary: "2 Annotations added; Screenshot role changed." });
});
test("saved operation labels and summaries describe recorded changes without exposing metadata", () => {
  expect(historyOperationInfo("content.draft.edited", { changes: { title: true, bodies: 2, addedText: [{ id: "private" }] } })).toEqual({ type: "editing", label: "Document edited", summary: "Title edited; 2 explanatory bodies edited; Text block added." });
  expect(historyOperationInfo("content.draft.section_moved", { changes: { fromPosition: 3, toPosition: 1 } }).summary).toBe("Section moved from position 3 to 1.");
  expect(historyOperationInfo("content.draft.created", { source: "capture" }).summary).toBe("Created from captured Steps.");
  expect(historyOperationInfo("content.draft.created", { source: "duplicate", sourceContentId: "private", sourceTitle: "private prose" })).toEqual({ type: "creation", label: "Document created", summary: "Created by duplicating a saved Document." });
  expect(historyOperationInfo("future.internal", { secret: "never render" })).toEqual({ type: "other", label: "Saved Draft change", summary: "Saved a Document change." });
  expect(historyOperationInfo("content.draft.edited", { changes: { bodies: -1, title: "true" } }).summary).toBe("Document edited.");
});

test("whole Draft restoration names its source without exposing snapshot prose", () => {
  expect(historyOperationInfo("content.draft.restored", { sourceCreatedAt: "2026-10-02T01:02:03.004Z", sourceHistoryId: "private-id", body: "private prose" })).toEqual({ type: "restoration", label: "Document restored", summary: "Restored the Draft saved at 2026-10-02T01:02:03.004Z." });
});
test("saved Highlights summarize only actual changes without annotation prose",()=>{
  expect(historyOperationInfo("content.draft.annotations_saved",{changes:{highlightsAdded:2,highlightsRemoved:0,highlightsChanged:1,altText:true,decorative:true,stepTitle:"private",label:"private"}})).toEqual({type:"annotations",label:"Screenshot annotations saved",summary:"2 Highlights added; Highlight edited; Screenshot alt text edited; Screenshot role changed."});
});
test("mixed mark audit counts stay generic while retained Highlight-only summaries remain readable",()=>{
  expect(historyOperationInfo("content.draft.annotations_saved",{changes:{annotationsAdded:2,annotationsRemoved:1,annotationsChanged:1,annotationsOrder:true}})).toEqual({type:"annotations",label:"Screenshot annotations saved",summary:"2 Annotations added; Annotation removed; Annotation edited; Annotations order changed."});
  expect(historyOperationInfo("content.draft.annotations_saved",{changes:{highlightsAdded:1,highlightsRemoved:2,highlightsChanged:1,highlightsOrder:true}}).summary).toBe("Highlight added; 2 Highlights removed; Highlight edited; Highlights order changed.");
});
test("crop-only saved history has a truthful readable summary",()=>{
  expect(historyOperationInfo("content.draft.annotations_saved",{changes:{crop:true}}).summary).toBe("Screenshot crop changed.");
});
test("True Redaction history distinguishes removed derivative pixels from reversible marks", () => {
  expect(historyOperationInfo("content.draft.redacted", {
    changes: { sourceAssetId: "private-source", derivativeAssetId: "private-copy", annotationsRemoved: 2 },
  })).toEqual({
    type: "redaction",
    label: "Screenshot redacted",
    summary: "Selected pixels removed in a derivative; original screenshot remains stored.",
  });
});
test("screenshot replacement history distinguishes a reference switch from pixel removal", () => {
  expect(historyOperationInfo("content.draft.screenshot-replaced", {
    changes: { sourceAssetId: "private-source", replacementAssetId: "private-target", annotationsRemoved: 2, cropRemoved: true },
  })).toEqual({
    type: "screenshot-replacement",
    label: "Screenshot replaced",
    summary: "Step screenshot switched to a Project Media Asset; earlier saved states remain unchanged.",
  });
});

test("screenshot removal history names a Step edit without claiming file erasure", () => {
  expect(historyOperationInfo("content.draft.screenshot-removed", {
    changes: { sourceAssetId: "private-source", annotationsRemoved: 2, cropRemoved: true, stepTitle: "private title" },
  })).toEqual({
    type: "screenshot-removal",
    label: "Screenshot removed",
    summary: "Step screenshot removed; its text and earlier saved states remain unchanged.",
  });
});

test("screenshot attachment history distinguishes adding an image from replacement and media creation", () => {
  expect(historyOperationInfo("content.draft.screenshot-attached", {
    changes: { attachmentAssetId: "private-target", stepTitle: "private title", altText: true },
  })).toEqual({
    type: "screenshot-attachment",
    label: "Screenshot attached",
    summary: "Project Library screenshot attached to a Step; its text and earlier saved states remain unchanged.",
  });
});


test("attachment inverse history distinguishes returning to no screenshot from restoring the reviewed image", () => {
  expect(historyOperationInfo("content.draft.screenshot-attachment-undone", { changes: { assetId: "private", hiddenAlt: "private prose" } })).toEqual({
    type: "screenshot-attachment", label: "Screenshot attachment undone",
    summary: "Step returned to its state before attachment, without a screenshot; original files and earlier saved states remain unchanged.",
  });
  expect(historyOperationInfo("content.draft.screenshot-attachment-redone", {})).toEqual({
    type: "screenshot-attachment", label: "Screenshot attachment redone",
    summary: "Reviewed Library screenshot and description restored to the Step; original files and earlier saved states remain unchanged.",
  });
});

test("redaction inverses disclose restored source pixels and reuse of the saved derivative", () => {
  expect(historyOperationInfo("content.draft.redaction-undone", { changes: { assetId: "private", region: "private" } })).toEqual({
    type: "redaction", label: "True Redaction undone",
    summary: "Step source screenshot, marks, crop and description restored; its original pixels are available again. Stored files remain unchanged.",
  });
  expect(historyOperationInfo("content.draft.redaction-redone", {})).toEqual({
    type: "redaction", label: "True Redaction redone",
    summary: "Saved redacted derivative restored to the Step; no new image was created. Original files and earlier saved states remain unchanged.",
  });
});


test("Tip and Alert lifecycle history distinguishes fixed kinds without exposing body or receipt metadata", () => {
  const metadata = { changes: { blockId: "private-id", body: "private prose", blockDigest: "private digest", sourceOperationId: "private receipt" } };
  for (const [kind, label] of [["tip", "Tip"], ["alert", "Alert"]] as const) {
    expect(historyOperationInfo(`content.draft.${kind}_created`, metadata)).toEqual({ type: "callout-insertion", label: `${label} added`, summary: `${label} added.` });
    expect(historyOperationInfo(`content.draft.${kind}_removed`, metadata)).toEqual({ type: "callout-insertion", label: `${label} insertion undone`, summary: `${label} insertion undone.` });
    expect(historyOperationInfo(`content.draft.${kind}_restored`, metadata)).toEqual({ type: "callout-insertion", label: `${label} insertion restored`, summary: `${label} insertion restored.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "callout-insertion", label: "Tip and Alert insertion" });
});

test("Header lifecycle and native title summaries use fixed readable labels without private metadata", () => {
  const metadata = { changes: { headerId: "private-id", title: "private Header text", headerDigest: "private digest" } };
  for (const [action, label] of [["created", "Header added"], ["removed", "Header insertion undone"], ["restored", "Header insertion restored"]]) {
    expect(historyOperationInfo(`content.draft.header_${action}`, metadata)).toEqual({ type: "header-insertion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "header-insertion", label: "Header insertion" });
  expect(historyOperationInfo("content.draft.edited", { changes: { headerLabels: 1, titleText: "private Header text" } }).summary).toBe("Header text edited.");
  expect(historyOperationInfo("content.draft.edited", { changes: { headerLabels: 2 } }).summary).toBe("2 Header texts edited.");
 });

test("Divider lifecycle has fixed readable history without private receipt metadata", () => {
  const metadata = { changes: { dividerId: "private-divider", dividerDigest: "private-digest", placement: "private-gap" } };
  for (const [action, label] of [["created", "Divider added"], ["removed", "Divider insertion undone"], ["restored", "Divider insertion restored"]]) {
    expect(historyOperationInfo(`content.draft.divider_${action}`, metadata)).toEqual({ type: "divider-insertion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "divider-insertion", label: "Divider insertion" });
});

test("GIF insertion lifecycle is readable without disclosing media or receipt metadata", () => {
  const metadata = { changes: { gifId: "private-gif", assetId: "private-asset", altText: "private-description", gifDigest: "private-digest", placement: "private-gap" } };
  for (const [action, label] of [["created", "GIF added"], ["removed", "GIF insertion undone"], ["restored", "GIF insertion restored"]]) {
    expect(historyOperationInfo(`content.draft.gif_${action}`, metadata)).toEqual({ type: "gif-insertion", label, summary: `${label}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: "gif-insertion", label: "GIF insertion" });
});

test('Tip and Alert deletion is separately filtered and does not reveal retained body or receipt metadata', () => {
  const privateData = { changes: { body: 'private rich body', blockId: 'private block', placement: 'private gap', sourceOperationId: 'private source' } };
  for (const [kind, label] of [['tip', 'Tip'], ['alert', 'Alert']] as const) {
    for (const [suffix, outcome] of [['deleted', 'deleted'], ['deletion_undone', 'deletion undone'], ['deletion_redone', 'deletion redone']] as const)
      expect(historyOperationInfo(`content.draft.${kind}_${suffix}`, privateData)).toEqual({ type: 'callout-deletion', label: `${label} ${outcome}`, summary: `${label} ${outcome}.` });
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: 'callout-deletion', label: 'Tip and Alert deletion' });
});

test('Text deletion is a separate readable family without private rich payload or source metadata', () => {
  for (const [suffix, label] of [['deleted', 'Text deleted'], ['deletion_undone', 'Text deletion undone'], ['deletion_redone', 'Text deletion redone']] as const)
    expect(historyOperationInfo(`content.draft.text_${suffix}`, { changes: { body: 'private body', sourceOperationId: 'private source', placement: 'private gap' } })).toEqual({ type: 'text-deletion', label, summary: `${label}.` });
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({ value: 'text-deletion', label: 'Text deletion' });
});

test('ordinary Step deletion history distinguishes block hiding from physical screenshot deletion', () => {
  for (const [operation,label] of [['step_deleted','Step deleted'],['step_deletion_undone','Step deletion undone'],['step_deletion_redone','Step deletion redone']]) {
    expect(historyOperationInfo(`content.draft.${operation}`,{changes:{title:'private title',body:'private body',assetId:'private',placement:'private'}})).toEqual({type:'step-deletion',label,summary:`${label}.`});
  }
  expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({value:'step-deletion',label:'Step deletion'});
});

test('Section unit deletion history is readable without private child snapshot or receipt metadata',()=>{
 for(const [suffix,label] of [['deleted','Section deleted'],['deletion_undone','Section deletion undone'],['deletion_redone','Section deletion redone']])
  expect(historyOperationInfo(`content.draft.section_${suffix}`,{changes:{section:'private full body',placement:'private gap',sourceOperationId:'private source'}})).toEqual({type:'section-deletion',label,summary:`${label}.`});
 expect(DOCUMENT_HISTORY_FILTERS).toContainEqual({value:'section-deletion',label:'Section deletion'});
});

test('Demo Screen insertion audit labels omit private alt and target geometry',()=>{
  const changes={screenId:'private-id',screenTitle:'private title',altText:'private description',placement:{chapterId:'private chapter'}};
  for(const [operation,label] of [['content.draft.demo_screen_created','Demo Screen added'],['content.draft.demo_screen_removed','Demo Screen insertion undone'],['content.draft.demo_screen_restored','Demo Screen insertion restored']]) {
    expect(historyOperationInfo(operation!,{changes})).toMatchObject({type:'demo-screen-insertion',label,summary:`${label}.`});
  }
});
test('Demo Screen deletion audits distinguish retained deletion from insertion without exposing payload',()=>{
 for(const [operation,label] of [['content.draft.demo_screen_deleted','Demo Screen deleted'],['content.draft.demo_screen_delete_undone','Demo Screen deletion undone'],['content.draft.demo_screen_delete_redone','Demo Screen deletion redone']]){
  expect(historyOperationInfo(operation!,{changes:{screenTitle:'Private title',altText:'Private alt',overlays:[{title:'Private Guide'}],sourceOperationId:'private source'}})).toEqual({type:'demo-screen-deletion',label,summary:`${label}.`});
 }
 expect(DOCUMENT_HISTORY_FILTERS.some(item=>(item.value as string)==='demo-screen-deletion')).toBe(false);
});
test('Demo Chapter insertion labels omit private title and placement and do not add Document filters',()=>{
 for(const [operation,label] of [['content.draft.demo_chapter_created','Demo Chapter added'],['content.draft.demo_chapter_removed','Demo Chapter insertion undone'],['content.draft.demo_chapter_restored','Demo Chapter insertion restored']]){
  expect(historyOperationInfo(operation!,{changes:{chapterTitle:'Private Chapter',placement:{previousChapterId:'private'}}})).toMatchObject({type:'demo-chapter-insertion',label,summary:`${label}.`});
 }
 expect(DOCUMENT_HISTORY_FILTERS.some(item=>(item.value as string)==='demo-chapter-insertion')).toBe(false);
});
test('Demo Screen moves label originals and inverses without private geometry or alt',()=>{
 for(const [operation,label] of [['content.draft.demo_screen_moved','Demo Screen moved'],['content.draft.demo_screen_move_undone','Demo Screen move undone'],['content.draft.demo_screen_move_redone','Demo Screen move redone']])expect(historyOperationInfo(operation!,{changes:{screenTitle:'Private title',fromPosition:1,toPosition:2,altText:'Private alt'}})).toMatchObject({type:'demo-screen-order',label,summary:`${label}.`});
 expect(DOCUMENT_HISTORY_FILTERS.some(item=>(item.value as string)==='demo-screen-order')).toBe(false);
});

test('Chapter move audits name ordering without offering a Document-only filter or exposing child prose',()=>{
 for(const [operation,label]of [['content.draft.demo_chapter_moved','Demo Chapter moved'],['content.draft.demo_chapter_move_undone','Demo Chapter move undone'],['content.draft.demo_chapter_move_redone','Demo Chapter move redone']]){
 const result=historyOperationInfo(operation,{chapterTitle:'Private title',screenCount:2});expect(result.type).toBe('demo-chapter-order');expect(result.label).toBe(label);expect(result.summary).not.toContain('Private title');
 }
 expect(DOCUMENT_HISTORY_FILTERS.some(f=>f.value==='demo-chapter-order')).toBe(false);
});
test('Chapter deletion audits distinguish the retained unit without disclosing private child labels',()=>{
 for(const [operation,label] of [['content.draft.demo_chapter_deleted','Demo Chapter deleted'],['content.draft.demo_chapter_delete_undone','Demo Chapter deletion undone'],['content.draft.demo_chapter_delete_redone','Demo Chapter deletion redone']]){
  expect(historyOperationInfo(operation!,{changes:{chapterTitle:'Private Chapter',screens:[{title:'Private Screen',overlays:[{title:'Private Guide'}]}]}})).toEqual({type:'demo-chapter-deletion',label,summary:`${label}.`});
 }
 expect(DOCUMENT_HISTORY_FILTERS.some(item=>(item.value as string)==='demo-chapter-deletion')).toBe(false);
});
test('native Guide position audit counts render without geometry or private labels', () => {
    expect(historyOperationInfo('content.draft.edited', { changes: { guidePositions: 1 } }).summary).toBe('Guide position edited.');
    expect(historyOperationInfo('content.draft.edited', { changes: { guidePositions: 2, guideTitle: 'Private guide', point: { x: .2, y: .3 } } }).summary).toBe('2 Guide positions edited.');
});
test('Guide appearance counts render safely while legacy summaries remain readable', () => {
    expect(historyOperationInfo('content.draft.edited', { changes: { guideAppearances: 1 } }).summary).toBe('Guide appearance edited.');
    expect(historyOperationInfo('content.draft.edited', { changes: { guideAppearances: 2, guideTitle: 'Private Guide', appearance: { placement: 'left', pointerVisible: false } } }).summary).toBe('2 Guide appearances edited.');
    expect(historyOperationInfo('content.draft.edited', { changes: { guidePositions: 1 } }).summary).toBe('Guide position edited.');
});

test('Guide destination audits are readable without exposing target IDs or private URLs',()=>{
 for(const [suffix,label] of [['changed','Guide destination changed'],['undone','Guide destination change undone'],['redone','Guide destination change redone']]){
  const result=historyOperationInfo(`content.draft.demo_guide_destination_${suffix}`,{changes:{guideId:'PRIVATE_GUIDE',url:'https://private.example.test',screenId:'PRIVATE_SCREEN'}});
  expect(result.label).toBe(label);expect(result.summary).toBe(`${label}.`);expect(JSON.stringify(result)).not.toContain('PRIVATE');expect(JSON.stringify(result)).not.toContain('private.example');
 }
});


test('Demo screenshot replacement fallback labels do not expose private metadata or add Document filters', () => {
  const summary = { changes: { screenTitle: 'PRIVATE SCREEN', altText: 'PRIVATE ALT', sourceAssetId: 'PRIVATE SOURCE', replacementAssetId: 'PRIVATE IMAGE', guides: [{ body: 'PRIVATE BODY' }] } };
  for (const [operation, label] of [
    ['content.draft.demo_screen_replaced', 'Demo Screen screenshot replaced'],
    ['content.draft.demo_screen_replacement_undone', 'Demo Screen screenshot replacement undone'],
    ['content.draft.demo_screen_replacement_redone', 'Demo Screen screenshot replacement redone'],
  ]) expect(historyOperationInfo(operation!, summary)).toEqual({ type: 'demo-screen-replacement', label, summary: `${label}.` });
  expect(DOCUMENT_HISTORY_FILTERS.some(item => (item.value as string) === 'demo-screen-replacement')).toBe(false);
});

test('Document copy history names every kind and its inverses without exposing source content', () => {
  const privateMetadata = { changes: { sourceId: 'PRIVATE SOURCE', title: 'PRIVATE TITLE', altText: 'PRIVATE ALT', body: 'PRIVATE BODY' } };
  for (const [kind, name] of [['step', 'Step'], ['text', 'Text'], ['tip', 'Tip'], ['alert', 'Alert'], ['header', 'Header'], ['divider', 'Divider'], ['gif', 'GIF']]) {
    for (const [suffix, outcome] of [['duplicated', 'duplicated'], ['duplication_undone', 'duplication undone'], ['duplication_redone', 'duplication redone']]) {
      const label = `${name} ${outcome}`;
      expect(historyOperationInfo(`content.draft.${kind}_${suffix}`, privateMetadata)).toEqual({ type: 'block-duplication', label, summary: `${label}.` });
    }
  }
  expect(DOCUMENT_HISTORY_FILTERS.filter(item => (item.value as string) === 'block-duplication')).toEqual([{ value: 'block-duplication', label: 'Block duplication' }]);
});
