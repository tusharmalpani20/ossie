import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, decodeDraft, type DemoHighlight, type DemoCta, type DemoTextNote } from '@ossie/shared';
import { requireScreenshot } from './test-demo-screenshot';
import { saveDemoRectangle, type DemoRectangleSaveSource } from './useDemoRectangleSave';

function fixture(type: 'highlight' | 'text' | 'cta') {
  const draft = decodeDraft(buildCaptureDraft('demo', 'Review', '', [{ assetId: createId(), width: 1200, height: 750, instruction: 'Open orders', altText: 'Orders', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
  if (draft.kind !== 'demo') throw Error();
  const screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
  const rect = { x: .1, y: .2, width: .3, height: .4 };
  const common = { id: createId(), rect, title: 'Original', enabled: true as const };
  const overlay: DemoHighlight | DemoTextNote | DemoCta = type === 'highlight'
    ? { ...common, type, tooltip: 'Context', style: 'outline', intensity: 'medium', color: 'highlight' }
    : type === 'text' ? { ...common, type, body: { type: 'doc', content: [] } }
      : { ...common, type, accessibleText: 'Go', trigger: 'click', style: 'primary', destination: { type: 'finish' } };
  screen.overlays.push(overlay);
  let room = 1, retired = false;
  const calls: unknown[][] = [];
  let mutateReview = (_review: { draft: typeof draft; before: { rect: typeof rect } }) => {};
  const review = async () => {
    const before = overlay.type === 'highlight' ? { title: overlay.title, tooltip: overlay.tooltip, rect: { ...rect }, style: overlay.style, intensity: overlay.intensity, color: overlay.color }
      : overlay.type === 'cta' ? { rect: { ...rect }, style: overlay.style, destination: overlay.destination }
        : { rect: { ...rect } };
    const result = { draft: structuredClone(draft), before, revision: 7 };
    mutateReview(result);
    return result;
  };
  // Only the review and mutation boundary are modeled. The adapter itself must
  // compare live geometry and forward the exact server review and revision.
  const source = {
    currentDraft: () => draft,
    getCover: () => ({ roomIdentity: room }), connected: true, synced: true, stale: false,
    reviewDemoHighlightSave: review, reviewDemoTextNoteSave: review, reviewDemoCtaSave: review,
    changeDemoHighlightSave: async (...args: unknown[]) => { calls.push(args); },
    changeDemoTextNoteSave: async (...args: unknown[]) => { calls.push(args); },
    changeDemoCtaSave: async (...args: unknown[]) => { calls.push(args); },
  } as unknown as DemoRectangleSaveSource;
  return { source, overlay, screen, rect, calls, after: { ...rect, x: .2 },
    reviewWith(fn: typeof mutateReview) { mutateReview = fn; }, replaceRoom() { room++; },
    retire() { retired = true; }, stillCurrent: () => !retired };
}

test.each(['highlight', 'text', 'cta'] as const)('direct %s move forwards one semantic save with exact revision', async type => {
  const f = fixture(type);
  await saveDemoRectangle(f.source, f.overlay.id, f.rect, f.after);
  expect(f.calls).toHaveLength(1);
  expect(f.calls[0]![0]).toBe(f.overlay.id);
  expect(f.calls[0]![1]).toMatchObject({ rect: f.rect });
  expect(f.calls[0]![2]).toMatchObject({ rect: f.after });
  expect(f.calls[0]![3]).toBe(7);
});

test('peer geometry change during review refuses a drop without submitting a mutation', async () => {
  const f = fixture('highlight');
  f.reviewWith(() => { f.overlay.rect = { ...f.rect, y: .3 }; });
  await expect(saveDemoRectangle(f.source, f.overlay.id, f.rect, f.after)).rejects.toThrow('changed while moving');
  expect(f.calls).toHaveLength(0);
});

test('fresh peer settings survive a geometry-only drop', async () => {
  const f = fixture('highlight');
  f.reviewWith(review => { Object.assign(review.before, { title: 'Peer title', tooltip: 'Peer explanation', color: 'warning' }); });
  await saveDemoRectangle(f.source, f.overlay.id, f.rect, f.after);
  expect(f.calls[0]![2]).toMatchObject({ rect: f.after, title: 'Peer title', tooltip: 'Peer explanation', color: 'warning' });
});

test.each(['room', 'image', 'retired', 'server-rectangle'] as const)('%s replacement during review refuses a drop', async kind => {
  const f = fixture('text');
  f.reviewWith(review => {
    if (kind === 'room') f.replaceRoom();
    else if (kind === 'image') f.screen.assetId = createId();
    else if (kind === 'retired') f.retire();
    else review.before.rect = { ...f.rect, x: .4 };
  });
  await expect(saveDemoRectangle(f.source, f.overlay.id, f.rect, f.after, f.stillCurrent)).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});

test('an unchanged click does not review or save', async () => {
  const f = fixture('cta'); f.reviewWith(() => { throw Error('Should not review'); });
  await saveDemoRectangle(f.source, f.overlay.id, f.rect, { ...f.rect });
  expect(f.calls).toHaveLength(0);
});


test('a failed mutation is surfaced without automatically resubmitting', async () => {
  const f = fixture('highlight');
  let attempts = 0;
  f.source.changeDemoHighlightSave = async () => { attempts++; throw Error('Save not confirmed'); };
  await expect(saveDemoRectangle(f.source, f.overlay.id, f.rect, f.after)).rejects.toThrow('Save not confirmed');
  expect(attempts).toBe(1);
});
