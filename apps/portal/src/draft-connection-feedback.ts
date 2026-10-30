export const initialDraftConnectionFailure = "Couldn't connect to the shared Draft. Check your connection and try again.";

/** A transport attempt is not a lost session until this room has synchronized. */
export function draftConnectionFeedback(
  status: 'connecting' | 'connected' | 'disconnected',
  initialized: boolean,
  unsyncedChanges: boolean,
  previousError: string,
): string {
  // The existing sync/access callbacks own clearing errors on an open socket.
  if (status === 'connected') return previousError;
  if (initialized) return unsyncedChanges
    ? 'Connection lost. Changes in this page need server confirmation.'
    : 'Connection lost. Reconnect to confirm the shared Draft.';
  // Keep specific authorization, access-read and validation explanations.
  if (previousError && previousError !== initialDraftConnectionFailure) return previousError;
  return status === 'disconnected' ? initialDraftConnectionFailure : '';
}
