import { useEffect, useState } from "react";

export const DRAFT_PENDING_RECOVERY_DELAY_MS = 5_000;

/** Offer an explicit check after sustained native uncertainty, never during an
 * ordinary short save. This neither confirms nor changes the provider state. */
export function useDraftPendingRecovery(pending: boolean, scope: string): boolean {
  const [elapsedScope, setElapsedScope] = useState<string | null>(null);
  useEffect(() => {
    setElapsedScope(null);
    if (!pending) return;
    const timer = setTimeout(() => setElapsedScope(scope), DRAFT_PENDING_RECOVERY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pending, scope]);
  return pending && elapsedScope === scope;
}
