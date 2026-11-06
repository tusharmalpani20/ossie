import { useEffect, useRef, useState } from 'react';
import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import type { useDraftCollaboration } from './useDraftCollaboration';

type Collaboration = Pick<ReturnType<typeof useDraftCollaboration>, 'reviewDemoScreenMove' | 'moveDemoScreen' | 'dismissDemoScreenMove'>;

/** A thumbnail gesture uses the same guarded transaction and actor history as Move. */
export function useDemoThumbnailMove({ collaboration, scopeKey, disabled, begin, confirmed }: {
  collaboration: Collaboration; scopeKey: string; disabled: boolean;
  begin(): boolean; confirmed(id: string): void;
}) {
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const busy = useRef(false), scope = useRef<string | null>(scopeKey);
  scope.current = scopeKey;
  useEffect(() => { scope.current = scopeKey; return () => { scope.current = null; }; }, [scopeKey]);
  return { pending, error,
    async move(id: string, snapshot: DemoDraft, to: DemoScreenPlacement) {
      if (busy.current || disabled || !begin()) return;
      const owner = scopeKey;
      busy.current = true; setPending(true); setError('');
      try {
        collaboration.dismissDemoScreenMove();
        const review = await collaboration.reviewDemoScreenMove(id, to);
        if (scope.current !== owner) return;
        // A changed source/order needs a fresh gesture, never an automatic rebase.
        if (JSON.stringify(review.draft) !== JSON.stringify(snapshot)) throw new Error('The Demo changed. Drag the screen again to review its current position.');
        const moved = await collaboration.moveDemoScreen(review.screen, review.from, review.to, review.revision);
        if (scope.current === owner) confirmed(moved);
      } catch (reason) {
        if (scope.current === owner) setError(reason instanceof Error ? reason.message : 'The screen could not be moved.');
      } finally {
        busy.current = false;
        if (scope.current === owner) setPending(false);
      }
    },
  };
}
