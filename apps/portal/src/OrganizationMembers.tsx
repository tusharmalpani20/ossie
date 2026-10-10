import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError, type Organization, type Session } from "./api";
import {
  beforeNavigateEvent,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { OrganizationMemberAction } from "./OrganizationMemberAction";
import {
  organizationMemberError,
  type OrganizationAuthority,
  type OrganizationMember,
  type OrganizationMemberPage,
  type OrganizationMemberActionKind,
} from "./organization-members-types";
import "./organization-members.css";

export function OrganizationMembers({
  organization,
  onSessionRefresh,
  onAccessLost,
  onOpenProject,
  onInvitations,
  embedded = false,
}: {
  embedded?: boolean;
  organization: Organization;
  onSessionRefresh: () => void;
  onAccessLost: () => void;
  onOpenProject: (id: string) => void;
  onInvitations: () => void;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const query = params.get("orgMembersQ") || "";
  const role = ["admin", "member"].includes(params.get("orgMembersRole") || "")
    ? params.get("orgMembersRole")!
    : "all";
  const sort = params.get("orgMembersSort") === "joined" ? "joined" : "name";
  const requestedPage = Number(params.get("orgMembersPage") || 1);
  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 1000000
      ? requestedPage
      : 1;
  const requestedSize = Number(params.get("orgMembersPageSize") || 25);
  const pageSize = [25, 50, 100].includes(requestedSize) ? requestedSize : 25;
  const [search, setSearch] = useState(query);
  const [authority, setAuthority] = useState<OrganizationAuthority>(
    organization.role,
  );
  const [result, setResult] = useState<OrganizationMemberPage | null>(null);
  const [actorUserId, setActorUserId] = useState("");
  const [loading, setLoading] = useState(organization.role === "admin");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<{
    kind: OrganizationMemberActionKind;
    member: OrganizationMember;
  } | null>(null);
  const mounted = useRef(false);
  const generation = useRef(0);
  const blocked = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);
  const focusResults = useRef(false);
  const callbacks = useRef({ onSessionRefresh, onAccessLost });
  callbacks.current = { onSessionRefresh, onAccessLost };
  const path = `/api/organizations/${organization.id}/members`;
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    navigate(`${location.pathname}?${next}`);
  }
  function acceptAuthority(next: OrganizationAuthority, message = "") {
    generation.current++;
    setAuthority(next);
    if (next !== "admin") {
      // Drop private administration data before the shell refreshes its session.
      setResult(null);
      setActorUserId("");
      setAction(null);
      setSearch("");
      setError("");
      setNotice(message);
      trigger.current = null;
      blocked.current = false;
      setBusy(false);
      setLoading(false);
    }
    if (message) setNotice(message);
    if (next === "denied") callbacks.current.onAccessLost();
    else if (next === "member") callbacks.current.onSessionRefresh();
  }
  function busyChange(value: boolean) {
    blocked.current = value;
    setBusy(value);
    generation.current++;
    if (!value && mounted.current) setRetry((current) => current + 1);
  }
  function openAction(
    kind: OrganizationMemberActionKind,
    member: OrganizationMember,
  ) {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setNotice("");
    setAction({ kind, member });
  }
  function closeAction() {
    setAction(null);
    requestAnimationFrame(() => {
      if (trigger.current?.isConnected) trigger.current.focus();
      else document.getElementById("organization-member-results")?.focus();
    });
  }
  function projectsRoute() {
    navigate("/?tab=projects");
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (!blocked.current) {
      if (organization.role === "member") acceptAuthority("member");
      else setAuthority("admin");
    }
  }, [organization.role]);
  useEffect(() => {
    setSearch(query);
  }, [query]);
  useEffect(() => {
    if (search === query || busy || authority !== "admin") return;
    const timer = window.setTimeout(
      () => update({ orgMembersQ: search, orgMembersPage: "1" }),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [search, query, busy, authority]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (blocked.current) {
        event.preventDefault();
        setNotice(
          "Wait for the member change or check its status before leaving.",
        );
      }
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
    let active = true;
    let reading = false;
    async function read() {
      if (!active || reading || blocked.current || authority === "denied")
        return;
      reading = true;
      const token = ++generation.current;
      if (authority === "admin") {
        setLoading(true);
        setError("");
      }
      try {
        if (authority === "member") {
          const session = await api<Session>("/api/session");
          if (!active || token !== generation.current || blocked.current)
            return;
          const membership = session.organizations.find(
            (item) => item.id === organization.id,
          );
          if (!session.user || !membership) acceptAuthority("denied");
          else if (membership.role === "admin") {
            setAuthority("admin");
            callbacks.current.onSessionRefresh();
          }
          return;
        }
        const next = await api<OrganizationMemberPage>(
          `${path}?${new URLSearchParams({ q: query, role, sort, page: String(page), pageSize: String(pageSize) })}`,
        );
        if (!active || token !== generation.current || blocked.current) return;
        setResult(next);
        setActorUserId(next.actorUserId);
        if (next.page !== page) update({ orgMembersPage: String(next.page) });
        if (focusResults.current) {
          focusResults.current = false;
          requestAnimationFrame(() =>
            document.getElementById("organization-member-results")?.focus(),
          );
        }
      } catch (failure) {
        if (!active || token !== generation.current || blocked.current) return;
        setResult(null);
        if (failure instanceof ApiError && failure.status === 403)
          acceptAuthority("member");
        else if (
          failure instanceof ApiError &&
          [401, 404].includes(failure.status)
        )
          acceptAuthority("denied");
        else setError(organizationMemberError(failure));
      } finally {
        reading = false;
        if (active && token === generation.current) setLoading(false);
      }
    }
    void read();
    const refresh = () => void read();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      generation.current++;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [path, query, role, sort, page, pageSize, retry, authority]);

  if (authority === "denied")
    return (
      <OrganizationState
        kind="permission"
        title="Organization members are unavailable"
        copy="Choose an Organization you belong to."
      >
        <Button onClick={() => navigate("/")}>Browse my Organizations</Button>
      </OrganizationState>
    );
  if (authority === "member")
    return (
      <section className="organization-members">
        <div className="collection-heading">
          <div>
            <h1>Organization Members</h1>
            <p>{organization.name}</p>
          </div>
        </div>
        <div className="collection-card">
          <OrganizationState
            kind="permission"
            title="Organization Admin access required"
            copy={`You are an Organization Member in ${organization.name}. Member administration and invitations are available to Organization Admins.`}
          >
            <p>
              Direct Project memberships and ownership stay as assigned. You can
              create Projects and work in the Projects you can access.
            </p>
            <Button onClick={projectsRoute}>Browse my Projects</Button>
            {notice && <p role="status">{notice}</p>}
          </OrganizationState>
        </div>
      </section>
    );
  const soleAdmin =
    result?.adminCount === 1
      ? result.items.find((member) => member.role === "admin")
      : null;
  return (
    <section className="organization-members">
      {!embedded && <><div className="collection-heading">
        <div>
          <h1>Organization Members</h1>
          <p>Manage who belongs to {organization.name} across its Projects.</p>
        </div>
        <Button disabled={busy || !!error || loading} onClick={onInvitations}>
          Invitation links
        </Button>
      </div>
      <div className="org-members-note">
        <strong>Copy links, send manually:</strong> Invitation links bring
        people into this Organization. Project Owners add them to a Project
        after they join.
      </div></>}
      {notice && (
        <div className="org-members-note" role="status">
          {notice}
        </div>
      )}
      <div className="collection-card">
        <form
          className="org-member-search-controls"
          onSubmit={(event) => {
            event.preventDefault();
            update({ orgMembersQ: search, orgMembersPage: "1" });
          }}
        >
          <div className="project-search">
            <label htmlFor="org-members-search">
              Search Organization members
            </label>
            <div className="org-member-search-input">
              <Search aria-hidden="true" />
              <Input
                id="org-members-search"
                type="search"
                placeholder="Name or email"
                value={search}
                disabled={busy || (loading && !result)}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
          <OrganizationSelect
            label="Role"
            id="org-member-role"
            value={role}
            disabled={busy || (loading && !result)}
            options={[
              { value: "all", label: "Any role" },
              { value: "admin", label: "Admins" },
              { value: "member", label: "Members" },
            ]}
            onChange={(value) =>
              update({ orgMembersRole: value, orgMembersPage: "1" })
            }
          />
          <OrganizationSelect
            label="Sort"
            id="org-member-sort"
            value={sort}
            disabled={busy || (loading && !result)}
            options={[
              { value: "name", label: "Name" },
              { value: "joined", label: "Recently joined" },
            ]}
            onChange={(value) =>
              update({ orgMembersSort: value, orgMembersPage: "1" })
            }
          />
          <Button
            type="submit"
            variant="neutral"
            disabled={busy || (loading && !result)}
          >
            Search
          </Button>
          {(query || search || role !== "all") && (
            <Button
              type="button"
              variant="neutral"
              disabled={busy}
              onClick={() => {
                setSearch("");
                update({
                  orgMembersQ: "",
                  orgMembersRole: "all",
                  orgMembersPage: "1",
                });
              }}
            >
              Clear filters
            </Button>
          )}
        </form>
        {error ? (
          <OrganizationState
            kind="offline"
            title="We couldn't get the member list"
            copy={`${error} Counts and roles are unavailable.`}
          >
            <Button onClick={() => setRetry((value) => value + 1)}>
              Retry loading
            </Button>
          </OrganizationState>
        ) : !result ? (
          <div
            className="collection-skeleton"
            role="status"
            aria-label="Loading Organization members"
          >
            <div />
            <div />
            <div />
          </div>
        ) : (
          <>
            <h2
              className="org-member-results"
              id="organization-member-results"
              tabIndex={-1}
            >
              {result.totalAll} active member{result.totalAll === 1 ? "" : "s"}{" "}
              · {result.adminCount} Admin{result.adminCount === 1 ? "" : "s"}
            </h2>
            <p className="collection-result-status" role="status">
              {busy
                ? "Member change awaiting confirmation. This roster may be out of date."
                : loading
                  ? "Updating members…"
                  : `${result.total} matching member${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""} · ${result.items.length} on this page`}
            </p>
            {soleAdmin && (
              <div className="org-members-guard">
                <strong>{soleAdmin.name} is the only Admin.</strong> Appoint
                another Admin before demoting or removing {soleAdmin.name}.
              </div>
            )}
            {result.total === 0 ? (
              <OrganizationState
                kind="members"
                title="No matching Organization members"
                copy="Try another name or email, or clear the role filter."
              >
                <Button
                  variant="neutral"
                  onClick={() => {
                    setSearch("");
                    update({
                      orgMembersQ: "",
                      orgMembersRole: "all",
                      orgMembersPage: "1",
                    });
                  }}
                >
                  Clear filters
                </Button>
              </OrganizationState>
            ) : (
              <div aria-busy={loading || busy}>
                <div className="org-member-row-labels" aria-hidden="true">
                  <span>Person</span>
                  <span>Role / joined</span>
                  <span>Projects owned</span>
                  <span>Actions</span>
                </div>
                <VirtualList
                  items={result.items}
                  getKey={(member) => member.userId}
                  label="Organization members"
                  total={result.total}
                  offset={(result.page - 1) * result.pageSize}
                  resetKey={`${organization.id}:${query}:${role}:${sort}:${result.page}:${result.pageSize}`}
                  renderItem={(member) => (
                    <article className="org-member-row">
                      <div className="org-member-person">
                        <span className="org-member-avatar" aria-hidden="true">
                          {member.name
                            .split(/\s+/)
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <div>
                          <strong>
                            {member.name}
                            {member.userId === result.actorUserId
                              ? " · You"
                              : ""}
                          </strong>
                          <span>{member.email}</span>
                        </div>
                      </div>
                      <div className="org-member-meta">
                        <span className="org-member-role">
                          {member.role === "admin" ? "Admin" : "Member"}
                        </span>
                        <span>
                          Active ·{" "}
                          <time dateTime={member.joinedAt}>
                            {new Date(member.joinedAt).toLocaleDateString()}
                          </time>
                        </span>
                      </div>
                      <span>
                        {member.ownedProjectCount} Project
                        {member.ownedProjectCount === 1 ? "" : "s"} owned
                      </span>
                      {member.role === "admin" && result.adminCount === 1 ? (
                        <p className="org-member-protected">
                          {member.name} is the last Admin. Appoint another Admin
                          before changing their role or removing them.
                        </p>
                      ) : (
                        <div className="org-member-row-actions">
                          <Button
                            variant="neutral"
                            disabled={busy || loading}
                            onClick={() => openAction("role", member)}
                          >
                            Manage role
                          </Button>
                          <Button
                            variant="neutral"
                            disabled={busy || loading}
                            onClick={() => openAction("remove", member)}
                          >
                            {member.ownedProjectCount > 0
                              ? "Transfer before removal"
                              : "Remove"}
                          </Button>
                        </div>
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
                focusResults.current = true;
                update({ orgMembersPage: String(next) });
              }}
              onPageSize={(next) => {
                focusResults.current = true;
                update({
                  orgMembersPageSize: String(next),
                  orgMembersPage: "1",
                });
              }}
            />
            {!embedded && result.totalAll === 1 && !query && role === "all" && (
              <div className="org-member-first">
                <EmptyStateIllustration
                  kind="members"
                  className="org-member-art"
                />
                <h2>Invite your first teammate</h2>
                <p>
                  The founding Admin remains protected. Create a copied
                  invitation link and send it manually.
                </p>
                <Button disabled={busy || loading} onClick={onInvitations}>
                  Invitation links
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {action && actorUserId && (
        <OrganizationMemberAction
          key={`${action.kind}:${action.member.userId}`}
          organization={organization}
          kind={action.kind}
          member={action.member}
          actorUserId={actorUserId}
          onClose={closeAction}
          onBusy={busyChange}
          onAuthority={acceptAuthority}
          onOpenProject={(id) => {
            closeAction();
            onOpenProject(id);
          }}
          onComplete={(message) => {
            blocked.current = false;
            setBusy(false);
            setAction(null);
            setNotice(message);
            focusResults.current = true;
            setRetry((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
function OrganizationSelect({
  label,
  id,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  id: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="collection-select">
      <label id={`${id}-label`}>{label}</label>
      <Select
        value={value}
        items={options}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger aria-labelledby={`${id}-label`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
function OrganizationState({
  kind,
  title,
  copy,
  children,
}: {
  kind: "permission" | "offline" | "members";
  title: string;
  copy: string;
  children?: ReactNode;
}) {
  return (
    <div className="collection-state">
      {kind === "members" ? (
        <EmptyStateIllustration kind="members" className="org-member-art" />
      ) : (
        <EmptyStateIllustration kind={kind} />
      )}
      <h2>{title}</h2>
      <p>{copy}</p>
      {children}
    </div>
  );
}
