import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import "./invitation-revoke-dialog.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { api, ApiError } from "./api";
import {
  invitationDate,
  invitationError,
  invitationRole,
  invitationUnknown,
  type Invitation,
} from "./invitation-types";

export function InvitationRevoke({
  invitation,
  path,
  finalFocus,
  onClose,
  onBusy,
  onAuthorityCheck,
  onResolved,
}: {
  invitation: Invitation;
  path: string;
  finalFocus: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onAuthorityCheck: () => Promise<boolean>;
  onResolved: (row: Invitation | null) => void;
}) {
  const [current, setCurrent] = useState<Invitation | null>(invitation);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [statusConfirmed, setStatusConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  function focusPendingTitle() {
    // Pending operations disable every action. Hand off the focused invoker
    // before it becomes disabled; keep this node through unknown/result states.
    const title = heading.current;
    if (document.hasFocus() && title?.closest('[role="dialog"]')?.contains(document.activeElement)) {
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
  async function check() {
    if (submitting.current) return;
    focusPendingTitle();
    submitting.current = true;
    let unresolved = unknown;
    setChecking(true);
    setPending(true);
    onBusy(true);
    setError("");
    try {
      const result = await api<{ invitation: Invitation | null }>(
        `${path}/${encodeURIComponent(invitation.id)}`,
      );
      if (!alive.current) return;
      unresolved = false;
      setCurrent(result.invitation);
      setUnknown(false);
      setNeedsReview(false);
      setStatusConfirmed(true);
      onResolved(result.invitation);
      setNotice(
        !result.invitation
          ? "This invitation is no longer available."
          : result.invitation.status === "ready"
            ? "This invitation is still Ready. Review it before retrying revocation."
            : `This invitation is ${result.invitation.status}.`,
      );
    } catch (failure) {
      if (!alive.current) return;
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        await onAuthorityCheck();
      if (alive.current) setError(invitationError(failure));
    } finally {
      if (alive.current) {
        setPending(false);
        setChecking(false);
        onBusy(unresolved);
        submitting.current = false;
      }
    }
  }
  async function submit() {
    if (
      !current ||
      submitting.current ||
      unknown ||
      needsReview ||
      current.status !== "ready"
    )
      return;
    focusPendingTitle();
    submitting.current = true;
    setPending(true);
    onBusy(true);
    setError("");
    setNotice("");
    let unresolved = false;
    try {
      await api(`${path}/${encodeURIComponent(current.id)}/revoke`, {});
      if (!alive.current) return;
      const row = { ...current, status: "revoked" as const };
      setCurrent(row);
      setStatusConfirmed(true);
      onResolved(row);
      setNotice("Revocation confirmed. Copied URLs can no longer be accepted.");
    } catch (failure) {
      if (!alive.current) return;
      unresolved = invitationUnknown(failure);
      setUnknown(unresolved);
      if (failure instanceof ApiError && [409, 404].includes(failure.status))
        setNeedsReview(true);
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        await onAuthorityCheck();
      if (alive.current)
        setError(
          unresolved
            ? "The response was lost. Revocation may have completed. Check this invitation before retrying."
            : invitationError(failure),
        );
      // A definite stale-state response does not establish the target's current status.
    } finally {
      if (alive.current) {
        setPending(false);
        setChecking(false);
        onBusy(unresolved);
        submitting.current = false;
      }
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending && !unknown) onClose();
      }}
    >
      <DialogContent
        className="invitation-dialog invitation-revoke-dialog"
        finalFocus={() => {
          const button = finalFocus.current;
          // Confirmed revocation can remove its row action or recovery-panel action.
          return button?.isConnected &&
            !button.disabled &&
            button.getAttribute("aria-disabled") !== "true"
            ? button
            : document.getElementById("invitation-results-heading");
        }}
        showCloseButton={!pending && !unknown}
      >
        <header className="invitation-revoke-header"><DialogTitle ref={heading} tabIndex={-1}>
          {statusConfirmed ? "Invitation status" : `Revoke ${invitationRole(invitation.role)} invitation?`}
        </DialogTitle></header>
        <div className="invitation-revoke-body"><DialogDescription>
          {statusConfirmed && <>{invitationRole(invitation.role)} invitation. </>}
          Reference: <span className="invitation-identity">{invitation.id}</span>.{" "}
          Created by {invitation.creator.name} (
          {invitation.creator.email}) on {invitationDate(invitation.createdAt)}.
          Revocation stops future acceptance of copied URLs. Existing
          Organization memberships remain.
        </DialogDescription>
        <p>
          {unknown || needsReview ? "Last confirmed status" : "Current status"}:{" "}
          <strong>{current?.status ?? "unavailable"}</strong>
        </p>
        {pending && (
          <p role="status">
            {checking
              ? "Checking invitation status…"
              : "Revoking this invitation…"}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {needsReview && (
          <p>
            Check this invitation's current status before retrying revocation.
          </p>
        )}
        </div>
        <footer className="invitation-revoke-footer">
          <IconButton
            label="Close"
            variant="neutral"
            disabled={pending || unknown}
            onClick={onClose}
          ><ArrowLeft aria-hidden="true" /></IconButton>
          {(unknown || needsReview || error) && (
            <IconButton
              label="Check invitation status"
              variant="neutral"
              disabled={pending}
              onClick={() => void check()}
            ><RefreshCw aria-hidden="true" /></IconButton>
          )}
          {!unknown && !needsReview && current?.status === "ready" && (
            <IconButton
              label="Revoke invitation"
              variant="danger"
              disabled={pending}
              onClick={() => void submit()}
            ><Trash2 aria-hidden="true" /></IconButton>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
