import "./project-action-dialog.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, DeleteActionIcon, RefreshAnalyticsIcon, UndoActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { api, ApiError } from "./api";
import { beforeNavigateEvent } from "./navigation";
import {
  lifecycleDate,
  lifecycleError,
  lifecycleUnknown,
  type ProjectLifecycleState,
} from "./project-lifecycle-types";
import "./project-lifecycle.css";

export function ProjectLifecycle({
  projectId,
  mode,
  initial,
  disabled = false,
  disabledReason,
  onStatus,
  onAccessLost,
  onBack,
  onBusy,
  autoFocus = false,
}: {
  projectId: string;
  mode: "danger" | "recovery";
  initial?: ProjectLifecycleState;
  disabled?: boolean;
  disabledReason?: string;
  onStatus: (state: ProjectLifecycleState) => void;
  onAccessLost: () => void;
  onBack?: () => void;
  onBusy?: (busy: boolean) => void;
  autoFocus?: boolean;
}) {
  const [current, setCurrent] = useState<ProjectLifecycleState | null>(
    initial ?? null,
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [denied, setDenied] = useState(false);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<ProjectLifecycleState | null>(null);
  const [confirmationName, setConfirmationName] = useState("");
  const [nameError, setNameError] = useState("");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [navigationNotice, setNavigationNotice] = useState("");
  const alive = useRef(false);
  const epoch = useRef(0);
  const reads = useRef(0);
  const locked = useRef(false);
  const unknownRef = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusedRecovery = useRef(false);
  const callbacks = useRef({ onStatus, onAccessLost, onBusy });
  callbacks.current = { onStatus, onAccessLost, onBusy };
  const path = `/api/projects/${encodeURIComponent(projectId)}/lifecycle`;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      reads.current++;
    };
  }, []);
  function block(value: boolean) {
    locked.current = value;
    callbacks.current.onBusy?.(value);
    if (!value) setNavigationNotice("");
  }
  const loseAccess = useCallback(() => {
    epoch.current++;
    reads.current++;
    locked.current = false;
    unknownRef.current = false;
    setCurrent(null);
    setReview(null);
    setConfirmationName("");
    setNameError("");
    setOpen(false);
    setUnknown(false);
    setPending(false);
    setError("");
    setNotice("");
    setLoadError("");
    setNavigationNotice("");
    setDenied(true);
    setLoading(false);
    callbacks.current.onBusy?.(false);
    callbacks.current.onAccessLost();
  }, []);
  const refresh = useCallback(
    async (purpose: "background" | "review" | "check" = "background") => {
      if (purpose === "background" && locked.current) {
        const generation = epoch.current;
        try {
          await api<ProjectLifecycleState>(path);
        } catch (failure) {
          if (
            alive.current &&
            generation === epoch.current &&
            failure instanceof ApiError &&
            [401, 403, 404].includes(failure.status)
          )
            loseAccess();
        }
        return;
      }
      const sequence = ++reads.current;
      const generation = epoch.current;
      if (purpose !== "background") {
        setChecking(true);
        setPending(true);
        block(true);
        setError("");
      } else {
        setLoading(true);
        setLoadError("");
      }
      let unresolved = unknownRef.current;
      try {
        const next = await api<ProjectLifecycleState>(path);
        if (
          !alive.current ||
          sequence !== reads.current ||
          generation !== epoch.current
        )
          return;
        // Background status reads still enforce fresh authority, but cannot resolve our uncertain write or replace a named pending review.
        if (purpose === "background" && locked.current) return;
        setCurrent(next);
        setDenied(false);
        if (purpose !== "background") {
          setReview(next);
          setNeedsReview(false);
          setUnknown(false);
          unknownRef.current = false;
          unresolved = false;
          setNameError("");
          if (purpose === "check")
            setNotice(
              next.state === "active"
                ? "The server confirms this Project is active. Review the current name and dependencies before deleting."
                : `The server confirms this Project is deleted.${next.canRestore ? " Review its recovery deadline before restoring." : " The recovery window has ended; restoration is unavailable."}`,
            );
        }
        if (
          (mode === "danger" && next.state === "deleted") ||
          (mode === "recovery" && next.state === "active")
        ) {
          block(false);
          callbacks.current.onStatus(next);
        }
      } catch (failure) {
        if (
          !alive.current ||
          sequence !== reads.current ||
          generation !== epoch.current
        )
          return;
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        ) {
          loseAccess();
          return;
        }
        if (purpose === "background") setLoadError(lifecycleError(failure));
        else setError(lifecycleError(failure));
      } finally {
        if (
          alive.current &&
          sequence === reads.current &&
          generation === epoch.current
        ) {
          setLoading(false);
          if (purpose !== "background") {
            setPending(false);
            setChecking(false);
            block(unresolved);
          }
        }
      }
    },
    [path, mode, loseAccess],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const fresh = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", fresh);
    const timer = setInterval(fresh, 30000);
    return () => {
      window.removeEventListener("focus", fresh);
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (locked.current || unknownRef.current) {
        event.preventDefault();
        setNavigationNotice(
          "Check the Project status before leaving or making another change.",
        );
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (locked.current || unknownRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  useEffect(() => {
    if (!autoFocus || !current || loading || denied || focusedRecovery.current)
      return;
    const frame = requestAnimationFrame(() => {
      heading.current?.focus();
      focusedRecovery.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, !!current, loading, denied]);
  async function begin(button: HTMLButtonElement) {
    if (disabled || locked.current || unknownRef.current) return;
    trigger.current = button;
    setOpen(true);
    setReview(null);
    setConfirmationName("");
    setNameError("");
    setError("");
    setNotice("");
    setNeedsReview(false);
    await refresh("review");
  }
  async function submit() {
    if (
      !review ||
      locked.current ||
      unknownRef.current ||
      needsReview ||
      disabled
    )
      return;
    const deleting = mode === "danger";
    if (deleting && confirmationName !== review.project.name) {
      setNameError(`Type ${review.project.name} exactly.`);
      requestAnimationFrame(() =>
        document.getElementById("delete-project-confirmation")?.focus(),
      );
      return;
    }
    if (!deleting && !review.canRestore) return;
    epoch.current++;
    reads.current++;
    const generation = epoch.current;
    block(true);
    setPending(true);
    setError("");
    setNotice("");
    setNameError("");
    let unresolved = false;
    try {
      const next = await api<ProjectLifecycleState>(
        `/api/projects/${encodeURIComponent(projectId)}/${deleting ? "delete" : "restore"}`,
        deleting
          ? {
              revision: review.project.revision,
              confirmationName,
              dependencies: review.dependencies,
            }
          : { revision: review.project.revision },
      );
      if (!alive.current || epoch.current !== generation) return;
      setCurrent(next);
      setReview(next);
      setUnknown(false);
      unknownRef.current = false;
      block(false);
      setOpen(false);
      callbacks.current.onStatus(next);
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      unresolved = lifecycleUnknown(failure);
      setUnknown(unresolved);
      unknownRef.current = unresolved;
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      ) {
        loseAccess();
        return;
      }
      if (failure instanceof ApiError && failure.status === 409) {
        setNeedsReview(
          true,
        ); /* Retain the proposal until an explicit fresh status review. */
      }
      if (failure instanceof ApiError && failure.fields.confirmationName) {
        setNameError(failure.fields.confirmationName);
        requestAnimationFrame(() =>
          document.getElementById("delete-project-confirmation")?.focus(),
        );
      }
      setError(
        unresolved
          ? `The response was lost. ${deleting ? "Deletion" : "Restoration"} may have completed. Check Project status before trying again.`
          : lifecycleError(failure),
      );
    } finally {
      if (alive.current && epoch.current === generation) {
        setPending(false);
        block(unresolved);
      }
    }
  }
  if (denied)
    return mode === "danger" ? null : (
      <section className="project-lifecycle-card">
        <h1>Project unavailable</h1>
        <p>Choose a Project you can access.</p>
        {onBack && <Button onClick={onBack}>Back to Projects</Button>}
      </section>
    );
  const deleting = mode === "danger";
  const status = review ?? current;
  return (
    <>
      <section
        className={
          deleting ? "project-lifecycle-danger" : "project-lifecycle-card"
        }
        aria-busy={loading}
      >
        {!deleting && (
          <div className="project-lifecycle-icon" aria-hidden="true">
            <DeleteActionIcon />
          </div>
        )}
        {deleting ? (
          <h2 ref={heading} id="project-lifecycle-heading" tabIndex={-1}>
            Delete Project
          </h2>
        ) : (
          <h1 ref={heading} id="project-lifecycle-heading" tabIndex={-1}>
            {current
              ? `${current.project.name} was deleted`
              : "Deleted Project"}
          </h1>
        )}
        {deleting ? (
          <p>
            Blocks Project access, public links and embeds immediately. The Owner
            or an Admin can restore it within 30 days. After that, Project data is
            permanently deleted.
          </p>
        ) : (
          <>
            <p>
              Project access and public Links/embeds are blocked. Ownership,
              memberships and Project identity are retained during recovery.
            </p>
            {current && (
              <div className="project-lifecycle-note">
                <strong>
                  {current.canRestore
                    ? "Recovery available"
                    : "Recovery window ended"}
                </strong>
                <p>
                  Deleted {lifecycleDate(current.project.deletedAt)}. Recovery
                  deadline: {lifecycleDate(current.project.recoveryDeadline)}.
                </p>
                <p>
                  {current.canRestore
                    ? "The Owner or an Organization Admin can restore this Project before the deadline."
                    : "This Project cannot be restored. It is awaiting permanent cleanup."}
                </p>
                <p>
                  After restoration, previously active, unexpired public Links
                  and embeds resume. Independently revoked or expired Links
                  remain unavailable.
                </p>
              </div>
            )}
          </>
        )}
        {loading && (
          <p role="status">Refreshing Project status and dependencies…</p>
        )}
        {loadError && (
          <div className="ossie-alert" role="alert">
            {loadError}
            <Button
              variant="neutral"
              disabled={pending}
              onClick={() => void refresh()}
            >
              Retry Project status
            </Button>
          </div>
        )}
        {disabledReason && <p>{disabledReason}</p>}
        {navigationNotice && (
          <p className="ossie-alert" role="alert">
            {navigationNotice}
          </p>
        )}
        <div className="project-lifecycle-actions">
          <IconButton
            label={deleting ? "Delete Project" : "Restore Project"}
            variant={deleting ? "danger" : "default"}
            disabled={
              disabled ||
              loading ||
              !!loadError ||
              pending ||
              unknown ||
              !current ||
              (!deleting && !current.canRestore)
            }
            onClick={(event) => void begin(event.currentTarget)}
          >
            {deleting ? <DeleteActionIcon /> : <UndoActionIcon />}
          </IconButton>
          {!deleting && onBack && (
            <Button
              variant="neutral"
              disabled={pending || unknown}
              onClick={onBack}
            >
              Back to Projects
            </Button>
          )}
        </div>
      </section>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value && !pending && !unknown) {
            setOpen(false);
            setReview(null);
            setError("");
          }
        }}
      >
        <DialogContent
          className="project-lifecycle-dialog project-action-dialog"
          showCloseButton={!pending && !unknown}
          finalFocus={() =>
            trigger.current?.isConnected && !trigger.current.disabled
              ? trigger.current
              : document.getElementById("project-lifecycle-heading")
          }
        >
          <header className="project-action-header">
          <DialogTitle>
            {unknown
              ? `${deleting ? "Deletion" : "Restoration"} is unconfirmed`
              : deleting
                ? `Delete ${status?.project.name ?? "Project"}?`
                : `Restore ${status?.project.name ?? "Project"}?`}
          </DialogTitle>
          <DialogDescription>
            {deleting
              ? "Project access and public Links/embeds stop immediately."
              : "Restore authorized Project access with its retained Owner and memberships."}
          </DialogDescription>
          </header>
          <div className="project-action-body">
          {status && (
            <>
              <p>
                {unknown || needsReview || !review
                  ? "Last reviewed"
                  : "Reviewed"}{" "}
                Project: <strong>{status.project.name}</strong> · {status.state}
              </p>
              <dl className="project-lifecycle-counts">
                <div>
                  <dt>Documents</dt>
                  <dd>{status.dependencies.documents}</dd>
                </div>
                <div>
                  <dt>Demos</dt>
                  <dd>{status.dependencies.demos}</dd>
                </div>
                <div>
                  <dt>Media Assets</dt>
                  <dd>{status.dependencies.mediaAssets}</dd>
                </div>
                <div>
                  <dt>Capture Sessions</dt>
                  <dd>{status.dependencies.captureSessions}</dd>
                </div>
                <div>
                  <dt>Retained Draft history</dt>
                  <dd>{status.dependencies.draftHistory}</dd>
                </div>
                <div>
                  <dt>Publications</dt>
                  <dd>{status.dependencies.publications}</dd>
                </div>
                <div>
                  <dt>Active Shared Links</dt>
                  <dd>{status.dependencies.sharedLinks}</dd>
                </div>
                <div>
                  <dt>Retained anonymous analytics records</dt>
                  <dd>{status.dependencies.analyticsEvents}</dd>
                </div>
                <div>
                  <dt>Project Members</dt>
                  <dd>{status.dependencies.memberships}</dd>
                </div>
              </dl>
              <div className="project-lifecycle-policy">
                <strong>
                  {deleting ? "30-day recovery." : "Sharing after restoration."}
                </strong>
                <p>
                  {deleting
                    ? "Restore before the recovery deadline; Project-owned data is permanently purged after that window."
                    : "Restore before the recovery deadline."}{" "}
                  Previously active, unexpired Links and embeds resume after
                  restoration; revoked or expired Links remain unavailable.
                </p>
              </div>
              {!deleting && (
                <p>
                  Recovery deadline:{" "}
                  {lifecycleDate(status.project.recoveryDeadline)}.{" "}
                  {!status.canRestore && "The recovery window has ended."}
                </p>
              )}
            </>
          )}
          {!review && (
            <p role="status">
              Loading fresh dependencies and Project authority…
            </p>
          )}
          {deleting && (
            <Field
              id="delete-project-confirmation"
              label="Type the current Project name"
              help={
                review
                  ? `Enter ${review.project.name} exactly.`
                  : "Wait for the current Project name."
              }
              error={nameError}
            >
              <Input
                id="delete-project-confirmation"
                value={confirmationName}
                disabled={pending || unknown || !review}
                aria-invalid={!!nameError}
                aria-describedby={fieldDescription(
                  "delete-project-confirmation",
                  "help",
                  nameError,
                )}
                onChange={(event) => {
                  setConfirmationName(event.target.value);
                  if (nameError) setError("");
                  setNameError("");
                }}
              />
            </Field>
          )}
          {pending && (
            <p role="status">
              {checking
                ? "Checking Project status…"
                : deleting
                  ? "Deleting this Project…"
                  : "Restoring this Project…"}{" "}
              Wait for confirmation before submitting again.
            </p>
          )}
          {error && (
            <p className="ossie-alert" role="alert">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {needsReview && (
            <p>
              The review changed. Check Project status, review the latest
              dependencies and current name, then submit explicitly.
            </p>
          )}
          </div>
          <div className="project-action-footer project-lifecycle-actions">
            <IconButton
              label="Cancel"
              variant="neutral"
              disabled={pending || unknown}
              onClick={() => {
                setOpen(false);
                setReview(null);
                setError("");
              }}
            >
              <BackActionIcon />
            </IconButton>
            {(unknown || needsReview || error) && (
              <IconButton label="Check Project status" disabled={pending} onClick={() => void refresh("check")}>
                <RefreshAnalyticsIcon />
              </IconButton>
            )}
            {!unknown && !needsReview && (
              <IconButton
                label={deleting ? "Delete Project" : "Restore Project"}
                variant={deleting ? "danger" : "default"}
                disabled={
                  pending ||
                  disabled ||
                  !review ||
                  !!error ||
                  (deleting
                    ? confirmationName !== review?.project.name
                    : !review?.canRestore)
                }
                onClick={() => void submit()}
              >
                {deleting ? <DeleteActionIcon /> : <UndoActionIcon />}
              </IconButton>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
