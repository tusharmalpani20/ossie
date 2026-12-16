import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from '@ossie/ui/components/icon-button';
import { focusFieldContext } from "@ossie/ui/lib/field-focus";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { BackActionIcon, RefreshAnalyticsIcon, CreateProjectIcon, SearchActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { api, ApiError, formErrorMessage, type Organization } from "./api";
import { type Project, type ProjectPage } from "./projects-api";
import { navigate, useBrowserLocation } from "./navigation";
import { formatCount } from "./format-count";
import "./projects.css";
import "./project-action-dialog.css";

function SelectControl({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="collection-select">
      <label id={`${id}-label`}>{label}</label>
      <Select
        value={value}
        items={options}
        onValueChange={(v) => {
          if (v) onChange(v);
        }}
        disabled={disabled}
      >
        <SelectTrigger aria-labelledby={`${id}-label`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
const roleBadges = { admin: "Org Admin", owner: "Owner", project_admin: "Project Admin", member: "Member" } as const;

export function ProjectsLibrary({
  organization,
  onOpen,
  onAccessLost,
  embedded = false,
  refreshRevision = 0,
}: {
  organization: Organization;
  onOpen: (project: Project) => void;
  onAccessLost: () => void;
  embedded?: boolean;
  refreshRevision?: number;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const query = params.get("q") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const pageSize = [25, 50, 100].includes(Number(params.get("pageSize")))
    ? Number(params.get("pageSize"))
    : 25;
  const role = ["owner", "project_admin", "member"].includes(params.get("role") || "")
    ? params.get("role")!
    : "all";
  const status = !embedded && params.get("status") === "deleted" ? "deleted" : "active";
  const sort = params.get("sort") === "name" ? "name" : "updated";
  const [search, setSearch] = useState(query);
  const canResetFilters = Boolean(search || query || role !== "all" || sort !== "updated" || status !== "active" || page !== 1);
  const [loadedResult, setResult] = useState<ProjectPage | null>(null);
  const [confirmedStatus, setConfirmedStatus] = useState(status);
  const result = confirmedStatus === status ? loadedResult : null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [create, setCreate] = useState(false);
  const Heading = embedded ? "h2" : "h1";
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterPage = useRef(false);
  const scopeKey = organization.id;
  const accessRef = useRef(onAccessLost);
  accessRef.current = onAccessLost;
  function update(updates: Record<string, string>, replace = false) {
    const next = new URLSearchParams(location.search);
    next.set("tab", embedded ? "home" : "projects");
    if (embedded) next.delete("status");
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    navigate(`/?${next}`, replace);
  }
  function clearFilters() {
    setSearch("");
    update({ q: "", role: "all", sort: "updated", status: "active", page: "1" });
  }
  useEffect(() => {
    setSearch(query);
  }, [query]);
  useEffect(() => {
    const refresh = () => setRetry((value) => value + 1);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [scopeKey]);
  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => update({ q: search, page: "1" }), 250);
    return () => clearTimeout(timer);
  }, [search, query]);
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError("");
    setDenied(false);
    const request = new URLSearchParams({
      q: query,
      page: String(page),
      pageSize: String(pageSize),
      role,
      sort,
      status,
      ...(embedded ? { overview: "1" } : {}),
    });
    api<ProjectPage>(`/api/organizations/${scopeKey}/projects?${request}`)
      .then((data) => {
        if (ignore) return;
        setConfirmedStatus(status);
        setResult(data);
        if (data.page !== page) {
          update({ page: String(data.page) }, true);
        }
        if (focusAfterPage.current) {
          heading.current?.focus();
          focusAfterPage.current = false;
        }
      })
      .catch((e) => {
        if (ignore) return;
        setResult(null);
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          setDenied(true);
          accessRef.current();
        } else setError((e as Error).message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [scopeKey, query, page, pageSize, role, sort, status, retry, embedded, refreshRevision]);
  return (
    <section className={embedded ? "projects-library" : "projects-library projects-library-full"}>
      <div className="collection-heading">
        <div>
          <Heading className={embedded ? undefined : "workspace-page-title"} ref={heading} tabIndex={-1}>
            {status === "deleted" ? "Deleted Projects" : "Projects"}
          </Heading>
          {status === "deleted" && <p className={embedded ? undefined : "workspace-page-subtitle"}>
            Find Projects you own or manage and review their recovery deadlines.
          </p>}
        </div>
        {!embedded && status === "active" && (
          <IconButton label="Create Project" disabled={denied} onClick={() => setCreate(true)}>
            <CreateProjectIcon />
          </IconButton>
        )}
      </div>
      {denied ? (
        <CollectionState
          kind="permission"
          title="This Organization is unavailable"
          copy="Choose an Organization you can access."
        />
      ) : (
        <div className="collection-card">
          <form
            className={`project-search-controls collection-toolbar${embedded ? " project-search-controls-embedded" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              update({ q: search, page: "1" });
            }}
          >
            <div className="project-search">
              <label htmlFor="project-search">Search projects</label>
              <div>
                <Input
                  id="project-search"
                  type="search"
                  placeholder="Search names and descriptions"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            {!embedded && <SelectControl
              id="project-status"
              label="Status"
              value={status}
              options={[
                { value: "active", label: "Active Projects" },
                { value: "deleted", label: "Deleted Projects" },
              ]}
              onChange={(value) =>
                update({ status: value, page: "1", role: "all" })
              }
            />}
            <SelectControl
              id="project-role"
              label="Direct project role"
              value={role}
              options={[
                { value: "all", label: "Any role" },
                { value: "owner", label: "Owned by me" },
                { value: "project_admin", label: "Project Admin" },
                { value: "member", label: "Project Member" },
              ]}
              onChange={(value) => update({ role: value, page: "1" })}
            />
            <SelectControl
              id="project-sort"
              label="Sort"
              value={sort}
              options={[
                { value: "updated", label: "Recently updated" },
                { value: "name", label: "Name" },
              ]}
              onChange={(value) => update({ sort: value, page: "1" })}
            />
            <div className="collection-search-actions">
              <IconButton type="submit" variant="neutral" label="Search"><SearchActionIcon /></IconButton>
              {canResetFilters && <ClearFiltersButton label="Clear filters" onClick={clearFilters} />}
            </div>
          </form>
          {error ? (
            <CollectionState
              kind="offline"
              title="We couldn't load your Projects"
              copy={error}
            >
              <Button onClick={() => setRetry((r) => r + 1)}>
                Retry loading
              </Button>
            </CollectionState>
          ) : !result ? (
            <div
              className="collection-skeleton"
              role="status"
              aria-label="Loading Projects"
            >
              {[0, 1, 2, 3].map((i) => (
                <div key={i} />
              ))}
            </div>
          ) : (
            <>
              <p className={loading ? "collection-result-status" : "collection-result-status sr-only"} role="status">
                {loading
                  ? "Updating results… The rows and counts below are the last confirmed results."
                  : `${result.total} matching ${status === "deleted" ? "deleted " : ""}Project${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""} · ${result.items.length} on this page`}
              </p>
              {result.totalAll === 0 ? (
                <CollectionState
                  kind="projects"
                  title={
                    status === "deleted"
                      ? "No deleted Projects available"
                      : "Create your first Project"
                  }
                  copy={
                    status === "deleted"
                      ? "Deleted Projects you own or manage appear here during their recovery window."
                      : "Projects keep your Documents, Demos, media, and teammates together."
                  }
                >
                  {!embedded && status === "active" && (
                    <IconButton className="project-empty-create" label="Create Project" onClick={() => setCreate(true)}>
                      <CreateProjectIcon />
                    </IconButton>
                  )}
                </CollectionState>
              ) : result.total === 0 ? (
                <CollectionState
                  kind="projects"
                  title="No matching Projects"
                  copy="Try another search or clear your filters."
                />
              ) : (
                <div
                  aria-busy={loading}
                  className={`project-results-roster${loading ? " collection-updating" : ""}${embedded ? " project-overview-roster" : ""}`}
                >
                  <div className="project-row-labels" aria-hidden="true">
                    <span>Project</span>
                    <span>Role</span>
                    {embedded ? <><span>Documents / Demos</span><span title="Actively shared guides">Shared guides</span><span title="Last content update">Content updated</span></> : <>
                    <span>Members</span>
                    <span>{status === "deleted" ? "Recovery deadline" : "Updated"}</span></>}
                  </div>
                  <VirtualList
                    items={result.items}
                    getKey={(p) => p.id}
                    label="Project results"
                    rowGap={0}
                    hideKeyboardHelp
                    total={result.total}
                    offset={(result.page - 1) * result.pageSize}
                    resetKey={`${scopeKey}:${query}:${role}:${sort}:${status}:${result.page}:${result.pageSize}`}
                    renderItem={(project) => (
                      <article className="project-row">
                        <div>
                          <button
                            className="project-name"
                            title={project.name}
                            type="button"
                            onClick={() => onOpen(project)}
                          >
                            {project.name}
                          </button>
                          <p title={project.description || undefined}>{project.description || "No description"}</p>
                        </div>
                        <span className="project-role-badge">
                          {roleBadges[project.role]}
                        </span>
                        {embedded ? <>
                          <span className="project-overview-content-counts"><span className="project-overview-mobile-label">Documents / Demos</span>{project.overview ? `${formatCount(project.overview.documents,"Document")} · ${formatCount(project.overview.demos,"Demo")}` : 'Unavailable'}</span>
                          <span><span className="project-overview-mobile-label">Actively shared guides</span>{project.overview?.sharedGuides ?? 'Unavailable'}</span>
                          <span><span className="project-overview-mobile-label">Last content update</span>{project.overview ? project.overview.lastContentUpdatedAt ? <time dateTime={project.overview.lastContentUpdatedAt}>{new Date(project.overview.lastContentUpdatedAt).toLocaleDateString()}</time> : 'No content yet' : 'Unavailable'}</span>
                        </> : <>
                        <span>
                          {project.memberCount} member
                          {project.memberCount === 1 ? "" : "s"}
                        </span>
                        <time
                          dateTime={
                            status === "deleted"
                              ? (project.recoveryDeadline ?? undefined)
                              : project.updatedAt
                          }
                        >
                          {status === "deleted"
                            ? project.recoveryDeadline
                              ? new Date(
                                  project.recoveryDeadline,
                                ).toLocaleDateString()
                              : "Unavailable"
                            : new Date(project.updatedAt).toLocaleDateString()}
                        </time>
                        </>}
                      </article>
                    )}
                  />
                </div>
              )}
              <CollectionPagination
                total={result.total}
                page={result.page}
                pageSize={result.pageSize}
                disabled={loading}
                onPage={(next) => {
                  focusAfterPage.current = true;
                  update({ page: String(next) });
                }}
                onPageSize={(next) => {
                  focusAfterPage.current = true;
                  update({ pageSize: String(next), page: "1" });
                }}
              />
            </>
          )}
        </div>
      )}
      {!embedded && <CreateProject
        open={create}
        organization={organization}
        onClose={() => setCreate(false)}
        onCreated={(project) => {
          setCreate(false);
          onOpen(project);
        }}
        onAccessLost={onAccessLost}
      />}
    </section>
  );
}
function CollectionState({
  kind,
  title,
  copy,
  children,
}: {
  kind: "projects" | "offline" | "permission";
  title: string;
  copy: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="collection-state">
      <EmptyStateIllustration kind={kind} />
      <h2>{title}</h2>
      <p>{copy}</p>
      {children}
    </div>
  );
}
export function CreateProject({
  open,
  organization,
  onClose,
  onCreated,
  onAccessLost,
}: {
  open: boolean;
  organization: Organization;
  onClose: () => void;
  onCreated: (p: Project) => void;
  onAccessLost: () => void;
}) {
  const [proposal, setProposal] = useState({
    name: "",
    slug: "",
    description: "",
  });
  const [slugEdited, setSlugEdited] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const attempt = useRef<{
    name: string;
    slug: string;
    description: string;
    operationId: string;
  } | null>(null);
  const owner = useRef<{
    organizationId: string;
    job: symbol | null;
    pending: boolean;
  } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const slugInput = useRef<HTMLInputElement>(null);
  const descriptionInput = useRef<HTMLTextAreaElement>(null);
  const callbacks = useRef({ onCreated, onClose, onAccessLost });
  useLayoutEffect(() => {
    callbacks.current = { onCreated, onClose, onAccessLost };
  });
  useLayoutEffect(() => {
    // An operation identity survives a live retry; its UI owner does not survive
    // closing, changing Organization, or unmounting the form.
    const current = open
      ? { organizationId: organization.id, job: null as symbol | null, pending: false }
      : null;
    owner.current = current;
    if (open) {
      setProposal({ name: "", slug: "", description: "" });
      setFields({});
      setError("");
      setPending(false);
      setUnknown(false);
      setSlugEdited(false);
      attempt.current = null;
    }
    return () => {
      if (owner.current === current) owner.current = null;
    };
  }, [open, organization.id]);
  async function send(e?: FormEvent) {
    e?.preventDefault();
    const current = owner.current;
    if (!current || current.pending || pending || unknown) return;
    const payload = attempt.current || {
      ...proposal,
      operationId: crypto.randomUUID(),
    };
    const job = Symbol();
    current.job = job;
    current.pending = true;
    const isCurrent = () => owner.current === current && current.job === job;
    attempt.current = payload;
    setPending(true);
    setError("");
    setFields({});
    try {
      const result = await api<{ project: Project }>(
        `/api/organizations/${current.organizationId}/projects`,
        payload,
      );
      if (isCurrent()) callbacks.current.onCreated(result.project);
    } catch (e) {
      if (!isCurrent()) return;
      const failure = e as ApiError;
      setError(formErrorMessage(failure));
      setFields(failure.fields || {});
      setUnknown(!failure.status || failure.status >= 500);
      if (failure.status && failure.status < 500) attempt.current = null;
      if ([401, 403, 404].includes(failure.status)) {
        callbacks.current.onAccessLost();
        if (isCurrent()) callbacks.current.onClose();
      }
      const field = Object.keys(failure.fields || {})[0];
      requestAnimationFrame(() => {
        if (!isCurrent()) return;
        const input = field === "name" ? nameInput.current
          : field === "slug" ? slugInput.current
          : field === "description" ? descriptionInput.current : null;
        if (input?.isConnected && !input.disabled && !input.readOnly) focusFieldContext(input);
      });
    } finally {
      if (isCurrent()) {
        current.pending = false;
        setPending(false);
      }
    }
  }
  async function check() {
    const current = owner.current;
    const operationId = attempt.current?.operationId;
    if (!current || current.pending || pending || !operationId) return;
    const job = Symbol();
    current.job = job;
    current.pending = true;
    const isCurrent = () => owner.current === current && current.job === job;
    setPending(true);
    try {
      const result = await api<{ project: Project }>(
        `/api/organizations/${current.organizationId}/project-operations/${operationId}`,
      );
      if (isCurrent()) callbacks.current.onCreated(result.project);
    } catch (e) {
      if (!isCurrent()) return;
      const failure = e as ApiError;
      if (failure.status === 410) {
        setUnknown(false);
        attempt.current = null;
        setError(
          "This creation attempt is no longer available. Start a new Project explicitly if needed.",
        );
      } else if (failure.status === 404) {
        setUnknown(false);
        setError(
          "No currently accessible Project was found for this attempt. You may retry with the same operation identity.",
        );
      } else setError(formErrorMessage(failure));
    } finally {
      if (isCurrent()) {
        current.pending = false;
        setPending(false);
      }
    }
  }
  function change(field: keyof typeof proposal, value: string) {
    setProposal((current) => ({
      ...current,
      [field]: value,
      ...(field === "name" && !slugEdited
        ? {
            slug: value
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, ""),
          }
        : {}),
    }));
    attempt.current = null;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !pending && !unknown) onClose();
      }}
    >
      <DialogContent className="project-action-dialog project-create-dialog" showCloseButton={!pending && !unknown}>
        <header className="project-action-header"><DialogTitle>Create Project</DialogTitle></header>
        <form className="entry-form" noValidate onSubmit={send}>
          <div className="project-action-body">
          {error && (
            <div className="ossie-alert" role="alert">
              {error}
            </div>
          )}
          <Field
            id="create-project-name"
            label="Project name"
            help="Required · up to 120 characters"
            error={fields.name}
          >
            <Input
              id="create-project-name"
              ref={nameInput}
              value={proposal.name}
              maxLength={120}
              readOnly={pending || unknown}
              aria-invalid={!!fields.name}
              aria-describedby={fieldDescription(
                "create-project-name",
                "help",
                fields.name,
              )}
              onChange={(e) => change("name", e.target.value)}
            />
          </Field>
          <Field
            id="create-project-slug"
            label="Project URL slug"
            help="Unique within this Organization. Use lowercase letters, numbers, and hyphens."
            error={fields.slug}
          >
            <Input
              id="create-project-slug"
              ref={slugInput}
              value={proposal.slug}
              maxLength={63}
              readOnly={pending || unknown}
              aria-invalid={!!fields.slug}
              aria-describedby={fieldDescription(
                "create-project-slug",
                "help",
                fields.slug,
              )}
              onChange={(e) => {
                setSlugEdited(true);
                change("slug", e.target.value);
              }}
            />
          </Field>
          <Field
            id="create-project-description"
            label="Description (optional)"
            error={fields.description}
          >
            <Textarea
              id="create-project-description"
              ref={descriptionInput}
              value={proposal.description}
              readOnly={pending || unknown}
              aria-invalid={!!fields.description}
              aria-describedby={fieldDescription(
                "create-project-description",
                undefined,
                fields.description,
              )}
              onChange={(e) => change("description", e.target.value)}
            />
          </Field>
          </div>
          <footer className="project-form-actions project-action-footer">
            <IconButton label="Cancel"
              type="button"
              variant="neutral"
              disabled={pending || unknown}
              onClick={onClose}
            ><BackActionIcon /></IconButton>
            {unknown ? (
              <IconButton type="button" disabled={pending} onClick={check} label={pending ? "Checking…" : "Check creation status"}><RefreshAnalyticsIcon /></IconButton>
            ) : (
              <IconButton type="submit" disabled={pending} label={pending ? "Creating…" : "Create Project"}><CreateProjectIcon /></IconButton>
            )}
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export { ProjectScreen } from "./ProjectScreen";
