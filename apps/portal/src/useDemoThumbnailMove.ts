import { useLayoutEffect, useRef, useState } from 'react';
import { demoScreenMoveConsequences, type DemoDraft, type DemoScreenPlacement } from '@ossie/shared';
import { moveFeedback } from './DemoMoveSummary';
import type { useDraftCollaboration } from './useDraftCollaboration';

type Collaboration = Pick<ReturnType<typeof useDraftCollaboration>, 'reviewDemoScreenMove' | 'moveDemoScreen' | 'dismissDemoScreenMove'>;

/** A thumbnail gesture uses the same guarded transaction and actor history as Move. */
export function useDemoThumbnailMove({ collaboration, scopeKey, disabled, begin, confirmed }: {
  collaboration: Collaboration; scopeKey: string; disabled: boolean;
  begin(): boolean; confirmed(id: string, feedback: string): void;
}) {
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const request = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setPending(false); setError('');
    return () => { request.current = null; };
  }, [scopeKey]);
  return { pending, error,
    async move(id: string, snapshot: DemoDraft, to: DemoScreenPlacement) {
      if (request.current || disabled || !begin()) return false;
      const owner = Symbol();
      request.current = owner; setPending(true); setError('');
      try {
        collaboration.dismissDemoScreenMove();
        const review = await collaboration.reviewDemoScreenMove(id, to);
        if (request.current !== owner) return false;
        // A changed source/order needs a fresh gesture, never an automatic rebase.
        if (JSON.stringify(review.draft) !== JSON.stringify(snapshot)) throw new Error('The Demo changed. Move the screen again to review its current position.');
        const feedback = moveFeedback(demoScreenMoveConsequences(snapshot, { screenId: id, from: review.from, to: review.to }));
        const moved = await collaboration.moveDemoScreen(review.screen, review.from, review.to, review.revision);
        if (request.current !== owner) return false;
        confirmed(moved, feedback);
        return true;
      } catch (reason) {
        if (request.current === owner) setError(reason instanceof Error ? reason.message : 'The screen could not be moved.');
        return false;
      } finally {
        if (request.current === owner) { request.current = null; setPending(false); }
      }
    },
  };
}
