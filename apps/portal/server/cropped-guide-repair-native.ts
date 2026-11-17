import { expect } from 'bun:test';
import { decodeDraft, type DemoDraft } from '@ossie/shared';

type Row = Record<string, unknown>;
export interface CropRepairPin {
  content: (Row & { revision: number })[];
  draft: (Row & { encoded_state: Uint8Array; revision: number })[];
  history: Row[];
  audit: Row[];
  references: Row[];
  media: Row[];
  original: Uint8Array;
  publications: Row[];
  links: Row[];
  visits: Row[];
  events: Row[];
}
interface Ports<T extends CropRepairPin> {
  id: string;
  actorId: string;
  session: string;
  pin(): Promise<T>;
  browser(...args: string[]): Promise<string>;
  evaluate(code: string): Promise<any>;
  click(name: string): Promise<void>;
  fill(label: string, value: string): Promise<void>;
  openScreen(id: string, width: number): Promise<void>;
  closeDetails(): Promise<void>;
  waitRevision(id: string, revision: number): Promise<void>;
  request(path: string, body?: object): Promise<{ status: number; data: any }>;
}
function canonical(pin: CropRepairPin): DemoDraft {
  const draft = decodeDraft(new Uint8Array(pin.draft[0]!.encoded_state));
  if (draft.kind !== 'demo') throw Error('Expected cropped Demo');
  return draft;
}
function immutable(before: CropRepairPin, after: CropRepairPin) {
  for (const key of ['media', 'original', 'publications', 'links', 'visits', 'events'] as const)
    expect(after[key]).toEqual(before[key]);
}
function transition(before: CropRepairPin, after: CropRepairPin, expected: DemoDraft, actor: string) {
  expect(canonical(after)).toEqual(expected);
  expect(after.content[0]!.revision).toBe(before.content[0]!.revision + 1);
  expect(after.draft[0]!.revision).toBe(before.draft[0]!.revision + 1);
  const { revision: oldRevision, updated_at: oldUpdated, ...oldContent } = before.content[0]!;
  const { revision: newRevision, updated_at: newUpdated, ...newContent } = after.content[0]!;
  expect(newContent).toEqual(oldContent);
  const { encoded_state: oldState, projection: oldProjection, revision: oldDraftRevision, ...oldDraft } = before.draft[0]!;
  const { encoded_state: newState, projection: newProjection, revision: newDraftRevision, ...newDraft } = after.draft[0]!;
  expect(newDraft).toEqual(oldDraft);
  expect(after.history.slice(0, before.history.length)).toEqual(before.history);
  expect(after.history).toHaveLength(before.history.length + 1);
  expect(after.audit.slice(0, before.audit.length)).toEqual(before.audit);
  expect(after.audit).toHaveLength(before.audit.length + 1);
  const history = after.history.at(-1)!;
  const audit = after.audit.find(row => row.id === history.audit_event_id)!;
  expect(history.actor_id).toBe(actor);
  expect(audit).toMatchObject({ actor_id: actor, operation: 'content.draft.edited', summary: { changes: { guidePositions: 1 } } });
  expect(after.references).toHaveLength(before.references.length + 1);
  for (const row of before.references) expect(after.references).toContainEqual(row);
  const added = after.references.filter(row => !before.references.some(old => old.reference_kind === row.reference_kind && old.reference_id === row.reference_id));
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({ reference_kind: 'history', reference_id: history.id });
  immutable(before, after);
}

/** Actual App repair/save/history; Crop authoring and cropped playback remain excluded. */
export async function croppedGuideRepairJourney<T extends CropRepairPin>(p: Ports<T>) {
  const before = await p.pin(), original = canonical(before);
  const screen = original.chapters[0]!.screens[0]!;
  if ('cardKind' in screen) throw Error('Expected screenshot Screen');
  const guide = screen.overlays[0]!;
  if (guide.type !== 'guide') throw Error('Expected captured Guide');
  expect(guide.point).toEqual({ x: .2, y: .3 });
  expect(screen.crop).toEqual({ x: .4, y: .4, width: .5, height: .5 });
  const initial = await p.request(`/api/contents/${p.id}/publication-review`);
  expect(initial.status).toBe(200);
  expect(initial.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'guide-outside-crop' })]));
  for (const width of [390, 320]) {
    await p.openScreen(p.id, width);
    // Closing the inspector removes its role before its overlay finishes exiting.
    await p.browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&!document.getAnimations().some(a=>a.effect?.getComputedTiming().iterations!==Infinity&&(a.playState==='running'||a.pending))");
    await p.browser('scroll', 'up', '10000'); await p.click('Publish');
    await p.browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.getAttribute('aria-label')?.startsWith('Fix Guide position:')&&!button.disabled)", '--timeout', '5000');
    const line = (await p.browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Fix Guide position:'));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Actual cropped Guide publication issue is unavailable');
    await p.browser('click', `@${ref}`);
    await p.browser('wait', '--fn', "!document.querySelector('.document-publication-dialog[role=dialog]')", '--timeout', '5000');
    await p.browser('wait','--fn',"document.activeElement?.id==='demo-guide-point-repair'&&!!document.activeElement.closest('[role=dialog]')",'--timeout','5000');
    const focus = await p.evaluate(`(() => {
      const target=document.getElementById('demo-guide-point-repair'),rect=target?.getBoundingClientRect(),dialog=target?.closest('[role=dialog]');
      return {available:!!target&&!target.disabled&&!target.closest('[inert]')&&!!rect&&rect.width>0&&rect.height>0&&rect.top>=0&&rect.bottom<=innerHeight&&rect.left>=0&&rect.right<=innerWidth,
        focused:target===document.activeElement,insideSettings:!!dialog&&dialog.textContent.includes('Guide settings'),
        hit:!!target&&!!rect&&target.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),
        numericPositionFields:!!dialog?.querySelector('#demo-guide-x,#demo-guide-y'),rect:rect?.toJSON()};
    })()`);
    await Bun.write(`/tmp/${p.session}-publication165-${width}-focus.json`, JSON.stringify(focus, null, 2));
    // Publication Fix opens the stage-based repair control without changing
    // the crop or making an excluded original target appear inside it.
    expect(focus).toMatchObject({available:true,focused:true,insideSettings:true,hit:true,numericPositionFields:false});
    expect(await p.pin()).toEqual(before);
    await p.browser('screenshot', `/tmp/${p.session}-publication165-${width}-fix.png`);
    if (width === 390) {
      await p.click('Choose new Guide position');
      await p.browser('wait','--fn',"!document.querySelector('[role=dialog]')&&document.activeElement?.getAttribute('aria-label')==='Choose new Guide position'");
      expect(await p.pin()).toEqual(before);
      await p.browser('press','Escape');
      await p.browser('wait','--fn',"document.activeElement?.id==='demo-guide-point-repair'&&!!document.activeElement.closest('[role=dialog]')");
      expect(await p.pin()).toEqual(before);
      await p.closeDetails();
    }
  }
  // Retain the actor's Undo session and choose the replacement directly on
  // the cropped screenshot. Entering repair mode alone makes no saved write.
  expect(await p.evaluate('innerWidth')).toBe(320);
  await p.click('Choose new Guide position');
  await p.browser('wait','--fn',"!document.querySelector('[role=dialog]')&&document.activeElement?.getAttribute('aria-label')==='Choose new Guide position'");
  expect(await p.pin()).toEqual(before);
  const localReview=await p.request(`/api/contents/${p.id}/publication-review`);
  expect(localReview.status).toBe(200);
  expect(localReview.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({code:'guide-outside-crop'})]));
  expect(await p.pin()).toEqual(before);
  await p.browser('scrollintoview','.demo-screen-image');
  const bounds=await p.evaluate(`(() => {const image=document.querySelector('.demo-screen-image img').getBoundingClientRect(),viewport=document.querySelector('.demo-screen-image').getBoundingClientRect();return {image:image.toJSON(),viewport:viewport.toJSON()};})()`);
  // These source fractions are independently within the fixture's 40–90% crop.
  // CSS rounds element dimensions independently; object-fit contains the original
  // bitmap inside that box. Derive its painted bounds from the fixture dimensions.
  const scale=Math.min(bounds.image.width/screen.width,bounds.image.height/screen.height);
  const painted={width:screen.width*scale,height:screen.height*scale,left:bounds.image.left+(bounds.image.width-screen.width*scale)/2,top:bounds.image.top+(bounds.image.height-screen.height*scale)/2};
  const pointer={x:Math.round(painted.left+painted.width*.6),y:Math.round(painted.top+painted.height*.7)};
  expect(pointer.x>=bounds.viewport.left&&pointer.x<=bounds.viewport.right&&pointer.y>=bounds.viewport.top&&pointer.y<=bounds.viewport.bottom).toBe(true);
  const expectedPoint={x:(pointer.x-painted.left)/painted.width,y:(pointer.y-painted.top)/painted.height};
  await p.browser('mouse','move',String(pointer.x),String(pointer.y));await p.browser('mouse','down');await p.browser('mouse','up');
  await p.waitRevision(p.id, before.content[0]!.revision + 1);
  await p.browser('wait','--fn',"!!document.querySelector('[role=dialog] #demo-guide-point-repair')");
  const corrected = structuredClone(original);
  const correctedGuide = corrected.chapters[0]!.screens[0]!.overlays[0]!;
  if (correctedGuide.type !== 'guide') throw Error('Expected same Guide');
  correctedGuide.point={...expectedPoint};
  const saved = await p.pin(); transition(before, saved, corrected, p.actorId);
  const review = await p.request(`/api/contents/${p.id}/publication-review`);
  expect(review.status).toBe(200);
  expect(review.data.readiness.ready).toBe(true);expect(review.data.readiness.issues).toEqual([]);
  // The corrected crop is ready. Keep this read-only checkpoint separate from
  // Undo/Redo history; publication success is proved by the public Crop journey.
  expect(await p.pin()).toEqual(saved);
  await p.browser('screenshot', `/tmp/${p.session}-publication165-320-applied.png`);
  await p.closeDetails(); await p.browser('set', 'viewport', '1280', '800');
  await p.browser('scroll', 'up', '10000'); await p.click('Undo');
  await p.waitRevision(p.id, saved.content[0]!.revision + 1);
  const undone = await p.pin(); transition(saved, undone, original, p.actorId);
  const undoReview = await p.request(`/api/contents/${p.id}/publication-review`);
  expect(undoReview.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'guide-outside-crop' })]));
  await p.browser('screenshot', `/tmp/${p.session}-publication165-1280-undo.png`);
  await p.click('Redo'); await p.waitRevision(p.id, undone.content[0]!.revision + 1);
  const redone = await p.pin(); transition(undone, redone, corrected, p.actorId);
  const redoReview=await p.request(`/api/contents/${p.id}/publication-review`);expect(redoReview.data.readiness.ready).toBe(true);expect(redoReview.data.readiness.issues).toEqual([]);
  await p.browser('screenshot', `/tmp/${p.session}-publication165-1280-redo.png`);
  await Bun.write(`/tmp/${p.session}-publication165-proof.json`, JSON.stringify({ id: p.id, originalPoint: guide.point, expectedPoint, correctedPoint: correctedGuide.point, correction:'choose an in-crop point on the retained screenshot', revisions: [before, saved, undone, redone].map(pin => pin.content[0]!.revision), sourceRelative: true, cropUiAndPlayback: false }, null, 2));
  return {...expectedPoint};
}
