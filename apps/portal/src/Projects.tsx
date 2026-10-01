import {
  useCallback,
  useEffect,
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
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { api, ApiError, type Organization } from "./api";
import { type Project, type ProjectPage } from "./projects-api";
import { navigate, useBrowserLocation } from "./navigation";
import { ProjectSettings } from "./ProjectSettings";
import { ProjectMembers } from "./ProjectMembers";
import "./projects.css";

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
export function ProjectsLibrary({
  organization,
  onOpen,
  onAccessLost,
}: {
  organization: Organization;
  onOpen: (project: Project) => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const query = params.get("q") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const pageSize = [25, 50, 100].includes(Number(params.get("pageSize")))
    ? Number(params.get("pageSize"))
    : 25;
  const role = ["owner", "member"].includes(params.get("role") || "")
    ? params.get("role")!
    : "all";
  const sort = params.get("sort") === "name" ? "name" : "updated";
  const [search, setSearch] = useState(query);
  const [result, setResult] = useState<ProjectPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [create, setCreate] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterPage = useRef(false);
  const scopeKey = organization.id;
  const accessRef = useRef(onAccessLost);
  accessRef.current = onAccessLost;
  function update(updates: Record<string, string>, replace = false) {
    const next = new URLSearchParams(location.search);
    next.set("tab", "projects");
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    navigate(`/?${next}`, replace);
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
    });
    api<ProjectPage>(`/api/organizations/${scopeKey}/projects?${request}`)
      .then((data) => {
        if (ignore) return;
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
  }, [scopeKey, query, page, pageSize, role, sort, retry]);
  return (
    <section className="projects-library">
      <div className="collection-heading">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            Projects
          </h1>
          <p>Find the work your Organization is building.</p>
        </div>
        <Button disabled={denied} onClick={() => setCreate(true)}>
          New Project
        </Button>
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
            className="project-search-controls"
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
                {search && (
                  <Button
                    variant="neutral"
                    type="button"
                    aria-label="Clear project search"
                    onClick={() => {
                      setSearch("");
                      update({ q: "", page: "1" });
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
            <SelectControl
              id="project-role"
              label="Role"
              value={role}
              options={[
                { value: "all", label: "Any role" },
                { value: "owner", label: "Owned by me" },
                { value: "member", label: "Shared with me" },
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
            <Button type="submit" variant="neutral">
              Search
            </Button>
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
              <p className="collection-result-status" role="status">
                {loading
                  ? "Updating results…"
                  : `${result.total} matching Project${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""} · ${result.items.length} on this page`}
              </p>
              {result.totalAll === 0 ? (
                <CollectionState
                  kind="projects"
                  title="Create your first Project"
                  copy="Projects keep your Documents, Demos, media, and teammates together."
                >
                  <Button onClick={() => setCreate(true)}>
                    Create Project
                  </Button>
                </CollectionState>
              ) : result.total === 0 ? (
                <CollectionState
                  kind="projects"
                  title="No matching Projects"
                  copy="Try another search or clear your filters."
                >
                  <Button
                    variant="neutral"
                    onClick={() => {
                      setSearch("");
                      update({ q: "", role: "all", page: "1" });
                    }}
                  >
                    Clear filters
                  </Button>
                </CollectionState>
              ) : (
                <div
                  aria-busy={loading}
                  className={loading ? "collection-updating" : ""}
                >
                  <div className="project-row-labels" aria-hidden="true">
                    <span>Project</span>
                    <span>Role</span>
                    <span>Members</span>
                    <span>Updated</span>
                  </div>
                  <VirtualList
                    items={result.items}
                    getKey={(p) => p.id}
                    label="Project results"
                    total={result.total}
                    offset={(result.page - 1) * result.pageSize}
                    resetKey={`${scopeKey}:${query}:${role}:${sort}:${result.page}:${result.pageSize}`}
                    renderItem={(project) => (
                      <article className="project-row">
                        <div>
                          <button
                            className="project-name"
                            type="button"
                            onClick={() => onOpen(project)}
                          >
                            {project.name}
                          </button>
                          <p>{project.description || "No description"}</p>
                        </div>
                        <span className="project-role-badge">
                          {project.role === "admin"
                            ? "Admin"
                            : project.role === "owner"
                              ? "Owner"
                              : "Member"}
                        </span>
                        <span>
                          {project.memberCount} member
                          {project.memberCount === 1 ? "" : "s"}
                        </span>
                        <time dateTime={project.updatedAt}>
                          {new Date(project.updatedAt).toLocaleDateString()}
                        </time>
                      </article>
                    )}
                  />
                  <CollectionPagination
                    total={result.total}
                    page={result.page}
                    pageSize={result.pageSize}
                    disabled={loading}
                    onPage={(next) => {
                      focusAfterPage.current = true;
                      update({ page: String(next) });
                    }}
                    onPageSize={(next) =>
                      update({ pageSize: String(next), page: "1" })
                    }
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}
      <CreateProject
        open={create}
        organization={organization}
        onClose={() => setCreate(false)}
        onCreated={(project) => {
          setCreate(false);
          onOpen(project);
        }}
        onAccessLost={onAccessLost}
      />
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
function CreateProject({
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
  useEffect(() => {
    if (open) {
      setProposal({ name: "", slug: "", description: "" });
      setFields({});
      setError("");
      setUnknown(false);
      setSlugEdited(false);
      attempt.current = null;
    }
  }, [open]);
  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (pending || unknown) return;
    const payload = attempt.current || {
      ...proposal,
      operationId: crypto.randomUUID(),
    };
    attempt.current = payload;
    setPending(true);
    setError("");
    setFields({});
    try {
      onCreated(
        (
          await api<{ project: Project }>(
            `/api/organizations/${organization.id}/projects`,
            payload,
          )
        ).project,
      );
    } catch (e) {
      const failure = e as ApiError;
      setError(failure.message);
      setFields(failure.fields || {});
      setUnknown(!failure.status || failure.status >= 500);
      if (failure.status && failure.status < 500) attempt.current = null;
      if ([401, 403, 404].includes(failure.status)) {
        onAccessLost();
        onClose();
      }
      requestAnimationFrame(() =>
        document
          .getElementById(
            `create-project-${Object.keys(failure.fields || {})[0]}`,
          )
          ?.focus(),
      );
    } finally {
      setPending(false);
    }
  }
  async function check() {
    if (!attempt.current) return;
    setPending(true);
    try {
      onCreated(
        (
          await api<{ project: Project }>(
            `/api/organizations/${organization.id}/project-operations/${attempt.current.operationId}`,
          )
        ).project,
      );
    } catch (e) {
      const failure = e as ApiError;
      if (failure.status === 404) {
        setUnknown(false);
        setError(
          "No committed Project was found for this attempt. You may retry with the same operation identity.",
        );
      } else setError(failure.message);
    } finally {
      setPending(false);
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
      <DialogContent showCloseButton={!pending && !unknown}>
        <DialogTitle>Create Project</DialogTitle>
        <DialogDescription>
          Keep a workflow and its team in one place in {organization.name}.
        </DialogDescription>
        <form className="entry-form" noValidate onSubmit={send}>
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
          <p className="invitation-note">
            You'll be the Project Owner. Your Project starts empty.
          </p>
          <div className="project-form-actions">
            <Button
              type="button"
              variant="neutral"
              disabled={pending || unknown}
              onClick={onClose}
            >
              Cancel
            </Button>
            {unknown ? (
              <Button type="button" disabled={pending} onClick={check}>
                {pending ? "Checking…" : "Check creation status"}
              </Button>
            ) : (
              <Button type="submit" disabled={pending}>
                {pending ? "Creating…" : "Create Project"}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function ProjectScreen({
  onContext,
  id,
  onBack,
  onAccessLost,
}: {
  id: string;
  onContext: (organizationId: string) => Promise<void>;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const detailParams = new URLSearchParams(route.split("?")[1]);
  function detailRoute(view: "settings" | "members" | null, transfer = false) {
    const next = new URLSearchParams(detailParams);
    if (view) next.set("view", view);
    else next.delete("view");
    if (transfer) next.set("memberAction", "transfer");
    else next.delete("memberAction");
    navigate(`/projects/${id}${next.size ? `?${next}` : ""}`);
  }
  const settings = detailParams.get("view") === "settings";
  const members = detailParams.get("view") === "members";
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const accessRef = useRef(onAccessLost);
  accessRef.current = onAccessLost;
  const contextRef = useRef(onContext);
  contextRef.current = onContext;
  const overviewProject = useRef(project);
  overviewProject.current = project;
  useEffect(() => {
    if (settings || members) return;
    let active = true;
    let reading = false;
    async function refreshAccess() {
      if (!active || reading || !overviewProject.current) return;
      reading = true;
      try {
        const result = await api<{ project: Project }>(`/api/projects/${id}`);
        if (active) setProject(result.project);
      } catch (failure) {
        if (!active) return;
        setProject(null);
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        ) {
          setDenied(true);
          accessRef.current();
        } else setError((failure as Error).message);
      } finally {
        reading = false;
      }
    }
    const refresh = () => void refreshAccess();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [id, settings, members]);
  useEffect(() => {
    let ignore = false;
    setProject(null);
    setError("");
    setDenied(false);
    setLoading(true);
    api<{ project: Project }>(`/api/projects/${id}`)
      .then(async (r) => {
        if (ignore) return;
        await contextRef.current(r.project.organizationId);
        if (!ignore) setProject(r.project);
      })
      .catch((e) => {
        if (ignore) return;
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
  }, [id, retry]);
  if (loading)
    return (
      <div className="collection-card">
        <div
          className="collection-skeleton"
          role="status"
          aria-label="Loading Project"
        >
          <div />
          <div />
        </div>
      </div>
    );
  if (denied)
    return (
      <CollectionState
        kind="permission"
        title="This Project is unavailable"
        copy="Choose a Project you can access."
      >
        <Button onClick={onBack}>Back to Projects</Button>
      </CollectionState>
    );
  if (error || !project)
    return (
      <CollectionState
        kind="offline"
        title="We couldn't load this Project"
        copy={error}
      >
        <Button onClick={() => setRetry((r) => r + 1)}>Retry loading</Button>
        <Button variant="neutral" onClick={onBack}>
          Back to Projects
        </Button>
      </CollectionState>
    );
  if (members)
    return (
      <ProjectMembers
        key={id}
        project={project}
        onProject={setProject}
        onBack={() => detailRoute(null)}
        onAccessLost={() => {
          setProject(null);
          setDenied(true);
          onAccessLost();
        }}
      />
    );
  if (settings)
    return (
      <ProjectSettings
        key={id}
        project={project}
        onProject={setProject}
        onBack={() => detailRoute(null)}
        onTransferOwnership={() => detailRoute("members", true)}
        onAccessLost={() => {
          setProject(null);
          setDenied(true);
          onAccessLost();
        }}
      />
    );
  return (
    <section className="project-overview">
      <div className="collection-heading">
        <div>
          <Button variant="neutral" onClick={onBack}>
            Back to Projects
          </Button>
          <h1>{project.name}</h1>
          <p>{project.description || "Your team's workflow space."}</p>
        </div>
        <Button variant="neutral" onClick={() => detailRoute("settings")}>
          Project settings
        </Button>
      </div>
      <div className="workspace-card">
        <h2>Project access</h2>
        <p>
          {project.owner.name} is the Project Owner. You have{" "}
          {project.role === "admin"
            ? "Organization Admin"
            : project.role === "owner"
              ? "Project Owner"
              : "Project Member"}{" "}
          access.
        </p>
        <p>
          {project.memberCount} direct member
          {project.memberCount === 1 ? "" : "s"}. Organization Admins also have
          inherited access.
        </p>
        <Button variant="neutral" onClick={() => detailRoute("members")}>
          Project members
        </Button>
      </div>
      <CollectionState
        kind="projects"
        title="A clean space for your workflows"
        copy="Documents, guided Demos, and captured media belong to this Project."
      />
    </section>
  );
}
