import { useEffect, useRef, useState } from 'react';
import { validateDemoTextNoteSave, type DemoCtaRect, type DemoDraft } from '@ossie/shared';
import type { useDraftCollaboration } from './useDraftCollaboration';

type Collaboration = ReturnType<typeof useDraftCollaboration>;
export type DemoRectangleSaveSource = Pick<Collaboration,
  'currentDraft' | 'getCover' | 'connected' | 'synced' | 'stale' |
  'reviewDemoHighlightSave' | 'changeDemoHighlightSave' |
  'reviewDemoTextNoteSave' | 'changeDemoTextNoteSave' |
  'reviewDemoCtaSave' | 'changeDemoCtaSave'>;

const equalRect = (a: DemoCtaRect, b: DemoCtaRect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
function target(draft: DemoDraft | null, id: string) {
  if (!draft) return null;
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    const overlay = screen.overlays.find(item => item.id === id);
    if (overlay && overlay.type !== 'guide' && !('cardKind' in screen)) return {
      overlay,
      source: JSON.stringify([chapter.id, screen.id, screen.assetId, screen.width, screen.height, screen.crop ?? null]),
    };
  }
  return null;
}

/** A drop is one reviewed semantic operation, never a raw shared-rectangle write.
 * Fresh non-geometry settings are copied from the review so peer prose/style survives. */
export async function saveDemoRectangle(source: DemoRectangleSaveSource, id: string,
  beforeRect: DemoCtaRect, afterRect: DemoCtaRect, stillCurrent = () => true) {
  const before = { ...beforeRect }, after = validateDemoTextNoteSave({ rect: { ...afterRect } }).rect;
  if (equalRect(before, after)) return;
  const draft = source.currentDraft(), original = target(draft?.kind === 'demo' ? draft : null, id);
  const room = source.getCover()?.roomIdentity;
  if (!stillCurrent() || !source.connected || !source.synced || source.stale || room === undefined || !original || !equalRect(original.overlay.rect, before))
    throw Error('This item changed. Select it again before moving it.');
  const assertCurrent = (reviewDraft: DemoDraft, reviewedRect: DemoCtaRect) => {
    const live = source.currentDraft(), current = target(live?.kind === 'demo' ? live : null, id), reviewed = target(reviewDraft, id);
    if (!stillCurrent() || !source.connected || !source.synced || source.stale || source.getCover()?.roomIdentity !== room || !current || !reviewed ||
      current.source !== original.source || reviewed.source !== original.source ||
      current.overlay.type !== original.overlay.type || reviewed.overlay.type !== original.overlay.type ||
      !equalRect(current.overlay.rect, before) || !equalRect(reviewedRect, before))
      throw Error('This item changed while moving. Your move was not saved; try again.');
  };
  if (original.overlay.type === 'highlight') {
    const review = await source.reviewDemoHighlightSave(id);
    assertCurrent(review.draft, review.before.rect);
    await source.changeDemoHighlightSave(id, structuredClone(review.before), { ...structuredClone(review.before), rect: after }, review.revision);
  } else if (original.overlay.type === 'text') {
    const review = await source.reviewDemoTextNoteSave(id);
    assertCurrent(review.draft, review.before.rect);
    await source.changeDemoTextNoteSave(id, structuredClone(review.before), { rect: after }, review.revision);
  } else {
    const review = await source.reviewDemoCtaSave(id);
    assertCurrent(review.draft, review.before.rect);
    await source.changeDemoCtaSave(id, structuredClone(review.before), { ...structuredClone(review.before), rect: after }, review.revision);
  }
}

export function useDemoRectangleSave({ collaboration, scopeKey }: {
  collaboration: DemoRectangleSaveSource; scopeKey: string;
}) {
  const latest = useRef({ collaboration, scopeKey }); latest.current = { collaboration, scopeKey };
  const epoch = useRef(0), active = useRef(true), pending = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; epoch.current++; };
  }, [scopeKey]);
  async function save(id: string, before: DemoCtaRect, after: DemoCtaRect) {
    if (pending.current) throw Error('Wait for the current move to save.');
    const context = latest.current, started = epoch.current;
    const current = () => active.current && epoch.current === started && latest.current.scopeKey === context.scopeKey && latest.current.collaboration.connected && latest.current.collaboration.synced && !latest.current.collaboration.stale;
    pending.current = true; setBusy(true); setError('');
    try {
      await saveDemoRectangle(context.collaboration, id, before, after, current);
    } catch (reason) {
      if (current()) setError(reason instanceof Error ? reason.message : 'The move could not be saved.');
      throw reason;
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }
  return { save, busy, error };
}
