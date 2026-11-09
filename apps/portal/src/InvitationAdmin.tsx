import { IconButton } from "@ossie/ui/components/icon-button";
import { InviteMemberIcon } from "@ossie/ui/components/member-action-icons";
import { collectionReadError } from "./collection-read-error";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@ossie/ui/components/tabs";
import { ArrowLeft, Check, Copy, Link2, List, RefreshCw, Send } from "lucide-react";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError, type Session } from "./api";
import {
  beforeNavigateEvent,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { InvitationRevoke } from "./InvitationRevoke";
import { InvitationCollection } from "./InvitationCollection";
import {
  invitationDate,
  invitationError,
  invitationRole,
  invitationUnknown,
  readInvitationOperation,
  type Invitation,
  type InvitationOperation,
  type InvitationPage,
} from "./invitation-types";
import "./invitations.css";
import "./invitation-create-dialog.css";

export function InvitationAdmin({
  membersContent,
  organizationId,
  organizationName,
  organizationRole,
  actorUserId,
  onSessionRefresh,
  onAccessLost,
}: {
  membersContent?: ReactNode;
  organizationId: string;
  organizationName: string;
  organizationRole: "admin" | "member";
  actorUserId: string;
  onSessionRefresh: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const q = params.get("invitationsQ") ?? "";
  const filterRole = ["admin", "member"].includes(
    params.get("invitationsRole") ?? "",
  )
    ? params.get("invitationsRole")!
    : "all";
  const status = ["ready", "used", "expired", "revoked"].includes(
    params.get("invitationsStatus") ?? "",
  )
    ? params.get("invitationsStatus")!
    : "all";
  const sort = params.get("invitationsSort") === "oldest" ? "oldest" : "newest";
  const page = Math.max(1, Number(params.get("invitationsPage")) || 1);
  const size = [25, 50, 100].includes(Number(params.get("invitationsPageSize")))
    ? Number(params.get("invitationsPageSize"))
    : 25;
  const query = new URLSearchParams({
    q,
    role: filterRole,
    status,
    sort,
    page: String(page),
    pageSize: String(size),
  }).toString();
  const path = `/api/organizations/${encodeURIComponent(organizationId)}/invitations`;
  const operationPath = `/api/organizations/${encodeURIComponent(organizationId)}/invitation-operations`;
  const storageKey = `ossie:invitation-create:${actorUserId}:${organizationId}`;
  const [authority, setAuthority] = useState<"admin" | "member" | "denied">(
    organizationRole,
  );
  const [draft, setDraft] = useState(q);
  const [result, setResult] = useState<InvitationPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmedQuery, setConfirmedQuery] = useState("");
  const [focusVersion, setFocusVersion] = useState(0);
  const [resultFocusVersion, setResultFocusVersion] = useState(0);
  const creationResultHeading = useRef<HTMLHeadingElement>(null);
  const focusAfterPage = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [role, setRole] = useState<"admin" | "member">(
    () => readInvitationOperation(storageKey, organizationId)?.role ?? "member",
  );
  const [recipientEmail, setRecipientEmail] = useState(() => readInvitationOperation(storageKey, organizationId)?.recipientEmail ?? "");
  const [recipientError, setRecipientError] = useState("");
  const [operation, setOperation] = useState<InvitationOperation | null>(() =>
    readInvitationOperation(storageKey, organizationId),
  );
  const [unknown, setUnknown] = useState(
    () => !!readInvitationOperation(storageKey, organizationId),
  );
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [created, setCreated] = useState<{
    invitation: Invitation;
    url: string | null;
    recovered?: boolean;
  } | null>(null);
  const [creationOpen, setCreationOpen] = useState(() => !!readInvitationOperation(storageKey, organizationId));
  const inviteTrigger = useRef<HTMLButtonElement>(null);
  const membersTab = params.get("tab") !== "invitations";
  function closeCreation() {
    if (blocked.current) return;
    setCreationOpen(false);
    setCreated(value => value?.recovered && !value.invitation.recipientEmail && value.invitation.status === "ready" ? { ...value, url: null } : null);
    setNotice(""); setActionError(""); setCopyFeedback("");
  }
  // Switching the shared page tab ends creation-only URL visibility just as
  // leaving the previous standalone invitation screen did.
  useEffect(() => { closeCreation(); }, [membersTab]);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [revoke, setRevoke] = useState<Invitation | null>(null);
  const [navigationNotice, setNavigationNotice] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const epoch = useRef(0);
  const readSequence = useRef(0);
  const blocked = useRef(unknown);
  const authorityRef = useRef(authority);
  const callbacks = useRef({ onSessionRefresh, onAccessLost });
  callbacks.current = { onSessionRefresh, onAccessLost };
  function focusHeading(heading: HTMLHeadingElement | null) {
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }
  useEffect(() => {
    if (!resultFocusVersion || authority !== "admin") return;
    const frame = requestAnimationFrame(() =>
      focusHeading(creationResultHeading.current),
    );
    return () => cancelAnimationFrame(frame);
  }, [resultFocusVersion, authority]);
  function clearOperation() {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      /* Recovery remains available during this visit. */
    }
    setOperation(null);
  }
  const acceptAuthority = useCallback(
    (next: "admin" | "member" | "denied") => {
      if (!alive.current) return;
      authorityRef.current = next;
      setAuthority(next);
      if (next !== "admin") {
        epoch.current++;
        readSequence.current++;
        blocked.current = false;
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          /* Storage may be disabled. */
        }
        setResult(null);
        setCreated(null);
        setCreationOpen(false);
        setRevoke(null);
        setNotice("");
        setError("");
        setActionError("");
        setCopyFeedback("");
        setOperation(null);
        setUnknown(false);
        setPending(false);
        setBusy(false);
        setNavigationNotice("");
        setLoading(false);
        if (next === "denied") callbacks.current.onAccessLost();
        else callbacks.current.onSessionRefresh();
      }
    },
    [storageKey],
  );
  const checkAuthority = useCallback(async () => {
    try {
      const session = await api<Session>("/api/session");
      if (!alive.current) return false;
      const organization =
        session.user?.id === actorUserId
          ? session.organizations.find((item) => item.id === organizationId)
          : undefined;
      const next = organization?.role ?? "denied";
      if (next !== "admin") acceptAuthority(next);
      return next === "admin";
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401)
        acceptAuthority("denied");
      return false;
    }
  }, [organizationId, actorUserId, acceptAuthority]);
  useEffect(() => {
    if (organizationRole !== "admin") acceptAuthority("member");
    else if (authorityRef.current === "member") {
      authorityRef.current = "admin";
      setAuthority("admin");
      setRetry((value) => value + 1);
    }
  }, [organizationRole, acceptAuthority]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      readSequence.current++;
    };
  }, []);
  function setBlocking(value: boolean) {
    if (authorityRef.current !== "admin") return;
    epoch.current++;
    readSequence.current++;
    blocked.current = value;
    setBusy(value);
    if (!value) {
      setNavigationNotice("");
      setRetry((v) => v + 1);
    }
  }
  useEffect(() => {
    function guard(event: Event) {
      if (blocked.current) {
        event.preventDefault();
        setNavigationNotice(
          "Check the invitation result before leaving or changing this collection.",
        );
      }
    }
    function unload(event: BeforeUnloadEvent) {
      if (blocked.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  const updateQuery = useCallback(
    (values: Record<string, string | number | null>, replace = false) => {
      if (blocked.current) {
        setNavigationNotice(
          "Check the invitation result before changing this collection.",
        );
        return;
      }
      const next = new URLSearchParams(location.search);
      for (const [key, value] of Object.entries(values))
        value === null || value === ""
          ? next.delete(key)
          : next.set(key, String(value));
      navigate(`${location.pathname}?${next}`, replace);
    },
    [],
  );
  useEffect(() => {
    setDraft(q);
  }, [q]);
  useEffect(() => {
    if (draft === q || blocked.current || authority !== "admin") return;
    const timeout = setTimeout(
      () => updateQuery({ invitationsQ: draft, invitationsPage: 1 }, true),
      300,
    );
    return () => clearTimeout(timeout);
  }, [draft, q, authority, updateQuery]);
  useEffect(() => {
    if (authority !== "admin" || blocked.current) return;
    const sequence = ++readSequence.current;
    const generation = epoch.current;
    setLoading(true);
    setError("");
    void api<InvitationPage>(`${path}?${query}`)
      .then((value) => {
        if (
          !alive.current ||
          readSequence.current !== sequence ||
          epoch.current !== generation
        )
          return;
        setConfirmedQuery(query);
        setResult(value);
        // Only an explicitly returned row can resolve retained recovery state;
        // absence from a filtered or paginated collection proves nothing.
        setCreated(current => {
          if (!current) return null;
          const row = value.invitations.find(item => item.id === current.invitation.id);
          return row && row.status !== "ready" ? null : current;
        });
        if (focusAfterPage.current) {
          focusAfterPage.current = false;
          setFocusVersion((value) => value + 1);
        }
        if (value.page !== page)
          updateQuery({ invitationsPage: value.page }, true);
      })
      .catch(async (failure) => {
        if (
          !alive.current ||
          readSequence.current !== sequence ||
          epoch.current !== generation
        )
          return;
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        ) {
          await checkAuthority();
          if (!alive.current || authorityRef.current !== "admin") return;
        }
        if (readSequence.current === sequence && epoch.current === generation) {
          setResult(null);
          setError(collectionReadError(failure, "invitations"));
        }
      })
      .finally(() => {
        if (
          alive.current &&
          readSequence.current === sequence &&
          epoch.current === generation
        )
          setLoading(false);
      });
  }, [authority, path, query, retry, page, updateQuery, checkAuthority]);
  useEffect(() => {
    async function fresh() {
      if (
        document.visibilityState !== "visible" ||
        authorityRef.current !== "admin"
      )
        return;
      if ((await checkAuthority()) && !blocked.current && alive.current)
        setRetry((v) => v + 1);
    }
    void fresh();
    window.addEventListener("focus", fresh);
    const interval = setInterval(fresh, 30000);
    return () => {
      window.removeEventListener("focus", fresh);
      clearInterval(interval);
    };
  }, [checkAuthority]);
  async function create() {
    if (
      blocked.current ||
      authorityRef.current !== "admin" ||
      (created?.recovered && !created.invitation.recipientEmail && created.invitation.status === "ready")
    )
      return;
    const recipient = recipientEmail.trim().toLowerCase();
    if (recipient && (recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))) {
      setRecipientError("Enter a valid email address.");
      document.getElementById("invitation-create-email")?.focus();
      return;
    }
    setRecipientError("");
    const proposal: InvitationOperation = {
      operationId: crypto.randomUUID(),
      recipientEmail: recipient,
      role,
      organizationId,
    };
    setOperation(proposal);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(proposal));
    } catch {
      /* Do not persist the creation-only URL. */
    }
    setPending(true);
    setBlocking(true);
    setActionError("");
    setNotice("");
    setCreated(null);
    setCopyFeedback("");
    const generation = epoch.current;
    let unresolved = false;
    try {
      const value = await api<{
        invitation: Invitation;
        url: string | null;
        recovered?: boolean;
      }>(path, { role: proposal.role, operationId: proposal.operationId, recipientEmail: proposal.recipientEmail });
      if (
        !alive.current ||
        epoch.current !== generation ||
        authorityRef.current !== "admin"
      )
        return;
      setCreated({
        invitation: value.invitation,
        url: value.url,
        recovered: value.recovered ?? false,
      });
      clearOperation();
      setUnknown(false);
      setResultFocusVersion((value) => value + 1);
      setNotice(
        value.invitation.recipientEmail
          ? `Invitation email queued for ${value.invitation.recipientEmail}. Delivery may take a moment.`
          : value.url
          ? "Invitation created. Copy the URL now; it cannot be retrieved later."
          : "Creation recovered.",
      );
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      if (failure instanceof ApiError && failure.fields?.recipientEmail) setRecipientError(failure.fields.recipientEmail);
      unresolved = invitationUnknown(failure);
      setUnknown(unresolved);
      if (!unresolved) clearOperation();
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        await checkAuthority();
      if (alive.current && authorityRef.current === "admin")
        setActionError(
          unresolved
            ? "The response was lost. This invitation may have been created. Check creation status before trying again."
            : invitationError(failure),
        );
    } finally {
      if (
        alive.current &&
        authorityRef.current === "admin" &&
        epoch.current === generation
      ) {
        setPending(false);
        setBlocking(unresolved);
      }
    }
  }
  async function checkCreation() {
    if (!operation || pending || authorityRef.current !== "admin") return;
    setPending(true);
    setBlocking(true);
    setActionError("");
    const generation = epoch.current;
    let unresolved = true;
    try {
      const value = await api<{ invitation: Invitation | null }>(
        `${operationPath}/${encodeURIComponent(operation.operationId)}`,
      );
      if (
        !alive.current ||
        epoch.current !== generation ||
        authorityRef.current !== "admin"
      )
        return;
      unresolved = false;
      setUnknown(false);
      setResultFocusVersion((value) => value + 1);
      clearOperation();
      setCreated(
        value.invitation
          ? { invitation: value.invitation, url: null, recovered: true }
          : null,
      );
      setNotice(
        value.invitation
          ? `Creation confirmed: ${invitationRole(value.invitation.role)} invitation ${value.invitation.id} is ${value.invitation.status}.`
          : "No invitation was created for this operation. You can review the role and create a new invitation.",
      );
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        await checkAuthority();
      if (alive.current && authorityRef.current === "admin")
        setActionError(invitationError(failure));
    } finally {
      if (
        alive.current &&
        authorityRef.current === "admin" &&
        epoch.current === generation
      ) {
        setPending(false);
        setBlocking(unresolved);
      }
    }
  }
  async function copy() {
    if (!created?.url || authorityRef.current !== "admin") return;
    const generation = epoch.current;
    try {
      await navigator.clipboard.writeText(created.url);
      if (
        alive.current &&
        authorityRef.current === "admin" &&
        epoch.current === generation
      )
        setCopyFeedback("Copied. Share this URL privately.");
    } catch {
      if (
        alive.current &&
        authorityRef.current === "admin" &&
        epoch.current === generation
      ) {
        setCopyFeedback(
          "Clipboard unavailable. Select the URL and copy it manually.",
        );
        urlInput.current?.select();
      }
    }
  }
  function openRevoke(row: Invitation, button: HTMLButtonElement) {
    if (!blocked.current) {
      trigger.current = button;
      setRevoke(row);
    }
  }
  function resolved(row: Invitation | null) {
    if (authorityRef.current !== "admin") return;
    if (created && revoke?.id === created.invitation.id) {
      if (!row || row.status !== "ready") {
        setCopyFeedback("");
        setNotice(
          row
            ? `Invitation ${row.id} is ${row.status}. You can create a replacement.`
            : "This invitation is no longer available. You can create a new invitation.",
        );
      }
      setCreated(
        row?.status === "ready"
          ? {
              invitation: row,
              recovered: created.recovered,
              url: created.url,
            }
          : null,
      );
    }
    setRetry((v) => v + 1);
  }
  if (authority !== "admin")
    return (
      <section className="workspace-card">
        <h2>
          {authority === "denied"
            ? "Organization access unavailable"
            : "Invitation management is restricted"}
        </h2>
        <p>
          {authority === "denied"
            ? "Your Organization access changed. Choose an available Organization."
            : `You are a Member of ${organizationName}. Ask an Organization Admin to manage invitation links.`}
        </p>
      </section>
    );
  const recoveredReady =
    created?.recovered && !created.invitation.recipientEmail && created.invitation.status === "ready";
  return (
    <div className="invitation-admin">
      <header className="invitation-page-heading">
        <div>
          <h1 className="workspace-page-title">Organization Members</h1>
        </div>
        <IconButton label="Invite member" ref={inviteTrigger} disabled={busy || unknown} onClick={() => {
          if (!created) { setNotice(""); setActionError(""); setCopyFeedback(""); }
          setCreationOpen(true);
        }}><InviteMemberIcon /></IconButton>
      </header>
      <Tabs value={membersTab ? "members" : "invitations"} onValueChange={value => {
        const next = new URLSearchParams(location.search);
        next.set("tab", String(value));
        navigate(`/?${next}`);
      }}>
        <TabsList aria-label="Member management">
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
        </TabsList>
      <TabsContent value={membersTab ? "members" : "invitations"}>
      {navigationNotice && (
        <p role="alert" className="form-error">
          {navigationNotice}
        </p>
      )}
      {membersTab && membersContent ? membersContent : <InvitationCollection
        result={result}
        loading={loading}
        stale={!!result && confirmedQuery !== query}
        error={error}
        busy={busy}
        unknown={unknown}
        q={q}
        draft={draft}
        filterRole={filterRole}
        status={status}
        sort={sort}
        query={query}
        focusVersion={focusVersion}
        onDraft={setDraft}
        onRetry={() => setRetry((value) => value + 1)}
        updateQuery={updateQuery}
        openRevoke={openRevoke}
        onPage={(value) => {
          if (blocked.current || value === page) return;
          focusAfterPage.current = true;
          updateQuery({ invitationsPage: value });
        }}
        onPageSize={(value) => {
          if (blocked.current || value === size) return;
          focusAfterPage.current = true;
          updateQuery({ invitationsPageSize: value, invitationsPage: 1 });
        }}
      />}
      </TabsContent>
      </Tabs>
      <Dialog open={creationOpen} onOpenChange={value => { if (!value) closeCreation(); }}>
        <DialogContent className="invitation-create-dialog" showCloseButton={!busy && !unknown}
          finalFocus={() => inviteTrigger.current}>
          <header className="invitation-create-header"><DialogTitle>{created?.invitation.recipientEmail ? "Email invitation" : created?.url ? "Invitation link ready" : "Invite member"}</DialogTitle>
          <DialogDescription>{created?.url
            ? "Copy and share this link privately before closing. It won't be shown again."
            : "Single-use link · expires in 7 days. Email it or copy a link to share privately."}</DialogDescription>
          </header>
          <div className="invitation-create-body"><div className="invitation-create-grid">

        {!created && <section className="invitation-card">
          <form
            className="invitation-form"
            id="invitation-create-form"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
            noValidate
          >
            <Field id="invitation-create-email" label="Email address (optional)"
              help="Leave blank to copy a link. Emailed invitations can only be accepted by this email address."
              error={recipientError}>
              <Input id="invitation-create-email" type="email" autoComplete="email" maxLength={254}
                value={recipientEmail} disabled={busy || unknown} aria-invalid={!!recipientError}
                aria-describedby={fieldDescription("invitation-create-email", "email", recipientError)}
                onChange={event => { setRecipientEmail(event.target.value); setRecipientError(""); setActionError(""); }} />
            </Field>
            <Field id="invitation-create-role" label="Organization role">
              <Select
                value={role}
                disabled={busy || unknown}
                onValueChange={(value) => {
                  if (value === "member" || value === "admin") setRole(value);
                }}
              >
                <SelectTrigger id="invitation-create-role">
                  <SelectValue>{invitationRole(role)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Member</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <p>
              Direct Project memberships are assigned separately.
            </p>

          </form>
          {unknown && (
            <div className="invitation-note">
              <p role="status">
                {pending
                  ? "Checking creation status…"
                  : "Creation is unconfirmed. Check the saved operation before creating another link."}
              </p>

            </div>
          )}
          {actionError && (
            <p role="alert" className="form-error">
              {actionError}
            </p>
          )}
        </section>}
        {(created || notice) && <section className="invitation-card" aria-label="Creation result">
          <h2
            className={created?.url ? "sr-only" : "invitation-section-heading"}
            ref={creationResultHeading}
            tabIndex={-1}
          >
            {created?.url
              ? "Copy your new invitation"
              : created
                ? created.recovered
                  ? "Recovered invitation"
                  : "Invitation identity"
                : "Share privately"}
          </h2>
          {notice && !created?.url && <p role="status">{notice}</p>}
          {created ? (
            <>
              <div className="invitation-created-summary">
              <strong>
                {invitationRole(created.invitation.role)} invitation
              </strong>
              <p>
                Expires {invitationDate(created.invitation.expiresAt)} ·{" "}
                <span
                  className="invitation-badge"
                  data-status={created.invitation.status}
                >
                  {created.invitation.status}
                </span>
              </p>
              </div>
              <p>Reference: <span className="invitation-identity">{created.invitation.id}</span></p>
              {created.invitation.recipientEmail && <p>
                Email to <strong>{created.invitation.recipientEmail}</strong> · {created.invitation.emailState === "accepted" ? "Accepted by email provider" : created.invitation.emailState === "failed" ? "Delivery failed; revoke and create a replacement" : created.invitation.emailState === "cancelled" ? "Email cancelled" : "Queued for delivery"}.
              </p>}
              {created.url ? (
                <>
                  <Field id="created-invitation-url" label="Invitation link">
                    <Input
                      id="created-invitation-url"
                      ref={urlInput}
                      value={created.url}
                      readOnly
                      onFocus={(event) => event.target.select()}
                    />
                  </Field>

                  {copyFeedback && <p role="status">{copyFeedback}</p>}
                </>
              ) : (
                <p>
                  {created.invitation.recipientEmail
                    ? "The recipient must sign in or create an account with this email address before accepting. Check the invitation list for the latest send status."
                    : created.recovered && created.invitation.status === "ready"
                    ? "This invitation is ready, but its link can no longer be retrieved. Revoke it before creating a replacement."
                    : "This URL is no longer available. Copied URLs remain usable until accepted, expired or revoked."}
                </p>
              )}

            </>
          ) : (
            <>
              <EmptyStateIllustration
                kind="links"
                className="invitation-share-art"
              />
              <p>
                Copy the URL after creation. Reloading or leaving this page
                hides it permanently.
              </p>
            </>
          )}
        </section>}
          </div></div>
          <footer className="invitation-create-footer">
            <IconButton label={created ? "Done" : "Cancel"} variant="neutral" disabled={busy || unknown} onClick={closeCreation}>{created ? <Check aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}</IconButton>
            {!created && (unknown ? <IconButton label="Check creation status" disabled={pending} onClick={() => void checkCreation()}><RefreshCw aria-hidden="true" /></IconButton>
              : <IconButton type="submit" form="invitation-create-form" label={pending ? "Creating invitation…" : recipientEmail.trim() ? "Send invitation" : "Create invitation"} disabled={busy || unknown || recoveredReady}>{recipientEmail.trim() ? <Send aria-hidden="true" /> : <Link2 aria-hidden="true" />}</IconButton>)}
            {created?.url && <IconButton label={`Copy invitation link reference ${created.invitation.id}`} disabled={busy} onClick={() => void copy()}><Copy aria-hidden="true" /></IconButton>}
            {created && <>
              {created.invitation.status === "ready" && (
                <IconButton
                  label="View invitation"
                  variant="neutral"
                  disabled={busy}
                  onClick={() => {
                    const id = created.invitation.id;
                    closeCreation();
                    const next = new URLSearchParams(location.search);
                    next.set("tab", "invitations");
                    next.set("invitationsQ", id);
                    next.set("invitationsPage", "1");
                    next.delete("invitationsRole");
                    next.delete("invitationsStatus");
                    navigate(`/?${next}`);
                  }}
                ><List aria-hidden="true" /></IconButton>
              )}
            </>}
          </footer>
        </DialogContent>
      </Dialog>
      {revoke && (
        <InvitationRevoke
          key={revoke.id}
          invitation={revoke}
          path={path}
          finalFocus={trigger}
          onClose={() => setRevoke(null)}
          onBusy={setBlocking}
          onAuthorityCheck={checkAuthority}
          onResolved={resolved}
        />
      )}
    </div>
  );
}
