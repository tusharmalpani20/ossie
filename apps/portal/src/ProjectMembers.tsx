import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { ProjectMemberAction } from "./ProjectMemberAction";
import {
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
  const canManage = !!current && current.role !== "member" && !error;
  function openAction(next: MemberAction) {
    dialogTrigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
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
    callbacks.current.onAccessLost();
  }
  function acceptProject(next: Project) {
    if (latestProject.current && next.revision < latestProject.current.revision)
      return;
    latestProject.current = next;
    setCurrent(next);
    callbacks.current.onProject(next);
    if (next.role === "member" && !blocked.current) setAction(null);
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
            if (intent === "transfer" && next.project.role !== "member")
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
          <Button variant="neutral" onClick={onBack} disabled={busy}>
            Project overview
          </Button>
          <h1>Project Members</h1>
          <p>Choose who can work on {project.name} and who owns it.</p>
        </div>
        {canManage && (
          <Button
            disabled={busy || loading}
            onClick={() => openAction({ kind: "add" })}
          >
            Add Organization member
          </Button>
        )}
      </div>
      {notice && (
        <div className="member-notice" role="status">
          {notice}
        </div>
      )}
      {current && !error && (
        <div className="member-access">
          <strong>Project access:</strong> Members can edit Draft Documents and
          Demos. {current.owner.name} is the current Project Owner. Organization
          Admins can manage this Project without a direct membership.
          {current.role === "member" && (
            <p>
              You have Project Member access. Only the Owner or an Organization
              Admin can manage membership.
            </p>
          )}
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
          <Button
            type="submit"
            variant="neutral"
            disabled={busy || (!result && loading)}
          >
            Search
          </Button>
          {(search || query) && (
            <Button
              type="button"
              variant="neutral"
              disabled={busy}
              onClick={() => {
                setSearch("");
                update({ membersQ: "", membersPage: "1" });
              }}
            >
              Clear search
            </Button>
          )}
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
              className="member-results-heading"
            >
              {result.totalAll} direct member{result.totalAll === 1 ? "" : "s"}
            </h2>
            <p className="collection-result-status" role="status">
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
              >
                <Button
                  variant="neutral"
                  onClick={() => {
                    setSearch("");
                    update({ membersQ: "", membersPage: "1" });
                  }}
                >
                  Clear search
                </Button>
              </MemberState>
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
                          <strong>{member.name}</strong>
                          <span>{member.email}</span>
                        </div>
                      </div>
                      <span
                        className={`member-role ${member.role === "owner" ? "owner" : ""}`}
                      >
                        Project {member.role === "owner" ? "Owner" : "Member"}
                      </span>
                      <time dateTime={member.joinedAt}>
                        {new Date(member.joinedAt).toLocaleDateString()}
                      </time>
                      {canManage ? (
                        <Button
                          variant="neutral"
                          disabled={busy || loading}
                          onClick={() =>
                            openAction(
                              member.role === "owner"
                                ? { kind: "transfer" }
                                : { kind: "remove", member },
                            )
                          }
                        >
                          {member.role === "owner"
                            ? "Transfer ownership"
                            : "Remove from Project"}
                        </Button>
                      ) : (
                        <span className="member-readonly">
                          Read-only roster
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
            {result.totalAll === 1 && !query && (
              <div className="member-first">
                <MemberIllustration />
                <h2>
                  {canManage
                    ? "Add your first collaborator"
                    : "One Project Owner"}
                </h2>
                <p>
                  Choose an existing Organization member to collaborate on Draft
                  Documents and Demos.
                </p>
                {canManage && (
                  <Button
                    disabled={busy || loading}
                    onClick={() => openAction({ kind: "add" })}
                  >
                    Add Organization member
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {current && !error && (
        <aside className="member-admin">
          <strong>Organization Admin access</strong>
          <p>
            Admins can manage {current.name} even when they are not listed as
            direct Project members.
          </p>
          <p>
            This page adds existing Organization members. An Organization Admin
            invites new people with a copied invitation link.
          </p>
        </aside>
      )}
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
          onComplete={(message) => {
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
    <svg
      viewBox="0 0 180 132"
      aria-hidden="true"
      focusable="false"
      className="member-illustration"
    >
      <circle
        cx="74"
        cy="38"
        r="22"
        fill="var(--eyebrow)"
        stroke="var(--foreground)"
        strokeWidth="3"
      />
      <path
        d="M35 112a39 39 0 0 1 78 0"
        fill="var(--secondary-background)"
        stroke="var(--foreground)"
        strokeWidth="3"
      />
      <circle
        cx="128"
        cy="78"
        r="24"
        fill="var(--main)"
        stroke="var(--foreground)"
        strokeWidth="3"
      />
      <path
        d="M116 78h24m-12-12v24"
        fill="none"
        stroke="var(--main-foreground)"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
