import { useEffect, useRef, useState } from 'react';
import { validateDocumentIcon } from '@ossie/shared';
import type { DraftIconReview } from './draft-icon-actions';

type Actions = {
  getIcon: () => DraftIconReview | null;
  editIcon: (review: DraftIconReview, value: string | null) => boolean;
};
export type DraftIconProposal = { review: DraftIconReview; value: string | null; error: string; notice: string };
export function sameIconReview(a: DraftIconReview, b: DraftIconReview) {
  return a.contentId === b.contentId && a.kind === b.kind && a.generation === b.generation &&
    a.roomIdentity === b.roomIdentity && a.value === b.value &&
    a.identity.client === b.identity.client && a.identity.clock === b.identity.clock;
}
/** Typing is local; the parent supplies actor/Project scope and navigation guards. */
export function useDraftIcon(actions: Actions, { scopeKey = '' }: { scopeKey?: string } = {}) {
  const [stored, setStored] = useState<DraftIconProposal | null>(null);
  const current = useRef(stored), live = useRef(true), owner = useRef(scopeKey);
  const saved = actions.getIcon();
  const bindingKey = JSON.stringify([scopeKey, saved?.contentId, saved?.kind, saved?.generation, saved?.roomIdentity]);
  const binding = useRef({ key: bindingKey });
  if (binding.current.key !== bindingKey) binding.current = { key: bindingKey };
  const renderBinding = binding.current;
  const retired = owner.current !== scopeKey || !!stored && !!saved &&
    (stored.review.contentId !== saved.contentId || stored.review.kind !== saved.kind ||
      stored.review.generation === saved.generation && stored.review.roomIdentity !== saved.roomIdentity);
  if (retired) current.current = null;
  useEffect(() => { if (retired && binding.current === renderBinding) { owner.current = scopeKey; setStored(null); } }, [retired, scopeKey, renderBinding]);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  function isCurrentScope() {
    const fresh = actions.getIcon();
    return live.current && binding.current === renderBinding && !!fresh && !!saved &&
      fresh.contentId === saved.contentId && fresh.kind === saved.kind &&
      fresh.generation === saved.generation && fresh.roomIdentity === saved.roomIdentity;
  }
  function write(next: DraftIconProposal | null) {
    if (!isCurrentScope()) return;
    owner.current = scopeKey;
    current.current = next; setStored(next);
  }
  function propose(value: string | null) {
    const fresh = actions.getIcon(), prior = current.current;
    if (!isCurrentScope() || !fresh) return;
    if (prior && (prior.review.contentId !== fresh.contentId || prior.review.kind !== fresh.kind ||
      prior.review.generation !== fresh.generation || prior.review.roomIdentity !== fresh.roomIdentity)) return;
    const review = prior?.review ?? fresh;
    if (value === fresh.value && sameIconReview(review, fresh)) { write(null); return; }
    write({ review, value, error: '', notice: '' });
  }
  return {
    scopeKey, isCurrentScope, proposal: retired ? null : stored, pending: !retired && !!stored,
    hasProposals: () => !!current.current, discard: () => write(null),
    change: (raw: string) => propose(raw), clear: () => propose(null),
    reviewCurrent() {
      const fresh = actions.getIcon(), proposal = current.current;
      if (!isCurrentScope() || !fresh || !proposal || fresh.contentId !== proposal.review.contentId ||
        fresh.kind !== proposal.review.kind || fresh.generation !== proposal.review.generation ||
        fresh.roomIdentity !== proposal.review.roomIdentity) return;
      write({ ...proposal, review: fresh, error: '', notice: 'Current icon reviewed. Apply replaces it with your local proposal.' });
    },
    apply(): boolean {
      const proposal = current.current, fresh = actions.getIcon();
      if (!isCurrentScope() || !proposal || !fresh || proposal.review.contentId !== fresh.contentId ||
        proposal.review.kind !== fresh.kind || proposal.review.generation !== fresh.generation ||
        proposal.review.roomIdentity !== fresh.roomIdentity) return false;
      if (!sameIconReview(proposal.review, fresh)) {
        write({ ...proposal, error: '', notice: 'The Document icon changed. Review the current emoji before applying your proposal.' });
        return false;
      }
      let value: string | null;
      try { value = validateDocumentIcon(proposal.value); }
      catch {
        write({ ...proposal, error: 'Paste one complete supported emoji. Remove spaces or extra text. Use Clear icon for no icon.', notice: '' });
        return false;
      }
      try {
        if (!actions.editIcon(proposal.review, value)) {
          write({ ...proposal, error: '', notice: 'Wait until the Draft is connected and saved and other actions are complete.' });
          return false;
        }
        write(null); return true;
      } catch (reason) {
        write({ ...proposal, error: '', notice: reason instanceof Error ? reason.message : 'The icon could not be applied. Review the current Draft and try again.' });
        return false;
      }
    },
  };
}
