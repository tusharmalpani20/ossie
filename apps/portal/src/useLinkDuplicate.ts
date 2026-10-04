import { useEffect, useRef, useState } from 'react';
import type { DocumentLinkCreateProposal, ProjectLinkTarget } from '@ossie/shared';
import { ApiError } from './api';
import { contentError } from './content-types';
import { beforeNavigateEvent } from './navigation';
import { demoPublicationRequest } from './demo-publication-response';
import { readLinkDuplicateTarget, type VerifiedLinkDuplicateTarget } from './link-duplicate-target';
import { LinkDuplicateController, type LinkDuplicateSnapshot } from './link-duplicate-controller';
import { createLinkDuplicateRequest } from './link-duplicate-request';
import { validateLinkReview, type LinkReview } from './link-review-validation';
import { validateDemoLinkReview, type DemoLinkReview } from './demo-link-review-validation';

type Inputs = {
 contentId: string; projectId: string; readable: boolean; online: boolean; parentBusy: boolean;
 onTargetUnavailable(): Promise<void>;
};
type Review = LinkReview | DemoLinkReview;
const emptySnapshot = (): LinkDuplicateSnapshot => ({ kind: null, target: null, view: null });
type View = {
 selection: VerifiedLinkDuplicateTarget | null; review: Review | null;
 loading: boolean; verified: boolean; denied: boolean; error: string; snapshot: LinkDuplicateSnapshot;
};
const initial = (): View => ({ selection: null, review: null, loading: false, verified: false,
 denied: false, error: '', snapshot: emptySnapshot() });
type Runtime = {
 contentId: string; projectId: string; controller: LinkDuplicateController; descriptor: ProjectLinkTarget | null;
 active: boolean; readable: boolean; manageable: boolean; verified: boolean;
 sequence: number; abort: AbortController | null; notified: boolean; changed(): void; notify(): Promise<void>;
};

/** Reads may be replaced; the concrete mutation controller stays mounted through uncertainty. */
export function useLinkDuplicate(inputs: Inputs) {
 const callbacks = useRef(inputs); callbacks.current = inputs;
 const runtime = useRef<Runtime | null>(null);
 const [view, setView] = useState<View>(initial);
 useEffect(() => {
  const current = { contentId: inputs.contentId, projectId: inputs.projectId, active: true, readable: true, manageable: false, verified: false,
   sequence: 0, abort: null, descriptor: null, notified: false } as Omit<Runtime, 'controller'> & { controller: LinkDuplicateController };
  const belongs = () => current.active && callbacks.current.contentId === inputs.contentId && callbacks.current.projectId === inputs.projectId;
  current.notify = async () => {
   if (!belongs() || current.notified || !callbacks.current.readable) return;
   current.notified = true; await callbacks.current.onTargetUnavailable();
  };
  const changed = () => {
   if (!belongs()) return;
   if (current.controller.accessDenied) {
    current.readable = false; current.manageable = false; current.verified = false;
    current.descriptor = null; current.sequence++; current.abort?.abort(); current.abort = null;
    setView({ ...initial(), denied: true });
    void current.notify();
   } else setView(previous => ({ ...previous, snapshot: current.controller.snapshot }));
  };
  current.changed = changed;
  current.controller = new LinkDuplicateController(inputs.projectId, {
   canRead: () => belongs() && current.readable && callbacks.current.readable,
   canManage: () => belongs() && current.manageable,
   online: () => callbacks.current.online,
  }, changed, createLinkDuplicateRequest());
  runtime.current = current;
  setView(initial());
  const guard = (event: Event) => { if (current.controller.blocked) event.preventDefault(); };
  const unload = (event: BeforeUnloadEvent) => {
   if (current.controller.blocked) { event.preventDefault(); event.returnValue = ''; }
  };
  window.addEventListener(beforeNavigateEvent, guard);
  window.addEventListener('beforeunload', unload);
  return () => {
   current.active = false; current.sequence++; current.abort?.abort(); current.controller.destroy();
   if (runtime.current === current) runtime.current = null;
   window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener('beforeunload', unload);
  };
 }, [inputs.contentId, inputs.projectId]);
 useEffect(() => {
  const current = runtime.current;
  if (!inputs.readable && current) {
   current.readable = false; current.controller.contextChanged();
   current.sequence++; current.abort?.abort(); current.abort = null;
   current.descriptor = null; current.manageable = false; current.verified = false;
   setView({ ...initial(), denied: true });
  }
 }, [inputs.readable]);
 const belongs = (current: Runtime) => current.active && runtime.current === current && callbacks.current.readable
  && current.contentId === callbacks.current.contentId && current.projectId === callbacks.current.projectId;
 async function unavailable(current: Runtime) {
  if (!belongs(current)) return;
  current.readable = false; current.manageable = false; current.verified = false;
  current.descriptor = null; current.controller.contextChanged();
  setView({ ...initial(), denied: true });
  // A missing chosen Content does not prove the original Project is gone.
  // Fresh original review decides whether the whole Share/editor must clear.
  await current.notify();
 }
 async function read(descriptor: ProjectLinkTarget, choose: boolean) {
  const current = runtime.current;
  if (!current || !belongs(current) || current.controller.blocked || callbacks.current.parentBusy) return;
  const frozen = structuredClone(descriptor);
  if (frozen.content.projectId !== callbacks.current.projectId) return;
  current.descriptor = frozen;
  if (!callbacks.current.online) {
   current.verified = false;
   setView(previous => ({ ...previous, selection: null, review: null, verified: false, error: 'Reconnect to review published content.' })); return;
  }
  current.abort?.abort();
  const abort = new AbortController(), sequence = ++current.sequence;
  current.abort = abort; current.descriptor = frozen; current.verified = false; current.notified = false;
  setView(previous => ({ ...previous, selection: null, review: null, loading: true, verified: false, denied: false, error: '' }));
  const latest = () => belongs(current) && sequence === current.sequence && !abort.signal.aborted;
  // Covers immutable detail, fresh authority review and any streamed/crypto waits.
  const timer = setTimeout(() => abort.abort(), 30_000);
  try {
   const selection = await readLinkDuplicateTarget(frozen, abort.signal);
   if (!latest()) return;
   const raw = await demoPublicationRequest<unknown>(`/api/contents/${encodeURIComponent(frozen.content.id)}/links`, undefined, { signal: abort.signal });
   if (!latest()) return;
   const review = frozen.content.kind === 'document'
    ? validateLinkReview(raw, frozen.content.id, frozen.content.projectId)
    : validateDemoLinkReview(raw, frozen.content.id, frozen.content.projectId);
   if (current.controller.accessDenied) {
    // Only a new explicit review after surviving original access may start again.
    current.readable = true;
    current.controller = new LinkDuplicateController(inputs.projectId, {
     canRead: () => belongs(current) && current.readable,
     canManage: () => current.manageable,
     online: () => callbacks.current.online,
    }, current.changed, createLinkDuplicateRequest());
   }
   current.readable = true; current.manageable = review.canManage;
   if (choose && !current.controller.choose({ projectId: frozen.content.projectId, contentId: frozen.content.id,
    kind: frozen.content.kind, publicationId: frozen.publication.id })) throw new Error('The selected target could not be reviewed.');
   current.descriptor = frozen; current.verified = true; current.controller.permissionsReviewed();
   setView({ selection, review, verified: true, loading: false, denied: false, error: '', snapshot: current.controller.snapshot });
  } catch (failure) {
   if (belongs(current) && sequence === current.sequence) {
    current.verified = false;
    if (failure instanceof ApiError && [401,404].includes(failure.status)) await unavailable(current);
    else setView(previous => ({ ...previous, loading: false, verified: false, error: abort.signal.aborted
     ? 'The published-copy review timed out. Review the selected target again.' : contentError(failure) }));
   }
  } finally {
   clearTimeout(timer);
   if (belongs(current) && sequence === current.sequence) {
    if (current.abort === abort) current.abort = null;
    setView(previous => ({ ...previous, loading: false }));
   }
  }
 }
 async function refresh() {
  const descriptor = runtime.current?.descriptor;
  if (descriptor) {
   const target = runtime.current?.controller.snapshot.target;
   const choose = !target || target.kind !== descriptor.content.kind || target.contentId !== descriptor.content.id || target.publicationId !== descriptor.publication.id;
   await read(descriptor, choose);
  }
 }
 async function mutate(proposal?: DocumentLinkCreateProposal) {
  const current = runtime.current;
  if (!current || !belongs(current) || callbacks.current.parentBusy) return;
  if (proposal && (!current.verified || !current.manageable || current.controller.blocked)) return;
  const pending = proposal ? current.controller.create(proposal) : current.controller.check();
  current.verified = false; setView(previous => ({ ...previous, verified: false, error: '' }));
  const result = await pending;
  if (!belongs(current)) return;
  if (current.controller.accessDenied) await unavailable(current);
  else if (result) await refresh();
 }
 function blocked() {
  const current = runtime.current;
  return !!current && current.contentId === callbacks.current.contentId && current.projectId === callbacks.current.projectId && current.controller.blocked;
 }
 function accessLost() {
  const current = runtime.current;
  if (current) void unavailable(current);
 }
 function pause() {
  const current = runtime.current;
  if (!current || current.controller.blocked) return;
  current.sequence++; current.abort?.abort(); current.abort = null;
  current.verified = false;
  setView(previous => ({ ...previous, loading: false, verified: false }));
 }
 function dismiss() {
  const current = runtime.current;
  if (!current || current.controller.blocked) return;
  pause(); current.controller.dismissError();
 }
 const matching = !!runtime.current && runtime.current.contentId === inputs.contentId && runtime.current.projectId === inputs.projectId;
 return { view: matching ? view : initial(), busy: matching && !!runtime.current?.controller.blocked,
  select: (descriptor: ProjectLinkTarget) => read(descriptor, true), refresh,
  create: (proposal: DocumentLinkCreateProposal) => mutate(proposal), check: () => mutate(), blocked, accessLost, pause, dismiss };
}
