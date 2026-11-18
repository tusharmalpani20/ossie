import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@ossie/ui/components/dialog";
import { Brand } from "./Entry";
import { ApiError, type Session } from "./api";
import { checkMcpSignOut, clearMcpSignOut, pendingMcpSignOut, recordMcpSignOut, submitMcpSignOut } from "./mcp-sign-out";
import "./document-option-dialog.css";
import "./extension-authorization.css";

function outcomeMessage(outcome: string) {
  switch (outcome) {
    case "committed": return "You were signed out everywhere. This new sign-in is still active.";
    case "absent": return "Ossie found no completed sign-out. You can start a new request from Security.";
    case "gone": return "The recovery period for this request ended.";
    default: return "Your previous request is still running. Check again in a moment.";
  }
}

export function McpSignOutEverywhere({ userId, onSignedOut, onLockedChange, disabled }: {
  userId: string;
  onSignedOut: (recover: boolean) => void;
  onLockedChange: (locked: boolean) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState(() => pendingMcpSignOut(userId));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"submitting" | "checking">();
  const busy = !!phase;
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); onLockedChange(false); }, [onLockedChange]);

  async function run(check: boolean) {
    if (disabled || request.current || (check ? !operation : !!operation)) return;
    const operationId = operation ?? recordMcpSignOut(userId);
    setOperation(operationId);
    setPhase(check ? "checking" : "submitting");
    onLockedChange(true);
    setError("");
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      if (!check) {
        await submitMcpSignOut(operationId, controller.signal);
        if (controller.signal.aborted) return;
        clearMcpSignOut(userId, operationId);
        onLockedChange(false);
        onSignedOut(false);
        return;
      }
      const outcome = await checkMcpSignOut(operationId, controller.signal);
      if (controller.signal.aborted) return;
      if (outcome !== "pending") {
        clearMcpSignOut(userId, operationId);
        setOperation(undefined);
        setOpen(false);
      }
      setMessage(outcomeMessage(outcome));
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onLockedChange(false);
        onSignedOut(true);
      } else if (!check && failure instanceof ApiError && [403, 409, 410, 422].includes(failure.status)) {
        clearMcpSignOut(userId, operationId);
        setOperation(undefined);
        setError(failure.message);
      } else {
        setError("Ossie couldn’t confirm the result. Check your previous request before starting another.");
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        onLockedChange(false);
        setPhase(undefined);
      }
    }
  }

  return <div className="account-form">
    {message && <p role="status">{message}</p>}
    <Dialog open={open} onOpenChange={next => {
      if (busy) return;
      setOpen(next);
      if (next) setError("");
    }}>
      <div className="account-actions">
        <DialogTrigger render={<Button type="button" variant="neutral" disabled={disabled || busy} />}>
          {operation ? <RefreshCw aria-hidden="true" /> : <LogOut aria-hidden="true" />}
          {operation ? "Check sign-out result" : "Sign out everywhere"}
        </DialogTrigger>
      </div>
      <DialogContent className="document-option-dialog" showCloseButton={!busy}>
        <header className="document-option-header"><DialogTitle>{operation ? "Check sign-out result" : "Sign out everywhere?"}</DialogTitle></header>
        <div className="document-option-body">
          <DialogDescription>
            {operation ? "Check what happened to your previous sign-out request." :
              "This signs you out of all browsers, the Ossie extension, and connected agents. Your Agent Connection settings stay saved."}
          </DialogDescription>
          {busy && <p role="status">{phase === "checking" ? "Checking with Ossie…" : "Signing out…"}</p>}
          {error && <p role="alert" className="ossie-alert">{error}</p>}
        </div>
        <footer className="document-option-footer">
          <Button type="button" variant="neutral" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          {operation
            ? <Button type="button" disabled={busy || disabled} onClick={() => void run(true)}><RefreshCw aria-hidden="true" /> Check result</Button>
            : <Button type="button" variant="danger" disabled={busy || disabled} onClick={() => void run(false)}><LogOut aria-hidden="true" /> Sign out everywhere</Button>}
        </footer>
      </DialogContent>
    </Dialog>
  </div>;
}

export function McpSignOutRecovery({ user, onContinue, onSessionLost }: {
  user: NonNullable<Session["user"]>;
  onContinue: () => void;
  onSessionLost: () => void;
}) {
  const [operation, setOperation] = useState(() => pendingMcpSignOut(user.id));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    heading.current?.focus();
    return () => request.current?.abort();
  }, []);
  useEffect(() => { if (message && !operation) status.current?.focus(); }, [message, operation]);

  async function check() {
    if (!operation || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const outcome = await checkMcpSignOut(operation, controller.signal);
      if (controller.signal.aborted) return;
      setMessage(outcomeMessage(outcome));
      if (outcome !== "pending") {
        clearMcpSignOut(user.id, operation);
        setOperation(undefined);
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onSessionLost();
      else setError("Ossie couldn’t check the request. Try checking again.");
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return <div className="extension-authorization">
    <header className="workspace-header"><Brand /></header>
    <main className="extension-approval-card" aria-busy={busy}>
      <h1 tabIndex={-1} ref={heading}>Sign-out result</h1>
      {operation && <p>Check whether your previous sign-out completed. Checking keeps your new session active.</p>}
      {message && <p role="status" tabIndex={-1} ref={status}>{message}</p>}
      {!operation && !message && <p>There is no sign-out request to check for this account in this tab.</p>}
      {error && <p className="ossie-alert" role="alert">{error}</p>}
      {busy && <p role="status">Checking with Ossie…</p>}
      <footer className="extension-approval-actions extension-approval-footer">
        <Button type="button" variant="neutral" disabled={busy} onClick={onContinue}><ArrowLeft aria-hidden="true" /> Back to Ossie</Button>
        {operation && <Button type="button" disabled={busy} onClick={() => void check()}><RefreshCw aria-hidden="true" /> Check result</Button>}
      </footer>
    </main>
  </div>;
}
