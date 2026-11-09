import { useEffect, useRef, useState } from "react";
import type { DraftKind } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, CreateContentIcon, RefreshAnalyticsIcon } from "@ossie/ui/components/ossie-action-icons";
import "./content-action-dialog.css";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@ossie/ui/components/dialog";
import { api, ApiError, formErrorMessage } from "./api";
import "./content.css";
import {
  contentDenied,
  contentError,
  contentUnknown,
  storedContentOperation,
  type ContentReceipt,
  type ContentSummary,
} from "./content-types";

type Attempt =
  | { id: string; title: string; summary: string }
  | { id: string; title: null; summary: null };
export function ContentCreate({
  projectId,
  kind,
  storageKey,
  onClose,
  onCreated,
  onBusy,
  onAccessLost,
  finalFocus,
}: {
  projectId: string;
  kind: DraftKind;
  storageKey: string;
  onClose: () => void;
  onCreated: (content: ContentSummary) => void;
  onBusy: (busy: boolean) => void;
  onAccessLost: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [attempt, setAttempt] = useState<Attempt | null>(() => {
    const id = storedContentOperation(storageKey);
    return id ? { id, title: null, summary: null } : null;
  });
  const [unknown, setUnknown] = useState(!!attempt);
  const [pending, setPending] = useState(false);
  const [absent, setAbsent] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const titleInput = useRef<HTMLInputElement>(null),
    summaryInput = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(false),
    locked = useRef(false),
    epoch = useRef(0);
  const callbacks = useRef({ onBusy, onCreated, onAccessLost });
  callbacks.current = { onBusy, onCreated, onAccessLost };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
    };
  }, []);
  useEffect(() => {
    callbacks.current.onBusy(pending || unknown);
  }, [pending, unknown]);
  function clear() {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    setAttempt(null);
  }
  function denied() {
    clear();
    setTitle("");
    setSummary("");
    setError("");
    setFields({});
    setUnknown(false);
    callbacks.current.onBusy(false);
    callbacks.current.onAccessLost();
  }
  function accepted(content: ContentSummary) {
    clear();
    setUnknown(false);
    callbacks.current.onBusy(false);
    callbacks.current.onCreated(content);
  }
  function focusInvalid(invalid: Record<string, string>) {
    const input = invalid.title ? titleInput : invalid.summary ? summaryInput : null;
    if (!input) return;
    const version = epoch.current;
    // Let invalid descriptions and enabled controls commit before moving focus.
    requestAnimationFrame(() => {
      if (alive.current && version === epoch.current && input.current?.isConnected && !input.current.disabled)
        input.current.focus();
    });
  }
  async function create() {
    if (locked.current || unknown) return;
    const value = attempt ?? {
      id: crypto.randomUUID(),
      title: title.trim(),
      summary: summary.trim(),
    };
    if (value.title === null) return;
    const invalid: Record<string, string> = {};
    if (!value.title || value.title.length > 255)
      invalid.title = "Enter a title from 1 to 255 characters.";
    if (value.summary!.length > 2000)
      invalid.summary = "Use no more than 2,000 characters.";
    setFields(invalid);
    if (Object.keys(invalid).length) {
      focusInvalid(invalid);
      return;
    }
    // Persist only the actor-owned operation ID, never Draft titles or content.
    try {
      sessionStorage.setItem(storageKey, value.id);
    } catch {
      setError(
        "Creation recovery could not be saved in this browser. Enable session storage and try again.",
      );
      return;
    }
    locked.current = true;
    setPending(true);
    setError("");
    setAbsent(false);
    setAttempt(value);
    callbacks.current.onBusy(true);
    const version = epoch.current;
    try {
      const result = await api<ContentReceipt>(
        `/api/projects/${projectId}/contents`,
        {
          operationId: value.id,
          kind,
          title: value.title,
          summary: value.summary,
        },
      );
      if (alive.current && version === epoch.current) accepted(result.content);
    } catch (failure) {
      if (!alive.current || version !== epoch.current) return;
      if (contentDenied(failure)) {
        denied();
        return;
      }
      if (contentUnknown(failure)) {
        setUnknown(true);
        setError(
          "Creation is unconfirmed. Check this attempt before retrying or leaving.",
        );
      } else {
        clear();
        setError(failure instanceof ApiError ? formErrorMessage(failure) : contentError(failure));
        if (failure instanceof ApiError) {
          setFields(failure.fields);
          focusInvalid(failure.fields);
        }
      }
    } finally {
      if (alive.current && version === epoch.current) {
        locked.current = false;
        setPending(false);
      }
    }
  }
  async function check() {
    if (locked.current || !attempt) return;
    locked.current = true;
    setPending(true);
    setError("");
    const version = epoch.current;
    try {
      const result = await api<{ content: ContentSummary | null }>(
        `/api/projects/${projectId}/content-operations/${attempt.id}`,
      );
      if (!alive.current || version !== epoch.current) return;
      if (result.content) {
        accepted(result.content);
        return;
      }
      setUnknown(false);
      // A cold recovery retained only the UUID, so it cannot retry the old proposal.
      setAbsent(attempt.title !== null);
      callbacks.current.onBusy(false);
      if (attempt.title === null) {
        clear();
        setError(
          "No Draft was created by this attempt. You can start a new blank Draft.",
        );
      } else
        setError(
          "No Draft was created by this attempt. Retry the same creation, or cancel.",
        );
    } catch (failure) {
      if (!alive.current || version !== epoch.current) return;
      if (contentDenied(failure)) {
        denied();
        return;
      }
      if (failure instanceof ApiError && failure.status === 410) {
        clear();
        setUnknown(false);
        callbacks.current.onBusy(false);
        setError(
          "This creation attempt is no longer available. Start a new Draft explicitly if needed.",
        );
      } else setError(contentError(failure));
    } finally {
      if (alive.current && version === epoch.current) {
        locked.current = false;
        setPending(false);
      }
    }
  }
  const blocked = pending || unknown;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !blocked) {
          clear();
          onClose();
        }
      }}
    >
      <DialogContent className="content-create-dialog content-action-dialog" showCloseButton={!blocked} finalFocus={finalFocus}>
        <header className="content-action-header"><DialogTitle>
          {unknown
            ? "Check Draft creation"
            : `Create ${kind === "document" ? "Document" : "Demo"}`}
        </DialogTitle></header>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
          className="content-create-form"
        >
          <div className="content-create-body">
          {!unknown && (
            <>
              <div>
                <label htmlFor="content-title">Title</label>
                <Input
                  id="content-title"
                  ref={titleInput}
                  value={title}
                  disabled={pending || !!attempt}
                  maxLength={255}
                  aria-invalid={!!fields.title}
                  aria-describedby={
                    fields.title ? "content-title-error" : undefined
                  }
                  onChange={(event) => setTitle(event.target.value)}
                />
                {fields.title && (
                  <p className="field-error" id="content-title-error">
                    {fields.title}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="content-summary">
                  Summary <span>(optional)</span>
                </label>
                <Textarea
                  id="content-summary"
                  ref={summaryInput}
                  value={summary}
                  disabled={pending || !!attempt}
                  maxLength={2000}
                  aria-invalid={!!fields.summary}
                  aria-describedby={
                    fields.summary ? "content-summary-error" : undefined
                  }
                  onChange={(event) => setSummary(event.target.value)}
                />
                {fields.summary && (
                  <p className="field-error" id="content-summary-error">
                    {fields.summary}
                  </p>
                )}
              </div>
            </>
          )}
          {unknown && (
            <p className="content-note">
              The response was lost or this page was reloaded. The original
              creation attempt will be checked; a second Draft will not be
              created.
            </p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          </div>
          <DialogFooter className="content-create-actions">
            <IconButton
              label="Cancel"
              type="button"
              variant="neutral"
              disabled={blocked}
              onClick={() => {
                clear();
                onClose();
              }}
            >
              <BackActionIcon />
            </IconButton>
            {unknown ? (
              <IconButton
                label={pending ? "Checking…" : "Check creation status"}
                type="button"
                disabled={pending}
                onClick={() => void check()}
              >
                <RefreshAnalyticsIcon />
              </IconButton>
            ) : (
              <IconButton type="submit" disabled={pending} label={pending
                  ? "Creating…"
                  : absent
                    ? "Retry creation"
                    : `Create ${kind === "document" ? "Document" : "Demo"}`}><CreateContentIcon kind={kind} />
              </IconButton>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
