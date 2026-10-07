import { useEffect, useRef, useState } from 'react';
import type { DemoDraft, DemoPublication, DemoPublicationReviewIssue, Draft } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { api, ApiError } from './api';
import { contentError, type ContentReceipt } from './content-types';
import { DemoPublicationDialog } from './DemoPublicationDialog';
import { DemoShareDialog } from './DemoShareDialog';
import { PrivateDemoReader } from './PrivateDemoReader';
import { readPrivateDemoPublication } from './private-demo-publication';
import { useDemoPublication } from './useDemoPublication';

type Inputs = {
  actorUserId: string; contentId: string; projectId: string; generation: number;
  draft: DemoDraft | null; connected: boolean;
  savedSafe(): boolean; currentDraft(): Draft | null;
  onAccessLost(): void; onSelect(id: string): void; boundary(): void;
  onNotice(message: string): void;
};
type Snapshot = {
  identity: string; draft: DemoDraft; context: 'review' | 'publication'; publication?: DemoPublication;
};

/** The editor stays mounted so reading never replaces its collaboration or Undo runtime. */
export function useDemoPublicationFlow(inputs: Inputs) {
  const identity = `${inputs.actorUserId}:${inputs.contentId}:${inputs.projectId}`;
  const callbacks = useRef(inputs); callbacks.current = inputs;
  const [online, setOnline] = useState(() => navigator.onLine);
  const [opened, setOpened] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [sharing, setSharing] = useState<{ identity: string; publication?: DemoPublication } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState({ identity, message: '' });
  const trigger = useRef<HTMLButtonElement>(null);
  const alive = useRef(false), sequence = useRef(0), activeRead = useRef<AbortController | null>(null);
  const publication = useDemoPublication({ ...inputs, online, canRead: true });
  const belongs = (owner: string) => alive.current && owner ===
    `${callbacks.current.actorUserId}:${callbacks.current.contentId}:${callbacks.current.projectId}`;
  useEffect(() => {
    alive.current = true;
    setOpened(null); setSnapshot(null); setReading(null); setSharing(null); setError({ identity, message: '' });
    const network = () => setOnline(navigator.onLine);
    window.addEventListener('online', network); window.addEventListener('offline', network);
    return () => {
      alive.current = false; sequence.current++; activeRead.current?.abort(); activeRead.current = null;
      window.removeEventListener('online', network); window.removeEventListener('offline', network);
    };
  }, [identity]);
  function loseAccess(owner: string) {
    if (!belongs(owner)) return;
    sequence.current++; activeRead.current?.abort(); activeRead.current = null;
    setSnapshot(null); setOpened(null); setReading(null); setSharing(null); setError({ identity: owner, message: '' });
    callbacks.current.onAccessLost();
  }
  async function review() {
    if (!belongs(identity)) return;
    callbacks.current.boundary(); setError({ identity, message: '' }); setOpened(identity);
    await publication.review();
  }
  function preview() {
    const reviewed = publication.view.review;
    if (!belongs(identity) || !reviewed || publication.blocked || reading === identity) return;
    callbacks.current.boundary(); setError({ identity, message: '' }); setOpened(null);
    setSnapshot({ identity, draft: structuredClone(reviewed.draft), context: 'review' });
  }
  function fix(issue: DemoPublicationReviewIssue) {
    if (!belongs(identity) || publication.blocked) return;
    const generation = inputs.generation;
    setOpened(null);
    const location = issue.location;
    const overlayId = 'overlayId' in location ? location.overlayId : null;
    const screenId = 'screenId' in location ? location.screenId : null;
    const chapterId = 'chapterId' in location ? location.chapterId : null;
    callbacks.current.onSelect(overlayId ?? screenId ?? chapterId ?? 'draft');
    if (location.field === 'crop') callbacks.current.onNotice(
      'This Screen retains its crop. Cropped publication playback is unavailable; the crop has not been changed.');
    // Selection mounts the exact inspector before focus leaves the review sheet.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!belongs(identity) || callbacks.current.generation !== generation) return;
      let target: HTMLElement | null = null;
      if (location.field === 'cover') {
        target = document.querySelector<HTMLElement>('[data-cover-control]');
      } else if (location.field === 'title' || location.field === 'altText' || location.field === 'accessibleText') {
        const kind = overlayId ? 'guide' : screenId ? 'screen' : 'draft';
        target = document.getElementById(`demo-label-${kind}-${overlayId ?? screenId ?? ''}-${location.field}`);
      } else if (location.field === 'point' && overlayId) {
        target = document.getElementById('demo-guide-x');
      } else if (location.field === 'image') {
        target = Array.from(document.querySelectorAll<HTMLButtonElement>('.demo-draft-editor button'))
          .find(button => button.textContent?.trim() === 'Replace screenshot') ?? null;
      } else if (location.field === 'destination' && overlayId) {
        target = document.querySelector<HTMLElement>('.demo-guide-destination-fields [role="radio"], #demo-destination-url');
      }
      (target ?? document.getElementById('demo-selected-heading'))?.focus();
    }));
  }
  async function readCopy(id: string) {
    if (!belongs(identity) || reading === identity || !online || publication.blocked) return;
    const confirmed = publication.view.operation?.publication, latest = publication.view.review?.latestPublication;
    const expected = confirmed?.id === id ? confirmed : latest?.id === id ? latest : null;
    if (!expected) return;
    const owner = identity, requestSequence = ++sequence.current;
    const controller = new AbortController(); activeRead.current?.abort(); activeRead.current = controller;
    let expired = false;
    const timer = setTimeout(() => { expired = true; controller.abort(); }, 30_000);
    setReading(owner); setError({ identity: owner, message: '' });
    try {
      const detail = await readPrivateDemoPublication(expected, controller.signal);
      if (!belongs(owner) || sequence.current !== requestSequence || controller.signal.aborted) return;
      setOpened(null); setSnapshot({ identity: owner, draft: detail.draft, context: 'publication', publication: detail.publication });
    } catch (failure) {
      if (!belongs(owner) || sequence.current !== requestSequence) return;
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) loseAccess(owner);
      else setError({ identity: owner, message: expired
        ? 'Reading the published Demo timed out. Retry reading this copy.' : contentError(failure) });
    } finally {
      clearTimeout(timer);
      if (activeRead.current === controller) activeRead.current = null;
      if (belongs(owner) && sequence.current === requestSequence) setReading(null);
    }
  }
  async function mediaFailure(reason: unknown) {
    const owner = identity;
    if (!belongs(owner)) return true;
    if (reason instanceof ApiError && reason.status === 401) { loseAccess(owner); return true; }
    // An immutable copy does not depend on the current Draft generation or room.
    try {
      const result = await api<ContentReceipt>(`/api/contents/${encodeURIComponent(inputs.contentId)}`);
      if (!belongs(owner)) return true;
      if (result.content.id !== inputs.contentId || result.content.projectId !== inputs.projectId || result.content.kind !== 'demo')
        throw new ApiError('This Demo is unavailable.', 404);
    } catch (failure) {
      if (!belongs(owner)) return true;
      if (failure instanceof ApiError && [401, 403, 404, 410].includes(failure.status)) { loseAccess(owner); return true; }
    }
    return false;
  }
  const currentSnapshot = snapshot?.identity === identity ? snapshot : null;
  const currentError = error.identity === identity ? error.message : '';
  const isReading = reading === identity;
  const open = opened === identity;
  const blocked = publication.blocked || isReading || shareBusy;
  function share(copy?: DemoPublication) {
    if (!belongs(identity) || blocked) return;
    callbacks.current.boundary();
    setSnapshot(null); setOpened(null); setSharing({ identity, publication: copy });
  }
  const retained = !!publication.view.review || !!publication.view.operation || publication.view.phase === 'unknown';
  const toolbar = <div className="document-publication-editor-actions">
    <Button ref={trigger} disabled={blocked || !online || !inputs.connected || !inputs.draft || !inputs.savedSafe()}
      onClick={() => void review()}>Review &amp; publish</Button>
    <Button ref={shareTrigger} variant="neutral" disabled={blocked} onClick={() => share()}>Share Demo</Button>
    {!open && retained && <Button variant="neutral" disabled={isReading || shareBusy} onClick={() => setOpened(identity)}>
      {publication.view.phase === 'unknown' ? 'Check publication result' : 'Return to publication review'}</Button>}
    {!open && currentError && <p className="form-error" role="alert">{currentError}</p>}
  </div>;
  const dialog = <><DemoPublicationDialog open={open} view={publication.view} preparing={publication.preparing || isReading}
    online={online} readError={currentError} onClose={() => setOpened(null)} onReview={() => void review()}
    onPublish={() => void publication.publish()} onCheck={() => void publication.check()} onFix={fix}
    onPreview={preview} onRead={id => void readCopy(id)} onShare={share} finalFocus={() => trigger.current} />
    <DemoShareDialog key={identity} open={sharing?.identity === identity} contentId={inputs.contentId} projectId={inputs.projectId}
      publication={sharing?.identity === identity ? sharing.publication : undefined}
      onClose={() => setSharing(null)} onBusyChange={setShareBusy} finalFocus={() => shareTrigger.current}
      onAccessLost={() => loseAccess(identity)} />
  </>;
  const reader = currentSnapshot ? <PrivateDemoReader contentId={inputs.contentId} projectId={inputs.projectId}
    draft={currentSnapshot.draft} context={currentSnapshot.context} publication={currentSnapshot.publication}
    onClose={() => { setSnapshot(null); setOpened(identity); }} onAccessLost={() => loseAccess(identity)}
    onFailure={mediaFailure} finalFocus={() => trigger.current} /> : null;
  return { toolbar, dialog, reader, blocked,
    overlayOpen: open || sharing?.identity === identity || !!currentSnapshot };
}
