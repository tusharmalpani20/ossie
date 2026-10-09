import { expect } from 'bun:test';
import { createHash } from 'node:crypto';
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
    await p.browser('scroll', 'up', '10000'); await p.click('Review & publish');
    await p.browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Fix Guide position'&&!button.disabled)");
    const line = (await p.browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Fix Guide position:'));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Actual cropped Guide publication issue is unavailable');
    await p.browser('click', `@${ref}`);
    await p.browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement?.id==='demo-guide-x'");
    const focus = await p.evaluate("(()=>{const target=document.activeElement,rect=target.getBoundingClientRect(),inner=target.closest('.document-editor-inspector-fields').getBoundingClientRect();return {id:target.id,disabled:target.disabled,rect:rect.toJSON(),inner:inner.toJSON()}})()");
    expect(focus.disabled).toBe(false);
    expect(focus.rect.top >= focus.inner.top && focus.rect.bottom <= focus.inner.bottom && focus.rect.left >= 0 && focus.rect.right <= width).toBe(true);
    expect(await p.pin()).toEqual(before);
    await Bun.write(`/tmp/${p.session}-publication165-${width}-focus.json`, JSON.stringify(focus, null, 2));
    await p.browser('screenshot', `/tmp/${p.session}-publication165-${width}-fix.png`);
    if (width === 390) await p.closeDetails();
  }
  // Continue the final editor: reloading would discard the actor's in-memory Undo.
  await p.fill('X position (%)', '60'); await p.fill('Y position (%)', '70');
  await p.click('Apply position'); await p.waitRevision(p.id, before.content[0]!.revision + 1);
  const corrected = structuredClone(original);
  const correctedGuide = corrected.chapters[0]!.screens[0]!.overlays[0]!;
  if (correctedGuide.type !== 'guide') throw Error('Expected same Guide');
  correctedGuide.point = { x: .6, y: .7 };
  const saved = await p.pin(); transition(before, saved, corrected, p.actorId);
  const review = await p.request(`/api/contents/${p.id}/publication-review`);
  expect(review.status).toBe(200);
  expect(review.data.readiness.issues.map((issue: { code: string }) => issue.code)).toEqual(['presentation-unavailable']);
  const refused = await p.request(`/api/contents/${p.id}/publication-operations/${crypto.randomUUID()}`, {
    generation: review.data.content.generation, revision: saved.content[0]!.revision,
    draftDigest: createHash('sha256').update(JSON.stringify(corrected)).digest('hex'),
  });
  expect(refused.status).toBe(422); expect(await p.pin()).toEqual(saved);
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
  expect((await p.request(`/api/contents/${p.id}/publication-review`)).data.readiness.issues.map((issue: { code: string }) => issue.code)).toEqual(['presentation-unavailable']);
  await p.browser('screenshot', `/tmp/${p.session}-publication165-1280-redo.png`);
  await Bun.write(`/tmp/${p.session}-publication165-proof.json`, JSON.stringify({ id: p.id, originalPoint: guide.point, correctedPoint: correctedGuide.point, revisions: [before, saved, undone, redone].map(pin => pin.content[0]!.revision), sourceRelative: true, cropUiAndPlayback: false }, null, 2));
}
