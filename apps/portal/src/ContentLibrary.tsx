import { canManageProjectContent } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CreateContentIcon, SearchActionIcon, DeleteActionIcon, DuplicateActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { parseDocumentScreenshotReturn } from "./step-screenshot-capture-return";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DraftKind } from "@ossie/shared";
import { FileText, Play, Search } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import type { Project } from "./projects-api";
import {
  acceptedBrowserHref,
  beforeNavigateEvent,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { ContentCreate } from "./ContentCreate";
import { DocumentHistory } from "./DocumentHistory";
import { DemoHistory } from "./DemoHistory";
import { ContentEditorLifecycle } from "./ContentEditorLifecycle";
import { ContentLifecycle } from "./ContentLifecycle";
import { ContentDuplicate } from './ContentDuplicate';
import { ContentRecovery } from "./ContentRecovery";
import { readRestoreIdentity } from "./document-restore-recovery";
import {
  contentCount,
  contentDenied,
  contentError,
  storedContentOperation,
  type ContentPage,
  type ContentSummary,
} from "./content-types";
import "./content.css";

export function ContentLibrary({
  project,
  actorUserId,
  kind,
  onProject,
  onBack,
  onAccessLost,
}: {
  project: Project;
  actorUserId: string;
  kind: DraftKind;
  onProject: (project: Project) => void;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation(),
    params = new URLSearchParams(route.split("?")[1]);
  const prefix = kind === "document" ? "documents" : "demos",
    plural = kind === "document" ? "Documents" : "Demos",
    singular = kind === "document" ? "Document" : "Demo";
  const q = params.get(`${prefix}Q`) ?? "",
    sort = params.get(`${prefix}Sort`) === "name" ? "name" : "newest";
  const rawPage = Number(params.get(`${prefix}Page`)),
    page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = [25, 50, 100].includes(
    Number(params.get(`${prefix}PageSize`)),
  )
    ? Number(params.get(`${prefix}PageSize`))
    : 25;
  const recoveryView = params.get(`${prefix}Status`) === 'deleted';
  const selected = params.get("contentId");
  const screenshotCaptureReturn = selected ? parseDocumentScreenshotReturn(acceptedBrowserHref(), { origin: window.location.origin, projectId: project.id, contentId: selected, kind }) : null;
  // A manually reopened saved/editor URL must resolve the same pending operation
  // before it can mount a new collaboration room.
  const recoveryScope = useRef<string | null>(null);
  const selectedScope = `${actorUserId}:${project.id}:${selected}`;
  let recoveringRestore = recoveryScope.current === selectedScope;
  if (selected) {
    try {
      const storedRestore = readRestoreIdentity(sessionStorage, {
        actorId: actorUserId,
        projectId: project.id,
        contentId: selected,
      });
      if (storedRestore) {
        recoveryScope.current = selectedScope;
        recoveringRestore = true;
      }
    } catch {}
  }
  const query = new URLSearchParams({
    kind,
    q,
    sort,
    page: String(page),
    pageSize: String(pageSize),
  }).toString();
  const path = `/api/projects/${encodeURIComponent(project.id)}/contents`,
    storageKey = `ossie:content-create:${actorUserId}:${project.id}:${kind}`;
  const [draft, setDraft] = useState(q),
    [result, setResult] = useState<ContentPage | null>(null),
    [confirmedQuery, setConfirmedQuery] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [authorityError, setAuthorityError] = useState(""),
    [denied, setDenied] = useState(false),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(() => !!storedContentOperation(storageKey)),
    [createOpen, setCreateOpen] = useState(
      () => !!storedContentOperation(storageKey),
    ),
    [lifecycleTarget, setLifecycleTarget] = useState<string | null>(null),
    [duplicateTarget, setDuplicateTarget] = useState<string | null>(null);
  const alive = useRef(false),
    epoch = useRef(0),
    reads = useRef(0),
    blocked = useRef(busy),
    authorized = useRef(true),
    heading = useRef<HTMLHeadingElement>(null),
    focusPage = useRef(false),
    trigger = useRef<HTMLButtonElement | null>(null);
  const callbacks = useRef({ onProject, onAccessLost });
  callbacks.current = { onProject, onAccessLost };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      reads.current++;
    };
  }, []);
  const loseAccess = useCallback(() => {
    if (!alive.current) return;
    authorized.current = false;
    epoch.current++;
    reads.current++;
    blocked.current = false;
    setBusy(false);
    setCreateOpen(false);
    setLifecycleTarget(null);
    setDuplicateTarget(null);
    setResult(null);
    setDraft("");
    setError("");
    setAuthorityError("");
    setDenied(true);
    setLoading(false);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    callbacks.current.onAccessLost();
  }, [storageKey]);
  const checkAuthority = useCallback(async () => {
    const version = epoch.current;
    try {
      const value = await api<{ project: Project }>(
        `/api/projects/${encodeURIComponent(project.id)}`,
      );
      if (!alive.current || !authorized.current || version !== epoch.current)
        return false;
      setAuthorityError("");
      callbacks.current.onProject(value.project);
      return true;
    } catch (failure) {
      if (!alive.current || !authorized.current || version !== epoch.current)
        return false;
      if (contentDenied(failure)) {
        loseAccess();
        return false;
      }
      setAuthorityError(contentError(failure));
      throw failure;
    }
  }, [project.id, loseAccess]);
  function update(
    values: Record<string, string | number | null>,
    replace = false,
    accepted?: () => void,
  ) {
    if (blocked.current || !authorized.current) return;
    if (Object.hasOwn(values, "history")) recoveryScope.current = null;
    const next = new URLSearchParams(params);
    if (recoveryView && Object.hasOwn(values, 'history')) next.delete(`${prefix}Status`);
    if (Object.hasOwn(values, "contentId") && values.contentId !== selected) {
      next.delete("contentEdit");
      next.delete("demoPreview");
      next.delete("stepId"); next.delete("captureOperationId");
      for (const name of [...next.keys()])
        if (name.startsWith("history")) next.delete(name);
    }
    for (const [name, value] of Object.entries(values)) {
      if (value === null || value === "") next.delete(name);
      else next.set(name, String(value));
    }
    navigate(`/projects/${project.id}?${next}`, replace, accepted);
  }
  function pageTo(next: number) {
    focusPage.current = true;
    update({ [`${prefix}Page`]: next });
  }
  useEffect(() => setDraft(q), [q]);
  useEffect(() => {
    if (draft === q || busy) return;
    const timer = setTimeout(
      () => update({ [`${prefix}Q`]: draft, [`${prefix}Page`]: 1 }, true),
      300,
    );
    return () => clearTimeout(timer);
  }, [draft, q, busy]);
  const loader = useRef<(background?: boolean) => Promise<void>>(
    async () => {},
  );
  async function load(background = false) {
    if (!authorized.current || blocked.current || selected || recoveryView) return;
    const sequence = ++reads.current,
      version = epoch.current;
    setLoading(true);
    setError("");
    try {
      if (!(await checkAuthority())) return;
      const value = await api<ContentPage>(`${path}?${query}`);
      if (
        !alive.current ||
        sequence !== reads.current ||
        version !== epoch.current ||
        blocked.current
      )
        return;
      const last = Math.max(1, Math.ceil(value.total / pageSize));
      if (page > last) {
        update({ [`${prefix}Page`]: last }, true);
        return;
      }
      setResult(value);
      setConfirmedQuery(query);
      if (focusPage.current && !background) {
        focusPage.current = false;
        window.requestAnimationFrame(() => {
          heading.current?.scrollIntoView({ block: "start" });
          heading.current?.focus({ preventScroll: true });
        });
      }
    } catch (failure) {
      if (
        !alive.current ||
        sequence !== reads.current ||
        version !== epoch.current
      )
        return;
      if (contentDenied(failure)) loseAccess();
      else setError(contentError(failure));
    } finally {
      if (
        alive.current &&
        sequence === reads.current &&
        version === epoch.current
      )
        setLoading(false);
    }
  }
  loader.current = load;
  useEffect(() => {
    void loader.current();
    return () => {
      reads.current++;
    };
  }, [query, retry, selected, recoveryView]);
  useEffect(() => {
    // Authority checks have their own epoch and never invalidate foreground collection reads.
    const refresh = () => {
      if (!authorized.current || recoveryView) return;
      if (blocked.current || selected) void checkAuthority().catch(() => {});
      else void loader.current(true);
    };
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [checkAuthority, selected, recoveryView]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (blocked.current) event.preventDefault();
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
  function created(content: ContentSummary) {
    blocked.current = false;
    setBusy(false);
    setCreateOpen(false);
    update({ contentId: content.id, contentEdit: 1, [`${prefix}Status`]: null });
    setRetry((value) => value + 1);
  }
  function openCreate(event: React.MouseEvent<HTMLButtonElement>) {
    if (blocked.current || lifecycleTarget || duplicateTarget) return;
    trigger.current = event.currentTarget;
    setCreateOpen(true);
  }
  function reviewDelete(contentId: string, event: React.MouseEvent<HTMLButtonElement>) {
    if (blocked.current || createOpen || lifecycleTarget || duplicateTarget || loading || error || authorityError
      || !authorized.current || project.role === 'member') return;
    trigger.current = event.currentTarget;
    // Retire a foreground/background list read before opening the named review.
    epoch.current++; reads.current++;
    setLifecycleTarget(contentId);
  }
  const finalFocus = () =>
    trigger.current?.isConnected && !trigger.current.disabled
      ? trigger.current
      : heading.current;
  function closeLifecycle() {
    setLifecycleTarget(null);
    setRetry(value => value + 1);
    // Conditional unmount and the collection reload can retire or disable the
    // invoker before the popup restores focus. Return after that render settles.
    window.requestAnimationFrame(() => {
      if (alive.current && authorized.current) finalFocus()?.focus({ preventScroll: true });
    });
  }
  if (denied)
    return (
      <div className="collection-state">
        <EmptyStateIllustration kind="permission" />
        <h1>This library is unavailable</h1>
        <p>Your access changed. Private Drafts and titles have been hidden.</p>
        <Button onClick={onBack}>Back to Projects</Button>
      </div>
    );
  // A retained creation UUID must finish its existing recovery before another
  // lifecycle controller can own the navigation guard, including on a cold URL.
  if (recoveryView && !createOpen && !recoveringRestore) return <ContentRecovery key={`${actorUserId}:${project.organizationId}:${project.id}:${kind}`}
    project={project} actorId={actorUserId} query={{ kind, q, sort, page, pageSize: pageSize as 25 | 50 | 100 }}
    checkAuthority={checkAuthority}
    onBusy={value => { blocked.current = value; setBusy(value); }}
    onActive={() => update({ [`${prefix}Status`]: null, [`${prefix}Page`]: 1, contentId: null })}
    onClearFilters={() => update({ [`${prefix}Status`]: null, [`${prefix}Q`]: null, [`${prefix}Sort`]: null, [`${prefix}Page`]: 1, contentId: null })}
    onQuery={next => update({ [`${prefix}Q`]: next.q, [`${prefix}Sort`]: next.sort, [`${prefix}Page`]: next.page, [`${prefix}PageSize`]: next.pageSize }, true)} />;
  if (
    selected && kind === "demo" && (params.get("history") === "1" || recoveringRestore) && !createOpen
  ) return <DemoHistory key={`${project.id}:${selected}`} contentId={selected} projectId={project.id}
    actorUserId={actorUserId} canRestore={canManageProjectContent(project.role)}
    onEditor={() => update({ history: null, historyPreview: null, demoPreview: null, contentEdit: 1 })}
    onBack={() => update({ history: null, historyPreview: null, demoPreview: null })}
    onAccessLost={loseAccess} checkAuthority={checkAuthority} />;
  if (
    selected &&
    kind === "document" &&
    (params.get("history") === "1" || recoveringRestore) &&
    !createOpen
  )
    return (
      <DocumentHistory
        key={selected}
        contentId={selected}
        projectId={project.id}
        actorUserId={actorUserId}
        canRestore={canManageProjectContent(project.role)}
        onEditor={() =>
          update({ history: null, historyPreview: null, contentEdit: 1 })
        }
        checkAuthority={checkAuthority}
        onAccessLost={loseAccess}
        onBack={() => update({ history: null, historyPreview: null })}
      />
    );
  if (selected && !createOpen)
    return (
      <ContentEditorLifecycle
        key={`${actorUserId}:${project.organizationId}:${project.id}:${selected}:${kind}`}
        id={selected}
        actorUserId={actorUserId}
        project={project}
        kind={kind}
        screenshotCaptureReturn={screenshotCaptureReturn ?? undefined}
        initialEditing={!!screenshotCaptureReturn || params.get("contentEdit") === "1" || (kind === "demo" && params.get("demoPreview") === "1")}
        checkAuthority={checkAuthority}
        onAccessLost={loseAccess}
        onEditingChange={(editing, accepted) => update({
          contentEdit: editing ? 1 : null, demoPreview: null,
          // Keep strict capture-return deep links intact until the user leaves.
          ...(!editing ? { stepId: null, captureOperationId: null } : {}),
        }, false, accepted)}
        onAnalytics={() => navigate(`/projects/${project.id}?${new URLSearchParams({ view: "analytics", contentId: selected, analyticsKind: kind })}`)}
        onHistory={() => update({ history: 1, contentEdit: null, demoPreview: null })}
        onBack={() => { focusPage.current = true; update({ contentId: null }); }}
        onBusy={value => { blocked.current = value; setBusy(value); }}
        onOpenCopy={operation => update({ contentId: operation.copy.id, contentEdit: 1, history: null, historyPreview: null })}
      />
    );
  const underlyingEmpty =
      !!result && result.totalAll === 0 && !loading && !error,
    filtered = !!(draft || q || sort !== "newest" || page !== 1);
  const Icon = kind === "document" ? FileText : Play;
  const pagination = result && <CollectionPagination
    total={result.total} page={result.page} pageSize={result.pageSize}
    disabled={loading || busy || !!error}
    onPage={pageTo}
    onPageSize={(size) => {
      focusPage.current = true;
      update({ [`${prefix}PageSize`]: size, [`${prefix}Page`]: 1 });
    }}
  />;
  return (
    <section className="content-library">
      <div className="collection-heading">
        <div>
          <h1 className="workspace-page-title" ref={heading} tabIndex={-1}>
            {plural}
          </h1>
        </div>
        <IconButton label={`Create ${singular}`} disabled={busy || !!authorityError || loading} onClick={openCreate}>
          <CreateContentIcon kind={kind} />
        </IconButton>
      </div>
      {result && !underlyingEmpty && (
        <p data-slot="saved-draft-count" className="sr-only">
          {result.totalAll} saved Draft{result.totalAll === 1 ? "" : "s"}
        </p>
      )}
      {authorityError && (
        <div role="alert" className="form-error">
          {authorityError} Access could not be refreshed.{" "}
          <Button
            variant="neutral"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry loading
          </Button>
        </div>
      )}
      <div className="workspace-card content-collection" aria-busy={loading}>
          <form
            className="content-filters collection-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              update({ [`${prefix}Q`]: draft, [`${prefix}Page`]: 1 });
            }}
          >
            <div>
              <label htmlFor="content-search">
                Search {plural.toLowerCase()}
              </label>
              <div className="content-search">
                <Search aria-hidden="true" />
                <Input
                  id="content-search"
                  type="search"
                  value={draft}
                  disabled={busy}
                  placeholder={`Search ${plural.toLowerCase()}`}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </div>
            </div>
            {project.role !== 'member' && <div>
              <label htmlFor="content-status">Status</label>
              <Select value="active" disabled={busy || createOpen || !!lifecycleTarget}
                onValueChange={value => { if (value === 'deleted') update({ [`${prefix}Status`]: 'deleted', [`${prefix}Page`]: 1, contentId: null }); }}>
                <SelectTrigger id="content-status"><SelectValue>Active</SelectValue></SelectTrigger>
                <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="deleted">Deleted</SelectItem></SelectContent>
              </Select>
            </div>}
            <div>
              <label htmlFor="content-sort">Sort</label>
              <Select
                value={sort}
                disabled={busy}
                onValueChange={(value) =>
                  update({
                    [`${prefix}Sort`]: String(value),
                    [`${prefix}Page`]: 1,
                  })
                }
              >
                <SelectTrigger id="content-sort">
                  <SelectValue>
                    {sort === "name" ? "Title" : "Recently updated"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Recently updated</SelectItem>
                  <SelectItem value="name">Title</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="collection-search-actions">
              <IconButton label="Search" type="submit" variant="neutral" disabled={busy}><SearchActionIcon /></IconButton>
              {filtered && <ClearFiltersButton label="Clear filters" disabled={busy} onClick={() => {
                setDraft("");
                update({ [`${prefix}Q`]: null, [`${prefix}Sort`]: null, [`${prefix}Status`]: null, [`${prefix}Page`]: 1 });
              }} />}
            </div>
          </form>
          {underlyingEmpty ? (
            <>
              <div className="collection-state content-empty">
                <EmptyStateIllustration
                  kind={kind === "document" ? "documents" : "demos"}
                />
                <div>
                  <h2>No {plural} yet</h2>
                  <p>
                    {kind === "document"
                      ? "Create a guide or capture a workflow."
                      : "Create a demo or capture a workflow."}
                  </p>
                  <details className="content-capture-help">
                    <summary>How to capture</summary>
                    <p>
                      Connect and sign in to this instance in the Ossie extension.
                      Choose this Organization and Project, then start a {singular} capture.
                    </p>
                  </details>
                </div>
              </div>
              {pagination}
            </>
          ) : loading && !result ? (
            <>
              <p role="status">
                Loading {plural.toLowerCase()}… Counts are not yet confirmed.
              </p>
              <div className="content-skeleton" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <div key={index} />
                ))}
              </div>
            </>
          ) : (
            <>
              <p role="status" className={(loading || confirmedQuery !== query || error) && !!result?.items.length ? "content-meta" : "sr-only"}>
                {loading ? "Updating… " : ""}
                {confirmedQuery !== query || error
                  ? "Last confirmed results: "
                  : ""}
                {result
                  ? `${result.total} matching ${result.total === 1 ? singular : plural.toLowerCase()}`
                  : "Results are unavailable."}
              </p>
              {error && (
                <div role="alert" className="form-error">
                  {error}
                  <Button
                    variant="neutral"
                    disabled={busy}
                    onClick={() => setRetry((value) => value + 1)}
                  >
                    Retry loading
                  </Button>
                </div>
              )}
              {result?.items.length ? (
                <>
                <div className="content-row-labels" aria-hidden="true"><div>
                  <span>{singular}</span><span>{kind === "document" ? "Steps" : "Screens"}</span><span>Updated by</span><span>Updated</span>
                </div><span>Actions</span></div>
                <VirtualList
                  items={result.items}
                  getKey={(item) => item.id}
                  label={`${plural} results`}
                  rowGap={0}
                  total={result.total}
                  offset={(result.page - 1) * result.pageSize}
                  resetKey={`${confirmedQuery}:${project.id}`}
                  renderItem={(item) => (
                    <div className="content-row-actions">
                    <button
                      className="content-row"
                      disabled={busy || loading || !!error || !!authorityError}
                      onClick={() => update({ contentId: item.id })}
                    >
                      <span className="content-row-identity">
                        <span className="content-row-icon"><Icon aria-hidden="true" /></span>
                        <span><strong title={item.title}>{item.title}</strong>{item.summary && <span className="content-row-summary" title={item.summary}>{item.summary}</span>}</span>
                      </span>
                      <span className="content-row-metadata">
                        <span className="content-row-count">{contentCount(item)}</span>
                        <span className="content-row-author" title={item.updatedBy.name}>{item.updatedBy.name}</span>
                        <time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString()}</time>
                      </span>
                    </button>
                    <div className="content-row-tools">
                    <IconButton label={`Duplicate ${singular} “${item.title}”`} density="compact" variant="neutral" disabled={busy || loading || !!error || !!authorityError}
                      onClick={event => {
                        if (blocked.current || createOpen || lifecycleTarget || duplicateTarget) return;
                        trigger.current = event.currentTarget;
                        setDuplicateTarget(item.id);
                      }}><DuplicateActionIcon /></IconButton>
                    {project.role !== 'member' && <IconButton density="compact" variant="danger"
                      disabled={busy || loading || !!error || !!authorityError}
                      label={`Delete ${singular} “${item.title}”`}
                      onClick={event => reviewDelete(item.id, event)}><DeleteActionIcon /></IconButton>}
                    </div>
                    </div>
                  )}
                />
                </>
              ) : result && !loading && !error ? (
                <div className="collection-state">
                  <EmptyStateIllustration
                    kind={kind === "document" ? "documents" : "demos"}
                  />
                  <h2>No matching {plural.toLowerCase()}</h2>
                  <p>Try another title or clear the search.</p>
                </div>
              ) : null}
              {pagination}
            </>
          )}
      </div>
      {createOpen && (
        <ContentCreate
          projectId={project.id}
          kind={kind}
          storageKey={storageKey}
          finalFocus={finalFocus}
          onClose={() => {
            setCreateOpen(false);
          }}
          onCreated={created}
          onAccessLost={loseAccess}
          onBusy={(value) => {
            blocked.current = value;
            setBusy(value);
          }}
        />
      )}
      {duplicateTarget && <ContentDuplicate
        key={`${actorUserId}:${project.organizationId}:${project.id}:${duplicateTarget}:${kind}`}
        scope={{ actorId: actorUserId, organizationId: project.organizationId, projectId: project.id, contentId: duplicateTarget, kind }}
        projectName={project.name} canRead={!denied && authorized.current}
        checkAuthority={checkAuthority} finalFocus={() => trigger.current?.isConnected ? trigger.current : heading.current}
        onBusy={value => { blocked.current = value; setBusy(value); }}
        onUnavailable={() => { setRetry(value => value + 1); void checkAuthority(); }}
        onConfirmed={() => setRetry(value => value + 1)}
        onClose={() => { if (!blocked.current) setDuplicateTarget(null); }}
        onOpenCopy={operation => {
          if (blocked.current) return;
          setDuplicateTarget(null);
          update({ contentId: operation.copy.id, contentEdit: 1, history: null, historyPreview: null });
        }} />}
      {lifecycleTarget && <ContentLifecycle
        key={`${actorUserId}:${project.id}:${lifecycleTarget}:${kind}`}
        scope={{ contentId: lifecycleTarget, projectId: project.id, organizationId: project.organizationId, kind }}
        actorId={actorUserId} canManage={canManageProjectContent(project.role)} action="delete"
        finalFocus={finalFocus} checkAuthority={checkAuthority}
        onBusy={value => { blocked.current = value; setBusy(value); }}
        onClose={closeLifecycle}
        onUnavailable={() => { void checkAuthority().catch(() => {}); setRetry(value => value + 1); }}
        onConfirmed={() => { setRetry(value => value + 1); }}
      />}
    </section>
  );
}
