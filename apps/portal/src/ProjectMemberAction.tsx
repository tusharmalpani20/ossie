import "./project-action-dialog.css";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { InviteMemberIcon, ManageRoleIcon, RemoveMemberIcon, TransferOwnershipIcon } from "@ossie/ui/components/member-action-icons";
import { BackActionIcon, EditActionIcon, PreviewActionIcon, RefreshAnalyticsIcon, SearchActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { api, ApiError } from "./api";
import { ProjectMemberRole } from "./ProjectMemberRole";
import type { Project } from "./projects-api";
import {
  failureMessage,
  canAssignRoles,
  isRegularMember,
  roleName,
  type AssignableRole,
  type Candidate,
  type Member,
  type MemberAction,
  type MembershipPage,
} from "./project-members-types";

export function ProjectMemberAction({
  action,
  project,
  onClose,
  onBusy,
  onProject,
  onDenied,
  onComplete,
  onRejected,
}: {
  action: MemberAction;
  project: Project;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onProject: (project: Project) => void;
  onDenied: () => void;
  onComplete: (message: string) => void;
  onRejected: (message: string) => void;
}) {
  const [selected, setSelected] = useState<Candidate | null>(
    "member" in action ? action.member : null,
  );
  const [role, setRole] = useState<AssignableRole>(action.kind === "role" ? action.role : "member");
  const canAssign = canAssignRoles(project);
  const allowed = canAssign || (project.role === "project_admin" && (
    action.kind === "add" && role === "member" ||
    action.kind === "remove" && isRegularMember(action.member)
  ));
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<MembershipPage<Candidate> | null>(null);
  const [loading, setLoading] = useState(!("member" in action));
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [review, setReview] = useState("member" in action);
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState("");
  const [expectedOwner, setExpectedOwner] = useState(project.owner);
  const mounted = useRef(false);
  const rejectedToParent = useRef(false);
  const reading = useRef(0);
  const inFlight = useRef(false);
  const focusAfterPage = useRef(false);
  const focusCandidateSearch = useRef(false);
  const candidateSearch = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAddEntry = useCallback((popup: HTMLDivElement | null) => {
    // Establish focus before the first native Tab, even while the library's
    // initial-focus frame is queued. Candidate readiness must not refocus it.
    if (action.kind !== "add" || !popup || !document.hasFocus() || popup.contains(document.activeElement)) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [action.kind]);
  const callbacks = useRef({ onProject, onDenied, onBusy, onComplete });
  callbacks.current = { onProject, onDenied, onBusy, onComplete };
  const path = `/api/projects/${project.id}`;
  const ownerChanged =
    action.kind === "transfer" && expectedOwner.id !== project.owner.id;
  const blocked = pending || unknown;
  useEffect(() => {
    if (focusCandidateSearch.current && !review && !unknown) {
      focusCandidateSearch.current = false;
      candidateSearch.current?.focus();
    }
  }, [review, unknown, retry]);
  useEffect(() => {
    // A refreshed roster can withdraw the ability to grant admin access mid-review.
    if (!blocked && !canAssign && action.kind === "add" && role === "admin") {
      setReview(false);
      setRole("member");
      setError("Your permissions changed. You can only add Project Members.");
    }
  }, [action.kind, blocked, canAssign, role]);
  function reviewCandidates() {
    // Ownership is a reviewed pair. A fresh Owner review requires a fresh
    // eligible choice; never expose the previous candidate page as current.
    setSelected(null);
    setResult(null);
    setLoading(true);
    setLoadError("");
    setReview(false);
    focusCandidateSearch.current = true;
    setRetry(value => value + 1);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reading.current++;
    };
  }, []);
  useEffect(() => {
    if (search === query || blocked) return;
    const timer = window.setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, query, blocked]);
  // Candidate denial can mean management power ended while roster access remains.
  async function reconcileAccess(): Promise<Project | null> {
    try {
      const next = (await api<{ project: Project }>(path)).project;
      if (!mounted.current) return null;
      callbacks.current.onProject(next);
      return next;
    } catch (failure) {
      if (
        mounted.current &&
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        callbacks.current.onDenied();
      throw failure;
    }
  }
  useEffect(() => {
    if ("member" in action || blocked) return;
    let active = true;
    const token = ++reading.current;
    setLoading(true);
    setLoadError("");
    api<MembershipPage<Candidate>>(
      `${path}/member-candidates?${new URLSearchParams({ kind: action.kind, q: query, page: String(page), pageSize: String(pageSize) })}`,
    )
      .then((next) => {
        if (!active || token !== reading.current || inFlight.current) return;
        setResult(next);
        callbacks.current.onProject(next.project);
        if (next.page !== page) setPage(next.page);
        if (focusAfterPage.current) {
          focusAfterPage.current = false;
          requestAnimationFrame(() =>
            document.getElementById("member-candidate-results")?.focus(),
          );
        }
      })
      .catch(async (failure) => {
        if (!active || token !== reading.current || inFlight.current) return;
        setResult(null);
        setLoadError(failureMessage(failure));
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        ) {
          try {
            await reconcileAccess();
          } catch {
            /* The original read error remains visible. */
          }
        }
      })
      .finally(() => {
        if (active && token === reading.current) setLoading(false);
      });
    return () => {
      active = false;
      reading.current++;
    };
  }, [action.kind, path, query, page, pageSize, retry, blocked]);
  function begin() {
    if (inFlight.current) return false;
    // Transfer disables every action while pending. Keep its focus on a stable
    // dialog title now, rather than taking focus back after a response arrives.
    const title = heading.current;
    if (action.kind === "transfer" && document.hasFocus() && title?.closest('[role="dialog"]')?.contains(document.activeElement)) {
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    inFlight.current = true;
    reading.current++;
    setPending(true);
    setError("");
    callbacks.current.onBusy(true);
    return true;
  }
  function finish(remainsUnknown: boolean) {
    inFlight.current = false;
    if (!mounted.current) return;
    setPending(false);
    setUnknown(remainsUnknown);
    callbacks.current.onBusy(remainsUnknown);
  }
  async function send() {
    if (
      !selected ||
      unknown ||
      ownerChanged ||
      !allowed ||
      !begin()
    )
      return;
    let uncertain = false;
    try {
      const endpoint =
        action.kind === "transfer"
          ? `${path}/ownership`
          : action.kind === "add"
            ? `${path}/members`
            : `${path}/members/${selected.userId}/${action.kind}`;
      const payload =
        action.kind === "transfer"
          ? { userId: selected.userId, expectedOwnerId: expectedOwner.id }
          : action.kind === "add"
            ? { userId: selected.userId, role }
            : action.kind === "role"
              ? { expectedRole: action.member.role, role }
              : { expectedRole: action.member.role };
      const next = await api<{ project: Project }>(endpoint, payload);
      if (!mounted.current) return;
      callbacks.current.onProject(next.project);
      callbacks.current.onComplete(
        action.kind === "transfer"
          ? `${selected.name} is now the Project Owner. ${expectedOwner.name} remains a direct Project Member.`
          : action.kind === "remove"
            ? `${selected.name} was removed from this Project.`
            : action.kind === "role"
              ? `${selected.name} is now a ${roleName(role)}.`
              : `${selected.name} was added as a ${roleName(role)}.`,
      );
    } catch (failure) {
      if (!mounted.current) return;
      uncertain =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      const conflictProject =
        failure instanceof ApiError && failure.status === 409 && failure.data.project
          ? failure.data.project as Project : null;
      // The detailed previous/current Owner alert owns this conflict and its
      // recovery action. Keep every other rejection or uncertain error visible.
      const ownerConflict = action.kind === "transfer" && conflictProject &&
        conflictProject.owner.id !== expectedOwner.id;
      setError(
        ownerConflict ? "" : uncertain
          ? "The connection ended before we could confirm the change. Check the current server state before retrying."
          : failureMessage(failure),
      );
      if (conflictProject) callbacks.current.onProject(conflictProject);
      if ("member" in action && failure instanceof ApiError && [403, 404, 409].includes(failure.status)) {
        rejectedToParent.current = true;
        onRejected(failureMessage(failure));
        return;
      }
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      ) {
        try {
          const next = await reconcileAccess();
          if (next?.role === "member" && action.kind === "add" && failure.status === 403) {
            // The dialog is retired with management access; its parent owns
            // the rejected result so the readable roster cannot erase it.
            rejectedToParent.current = true;
            onRejected("Couldn't add this member. Check your Project permissions and try again.");
          }
        } catch {
          /* Preserve the definite rejection and selected person. */
        }
      }
    } finally {
      finish(uncertain);
    }
  }
  async function check() {
    if (!selected || !unknown || !begin()) return;
    let remainsUnknown = true;
    try {
      const next =
        action.kind === "transfer"
          ? await api<{ project: Project; member?: Member | null }>(path)
          : await api<{ project: Project; member?: Member | null }>(
              `${path}/members/${selected.userId}`,
            );
      if (!mounted.current) return;
      callbacks.current.onProject(next.project);
      const matches =
        action.kind === "transfer"
          ? next.project.owner.id === selected.userId
          : action.kind === "remove"
            ? !next.member
            : next.member?.role === role;
      remainsUnknown = false;
      if (matches) {
        callbacks.current.onComplete(
          action.kind === "transfer"
            ? `Current ownership checked: ${selected.name} is the Project Owner.`
            : action.kind === "remove"
              ? `Current membership checked: ${selected.name} is not a direct Project Member.`
              : `Current membership checked: ${selected.name} is a ${roleName(role)}.`,
        );
      } else {
        setError(
          action.kind === "transfer"
            ? `Current ownership checked: ${next.project.owner.name} owns this Project. Review the current Owner before another transfer.`
            : "Current membership checked: the requested state is not present. Review the person before retrying.",
        );
        if (action.kind === "transfer") {
          setExpectedOwner(next.project.owner);
          reviewCandidates();
        } else {
          if ("member" in action && next.member?.role !== action.member.role) {
            rejectedToParent.current = true;
            onRejected("Membership changed. Review the current roster before trying again.");
            return;
          }
          setReview("member" in action);
          setRetry((value) => value + 1);
        }
      }
    } catch (failure) {
      if (!mounted.current) return;
      setError(failureMessage(failure));
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        callbacks.current.onDenied();
    } finally {
      finish(remainsUnknown);
    }
  }
  const title =
    action.kind === "remove"
      ? `Remove ${selected?.name} from ${project.name}?`
      : action.kind === "transfer"
        ? "Transfer Project ownership"
        : action.kind === "role" ? `Make ${selected?.name} a ${roleName(role)}?` : "Add a Project Member";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !blocked) onClose();
      }}
    >
      <DialogContent ref={focusAddEntry} className="member-dialog project-action-dialog" showCloseButton={!blocked}
        finalFocus={() => rejectedToParent.current ? false : null}>
        <header className="project-action-header">
          <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
        <DialogDescription>
          {action.kind === "remove"
            ? "Remove their direct membership. Organization Admins keep their inherited access."
            : action.kind === "transfer"
              ? `Choose an active Organization member to own ${project.name}. The Project must always have one Owner.`
              : action.kind === "role"
                ? `This change applies only to ${project.name}.`
                : review && canAssign
                  ? `Review their role in ${project.name}.`
                  : "Choose a member from your Organization."}
        </DialogDescription>
          </header>
          <div className="project-action-body">
        {action.kind === "transfer" && (
          <p className="member-owner-context">
            {unknown ? "Last confirmed" : "Current"} Owner:{" "}
            <strong>{project.owner.name}</strong>.{" "}
            {unknown && "Ownership and your access need checking."}
          </p>
        )}
        {pending && (
          <div className="member-notice" role="status">
            {unknown
              ? "Checking the current server state…"
              : action.kind === "transfer"
                ? "Transferring ownership… The new Owner is not confirmed yet."
                : "Saving membership… The change is not confirmed yet."}
          </div>
        )}
        {error && (
          <div className="ossie-alert" role="alert">
            {error}
          </div>
        )}
        {ownerChanged && !blocked && (
          <div className="ossie-alert" role="alert">
            <p>
              The Owner changed from {expectedOwner.name} to{" "}
              {project.owner.name}. Review this current Owner before
              transferring.
            </p>
            <Button
              variant="neutral"
              onClick={() => {
                setExpectedOwner(project.owner);
                setError("");
                reviewCandidates();
              }}
            >
              Review current Owner
            </Button>
          </div>
        )}
        {selected && (
          <div className="member-selected">
            <strong>
              {action.kind === "transfer"
                ? "Proposed Owner"
                : "member" in action
                  ? roleName(action.member.role)
                  : "Selected Organization Member"}
              : {selected.name}
            </strong>
            <span>{selected.email}</span>
          </div>
        )}
        {!("member" in action) && !review && !unknown && (
          <div className="member-candidates">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(search);
                setPage(1);
              }}
              className="member-candidate-search"
            >
              <label htmlFor="candidate-search">
                Search members
              </label>
              <div>
                <Input
                  ref={candidateSearch}
                  id="candidate-search"
                  type="search"
                  placeholder="Name or email"
                  value={search}
                  disabled={pending}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <IconButton label="Search" type="submit" variant="neutral" disabled={pending}>
                  <SearchActionIcon />
                </IconButton>
                {(search || query || page !== 1) && (
                  <ClearFiltersButton
                    variant="neutral"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setSearch("");
                      setQuery("");
                      setPage(1);
                    }}
                   label="Clear filters" />
                )}
              </div>
            </form>
            {loadError ? (
              <div className="ossie-alert" role="alert">
                {loadError}
                <Button
                  variant="neutral"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry candidates
                </Button>
              </div>
            ) : !result ? (
              <p role="status">Loading eligible members…</p>
            ) : (
              <>
                <p
                  id="member-candidate-results"
                  tabIndex={-1}
                  role="status"
                  className={loading ? "member-candidate-count" : "sr-only"}
                >
                  {loading
                    ? "Updating candidates…"
                    : `${result.total} eligible member${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""}`}
                </p>
                {result.total === 0 ? (
                  <p>
                    {result.totalAll === 0
                      ? action.kind === "add" ? "No members available to add." : "No members available for transfer."
                      : "No matches. Try another name or email."}
                  </p>
                ) : (
                  <VirtualList
                    items={result.items}
                    getKey={(person) => person.userId}
                    label="Eligible Organization members; select one person"
                    total={result.total}
                    offset={(result.page - 1) * result.pageSize}
                    resetKey={`${query}:${result.page}:${result.pageSize}`}
                    renderItem={(person) => (
                      <Button
                        className="member-candidate"
                        variant="neutral"
                        disabled={pending || loading}
                        aria-pressed={selected?.userId === person.userId}
                        onClick={() => {
                          if (selected?.userId !== person.userId) setRole("member");
                          setSelected(person);
                          setError("");
                        }}
                      >
                        <span>
                          <strong>{person.name}</strong>
                          <span>
                            {person.email} · Organization{" "}
                            {person.organizationRole === "admin"
                              ? "Admin"
                              : "Member"}
                          </span>
                        </span>
                        <span aria-hidden="true">
                          {selected?.userId === person.userId ? "✓" : ""}
                        </span>
                      </Button>
                    )}
                  />
                )}
                {result.total > 0 && <CollectionPagination
                  total={result.total}
                  page={result.page}
                  pageSize={result.pageSize}
                  disabled={pending || loading}
                  onPage={(next) => {
                    focusAfterPage.current = true;
                    setPage(next);
                  }}
                  onPageSize={(size) => {
                    focusAfterPage.current = true;
                    setPageSize(size);
                    setPage(1);
                  }}
                />}
              </>
            )}
          </div>
        )}
        {(review || unknown) && (
          <div
            className={`member-consequence ${action.kind === "remove" ? "remove" : ""}`}
          >
            {action.kind === "transfer" ? (
              <>
                <strong>When confirmed</strong>
                <p>
                  {selected?.name} becomes the one Project Owner.{" "}
                  {expectedOwner.name} remains a direct Project Member.
                  Documents, Demos, media, Publications, and existing links
                  remain Project-owned.
                </p>
              </>
            ) : action.kind === "remove" ? (
              <>
                <strong>What changes</strong>
                <p>
                  {selected?.name} loses direct Project access. Any inherited
                  Organization Admin access continues. Existing content and
                  published links remain.
                </p>
              </>
            ) : (
              <>
                {action.kind === "add" && canAssign ? (
                  <ProjectMemberRole label="Project role" role={role} disabled={blocked} onChange={setRole} />
                ) : (
                  <strong>{roleName(role)}</strong>
                )}
                <p>
                  {role === "admin"
                    ? "Can publish, share and delete content, edit Project details, and add or remove regular members."
                    : "Can edit Documents and Demos and upload media. Cannot publish, share or delete content."}
                </p>
                {selected?.organizationRole === "admin" && <p>Organization Admin access still applies.</p>}
              </>
            )}
          </div>
        )}
        </div>
          <div className="project-action-footer member-dialog-actions">
          <IconButton label="Cancel" variant="neutral" disabled={blocked} onClick={onClose}>
            <BackActionIcon />
          </IconButton>
          {unknown ? (
            <IconButton disabled={pending} onClick={check} label={pending
                ? "Checking…"
                : action.kind === "transfer"
                  ? "Check current Owner"
                  : "Check membership status"}><RefreshAnalyticsIcon />
            </IconButton>
          ) : !review ? (
            <IconButton
              label={action.kind === "add" ? "Review member" : "Continue to review"}
              disabled={
                !selected ||
                pending ||
                ownerChanged ||
                !allowed
              }
              onClick={() => setReview(true)}
            >
              <PreviewActionIcon />
            </IconButton>
          ) : (
            <>
              {!("member" in action) && (
                <IconButton
                  label="Change selection"
                  variant="neutral"
                  disabled={pending}
                  onClick={() => action.kind === "transfer" ? reviewCandidates() : setReview(false)}
                >
                  <EditActionIcon />
                </IconButton>
              )}
              <IconButton
                label={pending ? "Saving…" : {
                  remove: `Remove ${selected?.name}`,
                  transfer: `Transfer to ${selected?.name}`,
                  role: "Confirm role change",
                  add: `Add ${selected?.name} to Project`,
                }[action.kind]}
                variant={action.kind === "remove" ? "danger" : "default"}
                disabled={
                  !selected ||
                  pending ||
                  ownerChanged ||
                  !allowed
                }
                onClick={send}
              >
                {action.kind === "remove" && <RemoveMemberIcon />}
                {action.kind === "transfer" && <TransferOwnershipIcon />}
                {action.kind === "role" && <ManageRoleIcon />}
                {action.kind === "add" && <InviteMemberIcon />}
              </IconButton>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
