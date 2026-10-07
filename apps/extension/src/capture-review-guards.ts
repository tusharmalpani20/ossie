import { validateCaptureFinishDestinationReview, type CaptureFinishDestinationReview } from "@ossie/shared";
import type { CaptureSnapshot } from "./capture-ui-types";
import type { ConnectionState } from "./extension-types";

export function captureReviewCurrent(connection: ConnectionState | null, capture: CaptureSnapshot) {
  const original = capture.scope;
  return !!connection?.instance?.capture && connection.instance.protocolMajor === 1 &&
    connection.instance.id === original.instanceId && connection.instance.origin === original.origin &&
    connection.user?.id === original.actorId &&
    Date.parse(connection.sessionExpiresAt ?? "") > Date.now() && !connection.pendingSignIn &&
    !connection.exchangeUnknown && !connection.signoutUnknown && !capture.pending && !capture.finishUnknown &&
    !capture.saved && ["paused", "interrupted", "reviewing"].includes(capture.status) &&
    !!capture.session && ["active", "paused"].includes(capture.session.state) && capture.session.contentId === null;
}

/** Current actor and capture facts must still match an explicitly checked original gap. */
export function checkedCaptureFinishReview(value: unknown, connection: ConnectionState | null,
  capture: CaptureSnapshot): CaptureFinishDestinationReview | null {
  const destination = capture.scope.destination;
  if (!captureReviewCurrent(connection, capture) || destination?.type !== "existing" ||
    destination.kind !== capture.scope.kind || !capture.session) return null;
  const review = validateCaptureFinishDestinationReview(value, { captureSessionId: capture.session.id,
    projectId: capture.scope.projectId, destination });
  return review && review.captureRevision === capture.session.revision &&
    review.confirmedCount === capture.session.confirmedCount ? review : null;
}
