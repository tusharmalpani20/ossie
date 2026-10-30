import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { createId } from './index';
import type { DemoCta, DemoDraft, DemoGuide, DemoScreenshotScreen } from './draft-types';
import { demoPublicationReadiness } from './demo-publication-readiness';

function seed(assets = [createId(), createId()]) {
  return buildCaptureDraft('demo', 'Research tour', '', assets.map((assetId, index) => ({
    assetId, width: 800, height: 600, instruction: `Action ${index + 1}`,
    altText: 'Research workspace with a visible reference list', sourceUrl: null, click: { x: .25, y: .5 },
  })));
}
function demo(): DemoDraft { const source = seed().canonical; if (source.kind !== 'demo') throw Error('Expected Demo'); return source; }
function first(source: DemoDraft): DemoScreenshotScreen { const screen=source.chapters[0]!.screens[0]!;if('cardKind' in screen)throw Error('Expected screenshot');return screen; }
function guide(source: DemoDraft): DemoGuide { return requireGuide(first(source).overlays[0]!); }

test('tiny crop extents and extreme aspect ratios name only the exact unsafe projection without rewriting source',()=>{
 for(const crop of [{x:0,y:0,width:1e-14,height:1},{x:0,y:0,width:1,height:1e-14}]){
  const source=demo(),screen=first(source);screen.crop=crop;guide(source).point={x:crop.width/2,y:crop.height/2};
  const before=JSON.stringify(source),location={field:'crop' as const,chapterId:source.chapters[0]!.id,screenId:screen.id};
  expect(demoPublicationReadiness(source).issues).toEqual([{code:'presentation-unavailable',location}]);
  expect(demoPublicationReadiness(source).ready).toBe(false);expect(JSON.stringify(source)).toBe(before);
 }
});

test('visible strict decode counts every Chapter/Screen/Guide and sorted distinct original IDs without rewriting crop', () => {
  const a = createId(), z = createId(), doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed([z, a, z]).state);
    const screens = doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;
    const crop = { x: .1, y: .2, width: .7, height: .6 };
    [...screens.values()][0]!.set('crop', crop);
    const before = Y.encodeStateAsUpdate(doc), source = decodeDraft(before);
    if (source.kind !== 'demo') throw Error('Expected Demo');
    const literal = JSON.stringify(source), result = demoPublicationReadiness(source);
    expect(result).toEqual({ ready: true, issues: [], counts: { chapterCount: 1, screenCount: 3, overlayCount: 3, mediaCount: 2 }, assetIds: [a, z].sort() });
    expect(first(source).crop).toEqual(crop);
    expect(JSON.stringify(source)).toBe(literal);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    result.assetIds.length = 0;
    expect(first(source).assetId).toBe(z);
  } finally { doc.destroy(); }
});

test('whitespace title, Screen alt and Guide labels block with exact independently named repair locations', () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, seed().state);
  const root = doc.getMap('draft'), screen = [...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!, overlay = [...(root.get('overlays') as Y.Map<Y.Map<unknown>>).values()][0]!;
  for (const [owner, field, value] of [[screen, 'altText', '\u00a0 '], [overlay, 'title', ' \n'], [overlay, 'accessibleText', '\t']] as const) {
    const label = owner.get(field) as Y.Text; label.delete(0, label.length); label.insert(0, value);
  }
  const before = Y.encodeStateAsUpdate(doc);
  // Strict native decoding already rejects these labels. Readiness still names
  // exact repair fields when a caller reviews an incomplete typed candidate.
  expect(() => decodeDraft(before)).toThrow();
  const source = demo(); source.title = ' \t\n'; first(source).altText = '\u00a0 ';
  guide(source).title = ' \n'; guide(source).accessibleText = '\t';
  const chapterId = source.chapters[0]!.id, screenId = first(source).id, overlayId = guide(source).id;
  expect(demoPublicationReadiness(source).issues).toEqual([
    { code: 'title-required', location: { field: 'title' } },
    { code: 'screen-alt-required', location: { field: 'altText', chapterId, screenId } },
    { code: 'guide-title-required', location: { field: 'title', chapterId, screenId, overlayId } },
    { code: 'guide-accessible-text-required', location: { field: 'accessibleText', chapterId, screenId, overlayId } },
  ]);
  expect(demoPublicationReadiness(source).ready).toBe(false);
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before); doc.destroy();
});

test('empty unreferenced middle Chapter is allowed; leading empty Chapter blocks the exact start', () => {
  const source = demo(), chapterId = createId();
  source.chapters.splice(1, 0, { id: chapterId, title: 'Unused Chapter', screens: [] });
  expect(demoPublicationReadiness(source).ready).toBe(true);
  source.chapters.unshift({ id: createId(), title: 'Empty start', screens: [] });
  expect(demoPublicationReadiness(source).issues).toEqual([
    { code: 'missing-start', location: { field: 'chapters', chapterId: source.chapters[0]!.id, screenId: null, overlayId: null } },
  ]);
});

test('broken destinations on even unreachable Guides retain exact Guide and destination repair fields', () => {
  const emptyChapterId = createId();
  for (const [destination, code] of [
    [{ type: 'screen', screenId: createId() }, 'missing-screen'],
    [{ type: 'chapter', chapterId: createId() }, 'missing-chapter'],
    [{ type: 'chapter', chapterId: emptyChapterId }, 'empty-chapter'],
    [{ type: 'next' }, 'terminal-next'],
  ] as const) {
    const source = demo(), chapterId = source.chapters[0]!.id, screen = source.chapters[0]!.screens[1]!;
    guide(source).destination = { type: 'finish' };
    source.chapters.push({ id: emptyChapterId, title: 'Empty', screens: [] });
    requireGuide(screen.overlays[0]!).destination = destination;
    expect(demoPublicationReadiness(source).issues).toEqual([{ code, location: { field: 'destination', chapterId, screenId: screen.id, overlayId: requireGuide(screen.overlays[0]!).id } }]);
  }
});

test('cycle with a reachable Finish is allowed, but external-only paths and inaccessible Finish cannot qualify', () => {
  const source = demo(), second = source.chapters[0]!.screens[1]!;
  if ('cardKind' in second) throw Error('Expected screenshot');
  requireGuide(second.overlays[0]!).destination = { type: 'screen', screenId: first(source).id };
  second.overlays.push({ ...structuredClone(requireGuide(second.overlays[0]!)), id: createId(), destination: { type: 'finish' } });
  expect(demoPublicationReadiness(source).ready).toBe(true);
  guide(source).destination = { type: 'url', url: 'https://example.test/reference' };
  expect(demoPublicationReadiness(source).issues).toEqual([{ code: 'no-reachable-finish', location: { field: 'destination', chapterId: source.chapters[0]!.id, screenId: first(source).id, overlayId: null } }]);
  first(source).overlays = [];
  expect(demoPublicationReadiness(source).ready).toBe(false);
});

test('hidden retained Screen and Guide original IDs are excluded through real visible decode without native/history mutation', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed().state);
    const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    const order = [...chapters.values()][0]!.get('screenOrder') as Y.Array<string>, hiddenId = order.get(1)!;
    const hidden = screens.get(hiddenId)!;
    hidden.set('deleted', true); order.delete(1, 1);
    const before = Y.encodeStateAsUpdate(doc), visible = decodeDraft(before);
    if (visible.kind !== 'demo') throw Error('Expected Demo');
    const result = demoPublicationReadiness(visible);
    expect(result.counts).toEqual({ chapterCount: 1, screenCount: 1, overlayCount: 1, mediaCount: 1 });
    expect(result.assetIds).toEqual([first(visible).assetId]);
    expect(result.assetIds).not.toContain(hidden.get('assetId'));
    expect(result.issues.map(issue => issue.code)).toEqual(['terminal-next', 'no-reachable-finish']);
    expect(screens.size).toBe(2);
    expect((root.get('overlays') as Y.Map<unknown>).size).toBe(2);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});


test('crop excludes each literal Guide target with its exact repair location and leaves source bytes untouched', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed().state);
    const root = doc.getMap('draft');
    const screen = [...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!;
    screen.set('crop', { x: .25, y: .25, width: .5, height: .5 });
    const native = Y.encodeStateAsUpdate(doc);
    const source = decodeDraft(native) as DemoDraft;
    const target = guide(source);
    for (const point of [{x:.249,y:.5},{x:.751,y:.5},{x:.5,y:.249},{x:.5,y:.751}]) {
      target.point = point;
      const before = JSON.stringify(source);
      expect(demoPublicationReadiness(source).issues).toEqual([{code:'guide-outside-crop',location:{field:'point',chapterId:source.chapters[0]!.id,screenId:first(source).id,overlayId:target.id}}]);
      expect(demoPublicationReadiness(source).ready).toBe(false);
      expect(JSON.stringify(source)).toBe(before);
    }
    for (const point of [{x:.25,y:.25},{x:.75,y:.75},{x:.25,y:.75},{x:.75,y:.25},{x:.5,y:.5}]) {
      target.point = point;
      expect(demoPublicationReadiness(source).ready).toBe(true);
    }
    delete first(source).crop; target.point = {x:0,y:1};
    expect(demoPublicationReadiness(source).ready).toBe(true);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(native);
  } finally { doc.destroy(); }
});

function croppedCta(rect:DemoCta['rect']) {
  const source=seed([createId()]).canonical as DemoDraft, screen=first(source);
  screen.crop={x:.25,y:.25,width:.5,height:.5};
  const cta:DemoCta={id:createId(),type:'cta',title:'Finish tour',accessibleText:'Finish tour',style:'primary',trigger:'click',enabled:true,destination:{type:'finish'},rect};
  screen.overlays=[cta];
  return {source,screen,cta};
}
for(const [name,rect,ready] of [
  ['excluded',{x:.8,y:.4,width:.1,height:.1},false],
  ['edge-only',{x:.75,y:.4,width:.1,height:.1},false],
  ['partly visible',{x:.7,y:.4,width:.1,height:.1},true],
] as const) test(`${name} sole Finish CTA contributes only its playable route to readiness`,()=>{
  const {source,screen}=croppedCta(rect), before=JSON.stringify(source);
  expect(demoPublicationReadiness(source).issues).toEqual(ready?[]:[{code:'no-reachable-finish',location:{field:'destination',chapterId:source.chapters[0]!.id,screenId:screen.id,overlayId:null}}]);
  expect(demoPublicationReadiness(source).ready).toBe(ready);
  expect(demoPublicationReadiness(source).counts.overlayCount).toBe(1);
  expect(JSON.stringify(source)).toBe(before);
  delete screen.crop;
  expect(demoPublicationReadiness(source).ready).toBe(true);
});
test('an excluded CTA cannot connect the start to another Screen whose Finish is otherwise unreachable',()=>{
  const source=demo(), screen=first(source), second=source.chapters[0]!.screens[1]!;
  screen.crop={x:.25,y:.25,width:.5,height:.5};
  screen.overlays=[{...croppedCta({x:.8,y:.4,width:.1,height:.1}).cta,destination:{type:'screen',screenId:second.id}}];
  const before=JSON.stringify(source);
  expect(demoPublicationReadiness(source).issues).toEqual([{code:'no-reachable-finish',location:{field:'destination',chapterId:source.chapters[0]!.id,screenId:screen.id,overlayId:null}}]);
  expect(JSON.stringify(source)).toBe(before);
});
test('a separate visible Finish permits an excluded CTA without a rectangle-only Publish failure',()=>{
  const {source,screen,cta}=croppedCta({x:.8,y:.4,width:.1,height:.1});
  screen.overlays.push({...cta,id:createId(),rect:{x:.3,y:.4,width:.1,height:.1}});
  const before=JSON.stringify(source);
  expect(demoPublicationReadiness(source).issues).toEqual([]);
  expect(demoPublicationReadiness(source).ready).toBe(true);
  expect(JSON.stringify(source)).toBe(before);
});
for(const [destination,code] of [
  [{type:'screen',screenId:createId()},'missing-screen'],
  [{type:'next'},'terminal-next'],
] as const) test(`an excluded CTA still names its retained ${code} destination despite another playable Finish`,()=>{
  const {source,screen,cta}=croppedCta({x:.8,y:.4,width:.1,height:.1});
  cta.destination=destination;
  screen.overlays.push({...cta,id:createId(),destination:{type:'finish'},rect:{x:.3,y:.4,width:.1,height:.1}});
  const before=JSON.stringify(source);
  expect(demoPublicationReadiness(source).issues).toEqual([{code,location:{field:'destination',chapterId:source.chapters[0]!.id,screenId:screen.id,overlayId:cta.id}}]);
  expect(JSON.stringify(source)).toBe(before);
});


test('publication defers dependent Finish guidance for one or many empty Chapters while retaining the exact start blocker', () => {
  for (const count of [1, 3]) {
    const source = buildBlankDraft('demo', 'Empty tour', '').canonical as DemoDraft;
    for (let i = 1; i < count; i++) source.chapters.push({ id: createId(), title: `Empty ${i}`, screens: [] });
    const before = JSON.stringify(source), result = demoPublicationReadiness(source);
    expect(result.issues).toEqual([{ code: 'missing-start', location: { field: 'chapters', chapterId: source.chapters[0]!.id, screenId: null, overlayId: null } }]);
    expect(result.ready).toBe(false);
    expect(result.counts.screenCount).toBe(0);
    expect(JSON.stringify(source)).toBe(before);
  }
});

test('a missing start defers only Finish guidance and retains independently broken destinations on later Screens', () => {
  const source = demo(), missing = createId(), later = source.chapters[0]!.screens[1]!;
  requireGuide(later.overlays[0]!).destination = { type: 'screen', screenId: missing };
  source.chapters.unshift({ id: createId(), title: 'Empty start', screens: [] });
  const before = JSON.stringify(source), result = demoPublicationReadiness(source);
  expect(result.issues).toEqual([
    { code: 'missing-start', location: { field: 'chapters', chapterId: source.chapters[0]!.id, screenId: null, overlayId: null } },
    { code: 'missing-screen', location: { field: 'destination', chapterId: source.chapters[1]!.id, screenId: later.id, overlayId: later.overlays[0]!.id } },
  ]);
  expect(result.ready).toBe(false);
  expect(JSON.stringify(source)).toBe(before);
});
