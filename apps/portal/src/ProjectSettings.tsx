import { canManageProjectContent } from "@ossie/shared";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, CancelChangesActionIcon, SaveChangesActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { TransferOwnershipIcon } from "@ossie/ui/components/member-action-icons";
import { FileText, Users, Link, RefreshCw, FilePenLine, Trash2 } from "lucide-react";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { api, ApiError, formErrorMessage } from "./api";
import type { Project } from "./projects-api";
import { beforeNavigateEvent, type NavigationRequest } from "./navigation";
import "./project-settings.css";
import "./document-option-dialog.css";
import { ProjectLifecycle } from "./ProjectLifecycle";
import type { ProjectLifecycleState } from "./project-lifecycle-types";

type Proposal = { name: string; description: string };
type Attempt =
  { kind: "details"; proposal: Proposal } | { kind: "slug"; slug: string };
type Conflict = { kind: Attempt["kind"]; current: Project };
const canControlProject = (project: Project) => project.role === "admin" || project.role === "owner";
const identity = (project: Project): Proposal => ({
  name: project.name,
  description: project.description,
});
const unknownOutcome = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";

export function ProjectSettings({
  project,
  onProject,
  onBack,
  onAccessLost,
  onTransferOwnership,
  onLifecycle,
  onLifecycleAccessLost,
}: {
  project: Project;
  onProject: (project: Project) => void;
  onBack: () => void;
  onAccessLost: () => void;
  onTransferOwnership: () => void;
  onLifecycle: (state: ProjectLifecycleState) => void;
  onLifecycleAccessLost: () => void;
}) {
  const [current, setCurrent] = useState<Project | null>(null);
  const [proposal, setProposal] = useState<Proposal>(identity(project));
  const [slug, setSlug] = useState(project.slug);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [denied, setDenied] = useState(false);
  const [pending, setPending] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const lifecycleBusyRef = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [slugOpen, setSlugOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const mounted = useRef(false);
  const readGeneration = useRef(0);
  const rejectedAccessRead = useRef<AbortController | null>(null);
  const permissionRefresh = useRef<() => void>(() => {});
  const requestedNavigation = useRef<(() => void) | null>(null);
  const navigationFocus = useRef<HTMLElement | null>(null);
  const keepEditingButton = useRef<HTMLButtonElement>(null);
  const allowNavigation = useRef(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const focusRejectedResult = useRef(false);
  useLayoutEffect(() => {
    if (focusRejectedResult.current && error && !pending && !slugOpen) {
      focusRejectedResult.current = false;
      resultRef.current?.focus();
    }
  }, [error, pending, slugOpen]);
  const slugRef = useRef<HTMLInputElement | null>(null);
  const callbacks = useRef({ onProject, onAccessLost });
  callbacks.current = { onProject, onAccessLost };
  const path = `/api/projects/${project.id}`;
  const canEdit = !!current && canManageProjectContent(current.role);
  const canControl = !!current && canControlProject(current);
  const dirty =
    !!current &&
    (proposal.name !== current.name ||
      proposal.description !== current.description);
  const slugDirty = !!current && slug !== current.slug;
  const blocked =
    pending || lifecycleBusy || !!attempt || !!conflict || permissionError;
  const live = useRef({ current, proposal, slug, slugOpen, pending, attempt });
  live.current = { current, proposal, slug, slugOpen, pending, attempt };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      readGeneration.current += 1;
      rejectedAccessRead.current?.abort();
    };
  }, []);

  function accessLost(failure: unknown) {
    if (
      failure instanceof ApiError &&
      [401, 403, 404].includes(failure.status)
    ) {
      setDenied(true);
      setCurrent(null);
      setProposal({ name: "", description: "" });
      setSlug("");
      setSlugOpen(false);
      setAttempt(null);
      setConflict(null);
      setError("");
      callbacks.current.onAccessLost();
      return true;
    }
    return false;
  }
  function confirmProject(next: Project) {
    setCurrent(next);
    if (!canControlProject(next)) {
      setSlugOpen(false);
      setSlug(next.slug);
      setConflict(previous => previous?.kind === "slug" ? null : previous);
    }
    callbacks.current.onProject(next);
  }
  function focusFields(next: Record<string, string>) {
    setFields(next);
    const id = Object.keys(next)[0];
    if (id)
      requestAnimationFrame(() =>
        document.getElementById(id === "slug" && slugOpen ? "project-slug-review-error" : `project-${id}`)?.focus(),
      );
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    setDenied(false);
    setCurrent(null);
    api<{ project: Project }>(path)
      .then((result) => {
        if (!active) return;
        setCurrent(result.project);
        setProposal(identity(result.project));
        setSlug(result.project.slug);
        callbacks.current.onProject(result.project);
      })
      .catch((failure) => {
        if (!active) return;
        if (!accessLost(failure)) setLoadError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);
  useEffect(() => {
    let active = true;
    let reading = false;
    async function refreshAccess() {
      if (
        !active ||
        reading ||
        !live.current.current ||
        live.current.pending ||
        lifecycleBusyRef.current
      )
        return;
      reading = true;
      const generation = readGeneration.current;
      try {
        const { project: latest } = await api<{ project: Project }>(path);
        // A read started before our save cannot replace its confirmed result.
        if (
          !active ||
          !mounted.current ||
          generation !== readGeneration.current ||
          live.current.pending ||
          lifecycleBusyRef.current
        )
          return;
        const snapshot = live.current;
        const previous = snapshot.current!;
        setPermissionError(false);
        setError((message) =>
          message ===
          "Project access could not be refreshed. Check the latest settings before making another change."
            ? ""
            : message,
        );
        const changed = latest.revision !== previous.revision;
        const detailsEdited =
          snapshot.proposal.name !== previous.name ||
          snapshot.proposal.description !== previous.description;
        const slugEdited = canControlProject(latest) && snapshot.slug !== previous.slug;
        confirmProject(latest);
        // Preserve actual edits, while untouched fields follow the new saved baseline.
        if (changed && !detailsEdited && snapshot.attempt?.kind !== "details")
          setProposal(identity(latest));
        if (changed && !slugEdited && snapshot.attempt?.kind !== "slug")
          setSlug(latest.slug);
        if (latest.role === "member") {
          setSlugOpen(false);
          setConflict(null);
          // Keep local edits for a possible restored role, but never show them as saved values.
          if (previous.role !== "member")
            setNotice("Your role is now Member. These settings are read-only.");
        } else if (
          (changed || previous.role === "member") &&
          (detailsEdited || slugEdited)
        ) {
          setConflict({
            kind: slugEdited ? "slug" : "details",
            current: latest,
          });
          setError(
            "Newer settings are available. Your proposal is preserved; review both before saving.",
          );
        } else if (changed && !snapshot.attempt) {
          setProposal(identity(latest));
          setSlug(latest.slug);
          setNotice("The latest Project settings are shown.");
        }
      } catch (failure) {
        if (
          !active ||
          !mounted.current ||
          generation !== readGeneration.current ||
          live.current.pending ||
          lifecycleBusyRef.current
        )
          return;
        if (!accessLost(failure)) {
          setPermissionError(true);
          setError(
            "Project access could not be refreshed. Check the latest settings before making another change.",
          );
        }
      } finally {
        reading = false;
      }
    }
    const refresh = () => {
      void refreshAccess();
    };
    permissionRefresh.current = refresh;
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [path]);
  useEffect(() => {
    if (!dirty && !slugDirty && !attempt) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, slugDirty, attempt]);

  useEffect(() => {
    function guard(event: Event) {
      if (allowNavigation.current) return;
      const navigation = event as NavigationRequest;
      if (pending || lifecycleBusyRef.current) {
        event.preventDefault();
        setNotice(
          "Wait for the pending request to finish before leaving settings.",
        );
        return;
      }
      if (
        (dirty || slugDirty || attempt) &&
        typeof navigation.detail?.proceed === "function"
      ) {
        event.preventDefault();
        navigationFocus.current = document.activeElement instanceof HTMLElement
          ? document.activeElement : null;
        requestedNavigation.current = navigation.detail.proceed;
        setDiscardOpen(true);
      }
    }
    window.addEventListener(beforeNavigateEvent, guard);
    return () => window.removeEventListener(beforeNavigateEvent, guard);
  }, [pending, dirty, slugDirty, attempt]);
  function dismissDiscard() {
    requestedNavigation.current = null;
    setDiscardOpen(false);
  }
  function confirmLeave() {
    const proceed = requestedNavigation.current || onBack;
    requestedNavigation.current = null;
    // proceed is already accepted. A failed shell request may leave this form
    // mounted, so subsequent navigation must still protect its local proposal.
    setDiscardOpen(false);
    proceed();
  }
  async function retryLoad() {
    if (pending) return;
    setLoading(true);
    setLoadError("");
    try {
      const result = await api<{ project: Project }>(path);
      if (!mounted.current) return;
      confirmProject(result.project);
      setProposal(identity(result.project));
      setSlug(result.project.slug);
    } catch (failure) {
      if (!accessLost(failure)) setLoadError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }
  async function failureState(failure: unknown, submitted: Attempt) {
    if (failure instanceof ApiError && failure.status === 403) {
      // A denied management write does not prove loss of Project read access.
      // Keep the save pending until this read confirms the surviving surface.
      const abort = new AbortController();
      rejectedAccessRead.current = abort;
      const timeout = setTimeout(() => abort.abort(), 30_000);
      try {
        const { project: latest } = await api<{ project: Project }>(path, undefined, abort.signal);
        if (!mounted.current) return;
        confirmProject(latest);
        setPermissionError(false);
        setConflict((submitted.kind === "details" ? latest.role !== "member" : canControlProject(latest)) && current && latest.revision !== current.revision
          ? {kind: submitted.kind, current: latest} : null);
        setError(latest.role === "member"
          ? "Couldn't save Project settings. Check your Project permissions and try again."
          : `Couldn't save Project settings. ${errorMessage(failure)}`);
      } catch (readFailure) {
        if (!mounted.current || accessLost(readFailure)) return;
        setPermissionError(true);
        setError("Couldn't save Project settings. The save was rejected, and current access couldn't be checked. Check the latest settings before trying again.");
      }
      finally {
        clearTimeout(timeout);
        if (rejectedAccessRead.current === abort) rejectedAccessRead.current = null;
      }
      focusRejectedResult.current = true;
      return;
    }
    if (accessLost(failure)) return;
    focusFields(failure instanceof ApiError ? failure.fields : {});
    const newer =
      failure instanceof ApiError
        ? (failure.data.project as Project | undefined)
        : undefined;
    if (failure instanceof ApiError && failure.status === 409 && newer) {
      confirmProject(newer);
      // Slug editing starts only after details are saved or canceled.
      if (submitted.kind === "slug") setProposal(identity(newer));
      setConflict({ kind: submitted.kind, current: newer });
      setError(
        "This Project changed while you were editing. Review the newer saved values and your proposal before saving again.",
      );
    } else if (unknownOutcome(failure)) {
      setAttempt(submitted);
      setError(
        "The result is unconfirmed. Your proposal is preserved. Check the saved settings before trying again.",
      );
    } else setError(failure instanceof ApiError ? formErrorMessage(failure) : errorMessage(failure));
  }
  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    if (!current || !canEdit || blocked || !dirty || slugDirty) return;
    const validation: Record<string, string> = {};
    if (!proposal.name.trim() || proposal.name.trim().length > 120)
      validation.name = "Enter a Project name of 1–120 characters.";
    focusFields(validation);
    setError("");
    setNotice("");
    if (Object.keys(validation).length) return;
    const submitted: Attempt = {
      kind: "details",
      proposal: {
        name: proposal.name.trim(),
        description: proposal.description,
      },
    };
    readGeneration.current += 1;
    live.current.pending = true;
    setPending(true);
    try {
      const result = await api<{ project: Project }>(`${path}/settings`, {
        ...submitted.proposal,
        revision: current.revision,
      });
      if (!mounted.current) return;
      confirmProject(result.project);
      setProposal(identity(result.project));
      setSlug(result.project.slug);
      setNotice("Project details saved.");
    } catch (failure) {
      if (mounted.current) await failureState(failure, submitted);
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  function validateSlugProposal() {
    const canonical = slug.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(canonical) || canonical.length < 2 || canonical.length > 63) {
      focusFields({ slug: "Use 2–63 lowercase letters, numbers, and single hyphens." });
      return null;
    }
    return canonical;
  }
  function reviewSlug() {
    if (!current || !canControl || blocked || dirty || !slugDirty) return;
    if (!validateSlugProposal()) return;
    setFields({}); setError(""); setSlugOpen(true);
  }
  async function saveSlug(event: FormEvent) {
    event.preventDefault();
    if (!current || !canControl || blocked || !slugDirty || !slugOpen) return;
    const canonical = validateSlugProposal();
    if (!canonical) return;
    const submitted: Attempt = { kind: "slug", slug: canonical };
    readGeneration.current += 1;
    live.current.pending = true;
    setPending(true);
    setError("");
    setNotice("");
    setFields({});
    try {
      const result = await api<{ project: Project }>(`${path}/slug`, {
        slug: canonical,
        revision: current.revision,
        confirmation: true,
      });
      if (!mounted.current) return;
      confirmProject(result.project);
      setProposal(identity(result.project));
      setSlug(result.project.slug);
      setSlugOpen(false);
      setNotice("Project URL slug saved.");
    } catch (failure) {
      if (mounted.current) await failureState(failure, submitted);
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  async function reconcile() {
    if (!attempt || pending) return;
    const submitted = attempt;
    readGeneration.current += 1;
    live.current.pending = true;
    setPending(true);
    setError("");
    try {
      const { project: latest } = await api<{ project: Project }>(path);
      if (!mounted.current) return;
      confirmProject(latest);
      if (submitted.kind === "slug") setProposal(identity(latest));
      setAttempt(null);
      setPermissionError(false);
      if (latest.role === "member") {
        setProposal(identity(latest));
        setSlug(latest.slug);
        setSlugOpen(false);
        setConflict(null);
        setNotice(
          submitted.kind === "slug"
            ? "Only the Project Owner and Organization Admins can change the URL."
            : "Ask the Project Owner, a Project Admin or an Organization Admin to change Project details.",
        );
        return;
      }
      const matches =
        submitted.kind === "details"
          ? latest.name === submitted.proposal.name &&
            latest.description === submitted.proposal.description
          : latest.slug === submitted.slug;
      if (submitted.kind === "slug" && !canControlProject(latest) && !matches) {
        setNotice("The URL change was not saved. Ask the Project Owner or an Organization Admin to change the URL.");
        return;
      }
      if (matches) {
        if (submitted.kind === "details") setProposal(identity(latest));
        else {
          setSlug(latest.slug);
          setSlugOpen(false);
        }
        setConflict(null);
        setNotice("The server confirms your proposed settings are saved.");
      } else {
        setConflict({ kind: submitted.kind, current: latest });
        setError(
          "The saved settings differ from your proposal. Review both before retrying.",
        );
      }
    } catch (failure) {
      if (mounted.current && !accessLost(failure))
        setError(errorMessage(failure));
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  function useCurrent() {
    if (!current) return;
    if (conflict?.kind === "slug") setSlug(current.slug);
    else setProposal(identity(current));
    setConflict(null);
    setError("");
    setFields({});
  }
  const recovery = (
    <>
      {error && (
        <div className="ossie-alert" role="alert" tabIndex={-1} ref={resultRef} id="project-settings-result">
          {error}
        </div>
      )}
      {permissionError && (
        <IconButton label="Check latest settings" type="button" disabled={pending} onClick={() => permissionRefresh.current()}><RefreshCw aria-hidden="true" /></IconButton>
      )}
      {attempt && (
        <IconButton label={pending ? "Checking saved settings…" : "Check saved settings"} type="button" disabled={pending} onClick={() => void reconcile()}><RefreshCw aria-hidden="true" /></IconButton>
      )}
      {conflict && (
        <section
          className="project-settings-conflict"
          aria-label="Review concurrent changes"
        >
          <h3>Newer saved values</h3>
          {conflict.kind === "details" ? (
            <>
              <p>
                <strong>Name:</strong> {conflict.current.name}
              </p>
              <p className="project-settings-description">
                <strong>Description:</strong>{" "}
                {conflict.current.description || "No description"}
              </p>
              <h3>Your proposal</h3>
              <p>
                <strong>Name:</strong> {proposal.name}
              </p>
              <p className="project-settings-description">
                <strong>Description:</strong>{" "}
                {proposal.description || "No description"}
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>Saved URL slug:</strong> {conflict.current.slug}
              </p>
              <p>
                <strong>Your proposal:</strong> {slug}
              </p>
            </>
          )}
          <div className="project-settings-actions">
            <IconButton label="Use current values" type="button" variant="neutral" onClick={useCurrent}><RefreshCw aria-hidden="true" /></IconButton>
            {canEdit && (
              <IconButton label="Keep my proposal for review"
                type="button"
                onClick={() => {
                  setConflict(null);
                  setError("");
                  setNotice(
                    "Proposal kept. Review it, then save explicitly against the latest settings.",
                  );
                }}
              ><FilePenLine aria-hidden="true" /></IconButton>
            )}
          </div>
        </section>
      )}
    </>
  );

  if (denied)
    return (
      <section className="project-settings-state">
        <h1>Project unavailable</h1>
        <p>You no longer have access to these settings.</p>
        <IconButton label="Back to Projects" onClick={onBack}><BackActionIcon /></IconButton>
      </section>
    );
  if (loading)
    return (
      <section className="project-settings-state" aria-busy="true">
        <h1 className="workspace-page-title" ref={headingRef} tabIndex={-1}>Project Settings</h1>
        <p role="status">Loading the latest Project details and Owner…</p>
        <div className="project-settings-skeleton" />
        <div className="project-settings-skeleton" />
      </section>
    );
  if (!current || loadError)
    return (
      <section className="project-settings-state">
        <h1>Settings couldn't load</h1>
        <p className="ossie-alert" role="alert">
          {loadError || "The latest settings are unavailable."}
        </p>
        <div className="project-settings-actions">
          <IconButton label="Retry settings" onClick={() => void retryLoad()}><RefreshCw aria-hidden="true" /></IconButton>
          <IconButton label="Back to Project" variant="neutral" onClick={onBack}><BackActionIcon /></IconButton>
        </div>
      </section>
    );
  return (
    <section className="project-settings">
      <header className="project-settings-heading">
        <div>
          <h1 className="workspace-page-title" ref={headingRef} tabIndex={-1}>Project Settings</h1>
        </div>
        {(pending || attempt || dirty || slugDirty) && (
          <span className="role-badge">
            {pending ? "Saving / checking" : attempt ? "Update unconfirmed" : "Unsaved changes"}
          </span>
        )}
      </header>
      {pending && (
        <p className="project-settings-note" role="status">
          Waiting for Ossie to confirm the result. Keep this page open.
        </p>
      )}
      {notice && (
        <p className="project-settings-note" role="status">
          {notice}
        </p>
      )}
      {!slugOpen && recovery}
      {!canEdit && (
        <p className="project-settings-note">
          Your role is Member. Ask {current.owner.name}, a Project Admin or an Organization Admin
          to change Project details.
        </p>
      )}
        <form
          className="project-settings-card"
          onSubmit={saveDetails}
          noValidate
        >
          <h2 className="project-settings-section-title"><FileText aria-hidden="true" />Project details</h2>
          <div className="project-settings-details-layout">
          <div className="project-settings-fields">
          <Field
            id="project-name"
            label="Project name"
            help="Required. Renaming keeps the same Project and its URL slug."
            error={fields.name}
          >
            <Input
              id="project-name"
              value={canEdit ? proposal.name : current.name}
              maxLength={120}
              required
              readOnly={!canEdit || blocked || slugOpen || slugDirty}
              aria-invalid={!!fields.name}
              aria-describedby={fieldDescription(
                "project-name",
                "help",
                fields.name,
              )}
              onChange={(event) =>
                setProposal({ ...proposal, name: event.target.value })
              }
            />
          </Field>
          <Field
            id="project-description"
            label="Description"
            help="Optional. Preserve the details your teammates need."
            error={fields.description}
          >
            <Textarea
              id="project-description"
              value={canEdit ? proposal.description : current.description}
              rows={3}
              readOnly={!canEdit || blocked || slugOpen || slugDirty}
              aria-invalid={!!fields.description}
              aria-describedby={fieldDescription(
                "project-description",
                "help",
                fields.description,
              )}
              onChange={(event) =>
                setProposal({ ...proposal, description: event.target.value })
              }
            />
          </Field>
          {canEdit && (
            <div className="project-settings-actions">
              <IconButton
                label="Cancel changes"
                type="button"
                variant="neutral"
                disabled={!dirty || blocked || slugOpen || slugDirty}
                onClick={() => {
                  setProposal(identity(current));
                  setError("");
                  setFields({});
                  setNotice("");
                }}
              >
                <CancelChangesActionIcon />
              </IconButton>
              <IconButton label={pending ? "Saving…" : "Save changes"} type="submit" disabled={!dirty || blocked || slugOpen || slugDirty}><SaveChangesActionIcon /></IconButton>
            </div>
          )}
          </div>
          <section className="project-settings-url">
            <h3 id="project-slug-label"><Link aria-hidden="true" />URL slug</h3>
            <p>Used for new shared links. Existing link URLs stay unchanged.</p>
            <div>
              <Input id="project-slug" ref={slugRef} value={canControl ? slug : current.slug} maxLength={63} aria-label="URL slug"
                readOnly={!canControl || blocked || dirty || slugOpen} aria-invalid={!!fields.slug}
                aria-describedby={fieldDescription("project-slug", undefined, fields.slug)}
                onChange={event => { setSlug(event.target.value); setFields({}); }}
                onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); reviewSlug(); } }} />
              {fields.slug && <p id="project-slug-error" className="field-error">{fields.slug}</p>}
            </div>
            {canControl && dirty && <p>Save or cancel Project details before changing the URL slug.</p>}
            {canControl && <div className="project-settings-actions">
              <IconButton type="button" variant="neutral" label="Cancel URL change" disabled={blocked || !slugDirty || slugOpen}
                onClick={() => { setSlug(current.slug); setFields({}); setError(""); setNotice(""); }}><CancelChangesActionIcon /></IconButton>
              <IconButton type="button" label="Save URL slug" disabled={blocked || dirty || !slugDirty || slugOpen} onClick={reviewSlug}><SaveChangesActionIcon /></IconButton>
            </div>}
          </section>
          </div>
        </form>
        <div className="project-settings-management">
          <section className="project-settings-card">
            <h2 className="project-settings-section-title"><Users aria-hidden="true" />Ownership</h2>
            <div className="project-settings-owner">
              <strong>{current.owner.name}</strong>
              <span className="role-badge">Owner</span>
            </div>
            <p className="project-settings-helper">
              Only the Owner and Organization Admins can transfer ownership.
            </p>
            {canControl && (
              <IconButton
                label="Transfer ownership"
                variant="neutral"
                disabled={blocked}
                onClick={onTransferOwnership}
              >
                <TransferOwnershipIcon />
              </IconButton>
            )}
          </section>
      {canControl && (
        <ProjectLifecycle
          projectId={current.id}
          mode="danger"
          disabled={blocked || dirty || slugDirty || slugOpen}
          disabledReason={
            dirty || slugDirty || slugOpen
              ? "Save or cancel your settings edits before deleting this Project."
              : undefined
          }
          onStatus={(state) => {
            // Confirmed deletion makes this editor unavailable, including any stale local proposal.
            if (state.state === "deleted") allowNavigation.current = true;
            onLifecycle(state);
          }}
          onAccessLost={onLifecycleAccessLost}
          onBusy={(value) => {
            lifecycleBusyRef.current = value;
            readGeneration.current++;
            setLifecycleBusy(value);
          }}
        />
      )}
      </div>
      <Dialog
        open={slugOpen}
        onOpenChange={(open) => {
          if (!open && !pending && !attempt && !conflict) {
            setSlugOpen(false);
            setError("");
            setFields({});
          }
        }}
      >
        <DialogContent
          className="project-settings-dialog project-settings-slug-dialog"
          finalFocus={slugRef}
          showCloseButton={!blocked}
        >
          <DialogTitle>Change Project URL slug?</DialogTitle>
          <DialogDescription>
            This slug will be used for new shared links. Existing shared links
            keep their URLs.
          </DialogDescription>
          {recovery}
          <form onSubmit={saveSlug} noValidate>
            <p>New URL slug: <strong>{slug.trim().toLowerCase()}</strong></p>
            {fields.slug && <p id="project-slug-review-error" className="field-error" role="alert" tabIndex={-1}>{fields.slug}</p>}
            <div className="project-settings-actions">
              <IconButton
                label="Cancel"
                type="button"
                variant="neutral"
                disabled={blocked}
                onClick={() => {
                  setSlugOpen(false);
                  setError("");
                  setFields({});
                }}
              >
                <BackActionIcon />
              </IconButton>
              <IconButton label={pending ? "Changing…" : "Confirm URL change"} type="submit" disabled={blocked || !slugDirty}>
                <SaveChangesActionIcon />
              </IconButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={discardOpen}
        onOpenChange={(open) => {
          if (!open) dismissDiscard();
        }}
      >
        <DialogContent className="project-settings-dialog document-option-dialog" initialFocus={keepEditingButton} finalFocus={() =>
          navigationFocus.current?.isConnected ? navigationFocus.current : headingRef.current
        }>
          <header className="document-option-header"><DialogTitle>Leave these settings?</DialogTitle></header>
          <div className="document-option-body"><DialogDescription>
            {attempt
              ? "The last save is unconfirmed. Leaving discards the local proposal; it does not undo a save that may already have committed."
              : "Your unsaved changes will be lost."}
          </DialogDescription></div>
          <footer className="project-settings-actions document-option-footer">
            <IconButton label="Keep editing" ref={keepEditingButton} variant="neutral" onClick={dismissDiscard}><BackActionIcon /></IconButton>
            <IconButton label="Discard changes" variant="danger" onClick={confirmLeave}><Trash2 aria-hidden="true" /></IconButton>
          </footer>
        </DialogContent>
      </Dialog>
    </section>
  );
}
