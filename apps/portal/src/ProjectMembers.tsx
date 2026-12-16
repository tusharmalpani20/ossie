import { canManageProjectContent } from "@ossie/shared";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { InviteMemberIcon, RemoveMemberIcon, TransferOwnershipIcon } from "@ossie/ui/components/member-action-icons";
import { SearchActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { api, ApiError } from "./api";
import type { Project } from "./projects-api";
import {
  beforeNavigateEvent,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { ProjectMemberRole } from "./ProjectMemberRole";
import { ProjectMemberAction } from "./ProjectMemberAction";
import {
  canAssignRoles,
  isRegularMember,
  roleName,
  failureMessage,
  type Member,
  type MemberAction,
  type MembershipPage,
} from "./project-members-types";
import "./project-members.css";

export function ProjectMembers({
  project,
  onProject,
  onBack,
  onAccessLost,
}: {
  project: Project;
  onProject: (project: Project) => void;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const query = params.get("membersQ") || "";
  const requestedPage = Number(params.get("membersPage") || 1);
  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 1000000
      ? requestedPage
      : 1;
  const requestedSize = Number(params.get("membersPageSize") || 25);
  const pageSize = [25, 50, 100].includes(requestedSize) ? requestedSize : 25;
  const [search, setSearch] = useState(query);
  const [result, setResult] = useState<MembershipPage<Member> | null>(null);
  const [current, setCurrent] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [action, setAction] = useState<MemberAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const resultFocus = useRef(false);
  const actionResult = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (resultFocus.current && actionError && !action) {
      resultFocus.current = false;
      actionResult.current?.focus();
    }
  }, [actionError, action]);
  const mounted = useRef(false);
  const generation = useRef(0);
  const blocked = useRef(false);
  const focusAfterPage = useRef(false);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ onProject, onAccessLost });
  callbacks.current = { onProject, onAccessLost };
  const refresh = useRef<() => void>(() => {});
  const consumedIntent = useRef(false);
  const latestProject = useRef<Project | null>(null);
  const path = `/api/projects/${project.id}`;
  const canManage = !!current && canManageProjectContent(current.role) && !error;
  const canAssign = canManage && canAssignRoles(current);
  function openAction(next: MemberAction, trigger?: HTMLElement) {
    setActionError("");
    dialogTrigger.current = trigger ?? (
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    setAction(next);
  }
  function closeAction() {
    setAction(null);
    requestAnimationFrame(() => {
      if (dialogTrigger.current?.isConnected) dialogTrigger.current.focus();
      else document.getElementById("project-members-results")?.focus();
    });
  }
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    navigate(`${location.pathname}?${next}`);
  }
  function loseAccess() {
    generation.current++;
    setDenied(true);
    setCurrent(null);
    setResult(null);
    setAction(null);
    setSearch("");
    setError("");
    setNotice("");
    setActionError("");
    callbacks.current.onAccessLost();
  }
  function acceptProject(next: Project) {
    if (latestProject.current && next.revision < latestProject.current.revision)
      return;
    latestProject.current = next;
    setCurrent(next);
    callbacks.current.onProject(next);
    if (blocked.current) return;
    setAction(previous => {
      if (!previous || next.role === "member") return null;
      if (previous.kind === "add" || canAssignRoles(next)) return previous;
      return previous.kind === "remove" && isRegularMember(previous.member) ? previous : null;
    });
  }
  function busyChange(value: boolean) {
    blocked.current = value;
    setBusy(value);
    // A read started before a mutation must not overwrite its confirmed result.
    generation.current++;
    if (!value && mounted.current) setRetry((attempt) => attempt + 1);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    const guard = (event: Event) => {
      if (!blocked.current) return;
      event.preventDefault();
      setNotice(
        "Wait for the membership change or check its status before leaving.",
      );
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (blocked.current) {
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
    setSearch(query);
  }, [query]);
  useEffect(() => {
    if (search === query || busy || denied) return;
    const timer = window.setTimeout(
      () => update({ membersQ: search, membersPage: "1" }),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [search, query, busy, denied]);
  useEffect(() => {
    let active = true;
    let reading = false;
    async function read() {
      if (!active || blocked.current || reading) return;
      reading = true;
      const token = ++generation.current;
      setLoading(true);
      setError("");
      try {
        const next = await api<MembershipPage<Member>>(
          `${path}/members?${new URLSearchParams({ q: query, page: String(page), pageSize: String(pageSize) })}`,
        );
        if (!active || token !== generation.current || blocked.current) return;
        setResult(next);
        acceptProject(next.project);
        if (next.page !== page) update({ membersPage: String(next.page) });
        if (!consumedIntent.current) {
          consumedIntent.current = true;
          const intent = new URLSearchParams(location.search).get(
            "memberAction",
          );
          if (intent) {
            update({ memberAction: "" });
            if (intent === "transfer" && canAssignRoles(next.project))
              setAction({ kind: "transfer" });
          }
        }
        if (focusAfterPage.current) {
          focusAfterPage.current = false;
          requestAnimationFrame(() =>
            document.getElementById("project-members-results")?.focus(),
          );
        }
      } catch (failure) {
        if (!active || token !== generation.current || blocked.current) return;
        setResult(null);
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        )
          loseAccess();
        else setError(failureMessage(failure));
      } finally {
        reading = false;
        if (active && token === generation.current) setLoading(false);
      }
    }
    refresh.current = () => void read();
    void read();
    window.addEventListener("focus", refresh.current);
    const timer = window.setInterval(() => void read(), 30000);
    const listener = refresh.current;
    return () => {
      active = false;
      generation.current++;
      window.removeEventListener("focus", listener);
      window.clearInterval(timer);
    };
  }, [path, query, page, pageSize, retry]);

  if (denied)
    return (
      <MemberState
        kind="permission"
        title="This Project is unavailable"
        copy="Choose a Project you can access."
      >
        <Button onClick={onBack}>Back to Projects</Button>
      </MemberState>
    );
  return (
    <section className="project-members">
      <div className="collection-heading">
        <div>
          <h1 className="workspace-page-title" ref={heading} tabIndex={-1}>Project Members</h1>
        </div>
        {canManage && (
          <IconButton label="Add Organization member"
            disabled={busy || loading}
            onClick={() => openAction({ kind: "add" })}
          >
            <InviteMemberIcon />
          </IconButton>
        )}
      </div>
      {actionError && <div className="ossie-alert" role="alert" tabIndex={-1}
        id="member-action-result" ref={actionResult}>
        <p>{actionError}</p>
        <Button variant="neutral" onClick={() => { setActionError(""); heading.current?.focus(); }}>
          Dismiss member action error
        </Button>
      </div>}
      {notice && (
        <div className="member-notice" role="status">
          {notice}
        </div>
      )}
      <div className="collection-card">
        <form
          className="member-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            update({ membersQ: search, membersPage: "1" });
          }}
        >
          <div className="project-search">
            <label htmlFor="members-search">Search Project members</label>
            <div className="member-search-input">
              <Search aria-hidden="true" />
              <Input
                id="members-search"
                type="search"
                placeholder="Name or email"
                value={search}
                disabled={busy || (!result && loading)}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
          <div className="collection-search-actions"><IconButton label="Search"
            type="submit"
            variant="neutral"
            disabled={busy || (!result && loading)}
          >
            <SearchActionIcon />
          </IconButton>
          {(search || query || page !== 1) && (
            <ClearFiltersButton
              type="button"
              variant="neutral"
              disabled={busy}
              onClick={() => {
                setSearch("");
                update({ membersQ: "", membersPage: "1" });
              }}
             label="Clear filters" />
          )}
          </div>
        </form>
        {error ? (
          <MemberState
            kind="offline"
            title="We couldn't get Project members"
            copy={`${error} Counts and access details are unavailable.`}
          >
            <Button onClick={() => setRetry((value) => value + 1)}>
              Retry loading
            </Button>
          </MemberState>
        ) : !result ? (
          <div
            className="collection-skeleton"
            role="status"
            aria-label="Loading Project members"
          >
            <div />
            <div />
            <div />
          </div>
        ) : (
          <>
            <h2
              id="project-members-results"
              tabIndex={-1}
              className="sr-only"
            >
              {result.totalAll} direct member{result.totalAll === 1 ? "" : "s"}
            </h2>
            <p className={busy || (loading && result.items.length > 0) ? "collection-result-status" : "sr-only"} role="status">
              {busy
                ? "Membership change awaiting confirmation. This roster may be out of date."
                : loading
                  ? "Updating members…"
                  : `${result.total} matching member${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""} · ${result.items.length} on this page`}
            </p>
            {result.total === 0 ? (
              <MemberState
                kind="projects"
                title="No matching Project members"
                copy="Try another name or email, or browse all members."
              />
            ) : (
              <div aria-busy={loading || busy}>
                <div className="member-row-labels" aria-hidden="true">
                  <span>Person</span>
                  <span>Project role</span>
                  <span>Added</span>
                  <span>Action</span>
                </div>
                <VirtualList
                  items={result.items}
                  getKey={(member) => member.userId}
                  label="Direct Project members"
                  rowGap={0}
                  total={result.total}
                  offset={(result.page - 1) * result.pageSize}
                  resetKey={`${project.id}:${query}:${result.page}:${result.pageSize}`}
                  renderItem={(member) => (
                    <article className="member-row">
                      <div className="member-person">
                        <span
                          className={`member-avatar ${member.role === "owner" ? "owner" : ""}`}
                          aria-hidden="true"
                        >
                          {member.name
                            .split(/\s+/)
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <div>
                          <strong title={member.name}>{member.name}</strong>
                          <span title={member.email}>{member.email}</span>
                        </div>
                      </div>
                      {canAssign && member.role !== "owner" ? (
                        <ProjectMemberRole
                          label={`Project role for ${member.name}`}
                          role={member.role}
                          disabled={busy || loading}
                          onChange={(role, trigger) => openAction({ kind: "role", member, role }, trigger)}
                        />
                      ) : (
                        <span className={`member-role ${member.role}`}>{roleName(member.role)}</span>
                      )}
                      <time dateTime={member.joinedAt}>
                        {new Date(member.joinedAt).toLocaleDateString()}
                      </time>
                      {canAssign || (canManage && isRegularMember(member)) ? (
                        <IconButton label={member.role === "owner" ? "Transfer ownership" : `Remove from Project: ${member.name}`}
                          density="compact"
                          variant={member.role === "owner" ? "neutral" : "danger"}
                          disabled={busy || loading}
                          onClick={() =>
                            openAction(
                              member.role === "owner"
                                ? { kind: "transfer" }
                                : { kind: "remove", member },
                            )
                          }
                        >
                          {member.role === "owner" ? <TransferOwnershipIcon /> : <RemoveMemberIcon />}
                        </IconButton>
                      ) : (
                        <span className="member-readonly">
                          {canManage ? "—" : "Read-only roster"}
                        </span>
                      )}
                    </article>
                  )}
                />
              </div>
            )}
            <CollectionPagination
              total={result.total}
              page={result.page}
              pageSize={result.pageSize}
              disabled={loading || busy}
              onPage={(next) => {
                focusAfterPage.current = true;
                update({ membersPage: String(next) });
              }}
              onPageSize={(next) => {
                focusAfterPage.current = true;
                update({ membersPageSize: String(next), membersPage: "1" });
              }}
            />
          </>
        )}
      </div>
      {action && current && (
        <ProjectMemberAction
          key={action.kind}
          action={action}
          project={current}
          onClose={closeAction}
          onBusy={busyChange}
          onProject={(next) => {
            if (mounted.current) acceptProject(next);
          }}
          onDenied={loseAccess}
          onRejected={(message) => {
            blocked.current = false;
            setBusy(false);
            setNotice("");
            resultFocus.current = true;
            setActionError(message);
            setAction(null);
            setRetry(value => value + 1);
          }}
          onComplete={(message) => {
            setActionError("");
            blocked.current = false;
            setBusy(false);
            setAction(null);
            setNotice(message);
            focusAfterPage.current = true;
            setRetry((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
function MemberState({
  kind,
  title,
  copy,
  children,
}: {
  kind: "permission" | "offline" | "projects";
  title: string;
  copy: string;
  children?: ReactNode;
}) {
  return (
    <div className="collection-state">
      {kind === "projects" ? (
        <MemberIllustration />
      ) : (
        <EmptyStateIllustration kind={kind} />
      )}
      <h2>{title}</h2>
      <p>{copy}</p>
      {children}
    </div>
  );
}

function MemberIllustration() {
  return (
    <EmptyStateIllustration kind="members" className="member-illustration" />
  );
}
