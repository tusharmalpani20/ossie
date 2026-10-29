import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import type { Project } from "./projects-api";
import { navigate, useBrowserLocation } from "./navigation";
import { ProjectSettings } from "./ProjectSettings";
import { ProjectOverview } from "./ProjectOverview";
import { ProjectMembers } from "./ProjectMembers";
import { MediaLibrary } from "./MediaLibrary";
import { ContentLibrary } from "./ContentLibrary";
import { ProjectLifecycle } from "./ProjectLifecycle";
import type { ProjectLifecycleState } from "./project-lifecycle-types";
import { DocumentLinkAnalytics } from "./DocumentLinkAnalytics";
import { DemoLinkAnalytics } from "./DemoLinkAnalytics";
import { ProjectDocumentAnalytics } from "./ProjectDocumentAnalytics";
import type { ProjectAnalyticsQuery, ProjectDocumentAnalyticsQuery } from "@ossie/shared";
import { ProjectAnalyticsOverview } from "./ProjectAnalyticsOverview";
import { DemoAnalyticsSummary } from "./DemoAnalyticsSummary";
import { ProjectSharedLinks } from "./ProjectSharedLinks";
import { sharedLinksQuery, sharedLinksParams, sharedLinksAnalyticsParams, sharedLinksContentAnalyticsParams, sharedLinksReturnQuery,
  defaultSharedLinksQuery, shareLinkAnalyticsParams, shareLinkAnalyticsReturn, sharedLinksShareParams, sharedLinksShareEntry } from "./shared-links-navigation";
import { contentAnalyticsQuery, projectAnalyticsQuery, projectAnalyticsParams, contentAnalyticsParams, linkAnalyticsParams } from "./analytics-navigation";

export function ProjectScreen({
  onContext,
  onNavigationContext,
  id,
  onBack,
  onAccessLost,
  actorUserId,
}: {
  id: string;
  actorUserId: string;
  onContext: (organizationId: string) => Promise<void>;
  onNavigationContext: (project: Project | null) => void;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const detailParams = new URLSearchParams(route.split("?")[1]);
  function detailRoute(
    view: "settings" | "members" | "media" | "documents" | "demos" | "analytics" | "links" | null,
    transfer = false,
    replace = false,
  ) {
    const next = new URLSearchParams(detailParams);
    if (view) next.set("view", view);
    else next.delete("view");
    if (view !== "documents" && view !== "demos" && view !== "analytics") next.delete("contentId");
    if (view !== "analytics") next.delete("linkId");
    if (view !== "analytics") {
      for (const key of ["from", "to", "status", "page", "kind", "analyticsKind", "analyticsSource", "summarySource", "projectFrom", "projectTo", "projectStatus", "projectPage", "projectKind"]) next.delete(key);
    }
    if (view !== "analytics" && view !== "links") {
      for (const key of ["linksQ", "linksKind", "linksStatus", "linksSort", "linksPage", "linksPageSize"]) next.delete(key);
    }
    if (view !== "links") for (const key of ['shareContentId', 'shareLinkId', 'shareKind', 'linksUnavailable']) next.delete(key);
    if (transfer) next.set("memberAction", "transfer");
    else next.delete("memberAction");
    navigate(`/projects/${id}${next.size ? `?${next}` : ""}`, replace);
  }
  function normalizeLifecycleRoute() {
    if (detailParams.has("view") || detailParams.has("memberAction"))
      detailRoute(null, false, true);
  }
  const settings = detailParams.get("view") === "settings";
  const members = detailParams.get("view") === "members";
  const media = detailParams.get("view") === "media";
  const analytics = detailParams.get("view") === "analytics";
  const sharedLinks = detailParams.get("view") === "links";
  const content =
    detailParams.get("view") === "documents" ||
    detailParams.get("view") === "demos";
  const [project, setProject] = useState<Project | null>(null);
  const [lifecycle, setLifecycle] = useState<ProjectLifecycleState | null>(
    null,
  );
  const [lifecycleFocus, setLifecycleFocus] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const accessRef = useRef(onAccessLost);
  accessRef.current = onAccessLost;
  const contextRef = useRef(onContext);
  contextRef.current = onContext;
  const navigationContextRef = useRef(onNavigationContext);
  navigationContextRef.current = onNavigationContext;
  // The shell never derives identity or management authority from a route hint.
  useEffect(() => {
    navigationContextRef.current(!loading && !denied && !error && !lifecycle ? project : null);
  }, [project, loading, denied, error, lifecycle]);
  useEffect(() => () => navigationContextRef.current(null), []);
  const overviewProject = useRef(project);
  overviewProject.current = project;
  useEffect(() => {
    if (settings || members || media || content || analytics || sharedLinks || lifecycle) return;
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
        if (failure instanceof ApiError && failure.status === 404) {
          try {
            const state = await api<ProjectLifecycleState>(
              `/api/projects/${id}/lifecycle`,
            );
            if (!active) return;
            if (state.state === "deleted") {
              setProject(null);
              setLifecycle(state);
              setLifecycleFocus(true);
              return;
            }
            setProject(state.project);
            return;
          } catch (statusFailure) {
            if (!active) return;
            if (
              !(statusFailure instanceof ApiError) ||
              ![401, 403, 404].includes(statusFailure.status)
            ) {
              setProject(null);
              setError((statusFailure as Error).message);
              return;
            }
          }
        }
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
  }, [id, settings, members, media, content, analytics, sharedLinks, !!lifecycle]);
  useEffect(() => {
    let ignore = false;
    setProject(null);
    setLifecycle(null);
    setError("");
    setDenied(false);
    setLoading(true);
    api<{ project: Project }>(`/api/projects/${id}`)
      .then(async (r) => {
        if (ignore) return;
        await contextRef.current(r.project.organizationId);
        if (!ignore) setProject(r.project);
      })
      .catch(async (e) => {
        if (ignore) return;
        if (e instanceof ApiError && e.status === 404) {
          try {
            const state = await api<ProjectLifecycleState>(
              `/api/projects/${id}/lifecycle`,
            );
            if (ignore) return;
            await contextRef.current(state.project.organizationId);
            if (ignore) return;
            if (state.state === "deleted") {
              setLifecycle(state);
              normalizeLifecycleRoute();
              return;
            }
            setProject(state.project);
            return;
          } catch (failure) {
            if (ignore) return;
            if (
              !(failure instanceof ApiError) ||
              ![401, 403, 404].includes(failure.status)
            ) {
              setError((failure as Error).message);
              return;
            }
          }
        }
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
  function acceptLifecycle(state: ProjectLifecycleState) {
    if (state.state === "deleted") {
      setProject(null);
      setLifecycle(state);
      setLifecycleFocus(true);
      normalizeLifecycleRoute();
    } else {
      setLifecycle(null);
      setProject(state.project);
      normalizeLifecycleRoute();
      setRetry((value) => value + 1);
    }
  }
  function lifecycleAccessLost() {
    setProject(null);
    setLifecycle(null);
    // Losing management rights may still leave direct Project Member access.
    // The normal loader establishes authority before showing the denied shell.
    setLoading(true);
    setRetry((value) => value + 1);
  }
  if (lifecycle)
    return (
      <ProjectLifecycle
        key={id}
        projectId={id}
        mode="recovery"
        initial={lifecycle}
        autoFocus={lifecycleFocus}
        onStatus={acceptLifecycle}
        onAccessLost={lifecycleAccessLost}
        onBack={onBack}
      />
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
  if (analytics) {
    const selectedQuery = contentAnalyticsQuery(detailParams);
    const selectedProjectQuery = projectAnalyticsQuery(detailParams);
    const contentId = detailParams.get("contentId") ?? undefined;
    const isDemo = detailParams.get("analyticsKind") === "demo";
    const kind = isDemo ? "demo" : "document";
    const returnQuery = projectAnalyticsQuery(detailParams, "project");
    const linksReturn = sharedLinksReturnQuery(detailParams);
    function go(params: URLSearchParams, replace = false) { navigate(`/projects/${id}?${params}`, replace); }
    function overviewRoute(query?: ProjectAnalyticsQuery, replace = false) { go(projectAnalyticsParams(detailParams, query), replace); }
    function summaryRoute(query?: ProjectDocumentAnalyticsQuery, replace = false) {
      go(contentAnalyticsParams(detailParams, contentId ?? "", kind, query), replace);
    }
    const accessLost = () => { detailRoute(null, false, true); lifecycleAccessLost(); };
    const source = detailParams.get("analyticsSource");
    if (detailParams.has("linkId")) {
      // A route hint selects a fixed receipt validator; it never grants access.
      const LinkAnalytics = isDemo ? DemoLinkAnalytics : DocumentLinkAnalytics;
      const summarySource = source === "summary" || source === "document" || source === "demo";
      const shareReturn = shareLinkAnalyticsReturn(detailParams);
      return <LinkAnalytics key={`${kind}:${id}:${contentId}:${detailParams.get("linkId")}:${selectedQuery?.from}:${selectedQuery?.to}`}
        projectId={id} contentId={contentId ?? ""} linkId={detailParams.get("linkId") ?? ""}
        initialRange={selectedQuery && { from: selectedQuery.from, to: selectedQuery.to }}
        backLabel={shareReturn ? "← Back to Sharing Links" : source === "links" && linksReturn ? "← Back to Shared Links" : source === "project" ? "← Back to Project analytics" : summarySource ? `← Back to ${isDemo ? "Demo" : "Document"} analytics` : "← Back to Shared Links"}
        onBack={() => shareReturn ? go(sharedLinksShareParams(shareReturn)) : source === "links" && linksReturn ? go(sharedLinksParams(linksReturn)) : source === "project" ? overviewRoute(selectedProjectQuery) : summarySource ? summaryRoute(selectedQuery) : go(sharedLinksParams(defaultSharedLinksQuery()))}
        onAccessLost={shareReturn ? () => { const next = sharedLinksParams(defaultSharedLinksQuery()); next.set('linksUnavailable', '1'); go(next, true); lifecycleAccessLost(); } : accessLost} />;
    }
    if (!contentId) return <ProjectAnalyticsOverview key={id} projectId={id} initialQuery={selectedProjectQuery}
      onBack={() => detailRoute(null)} onContents={() => detailRoute(null)} onAccessLost={accessLost}
      onQueryChange={query => overviewRoute(query, true)}
      onContent={(selectedId, selectedKind, query) => {
        const { kind: _filter, ...contentQuery } = query;
        go(contentAnalyticsParams(detailParams, selectedId, selectedKind, { ...contentQuery, page: 1 }, query));
      }}
      onLink={(selectedId, linkId, selectedKind, query) => go(linkAnalyticsParams(detailParams, selectedId, linkId, selectedKind, query, "project"))} />;
    const backLabel = detailParams.get("summarySource") === "links" && linksReturn ? "Back to Shared Links" : detailParams.get("summarySource") === "project" ? "Back to Project analytics" : `Back to ${isDemo ? "Demo" : "Document"}`;
    const onBack = () => detailParams.get("summarySource") === "links" && linksReturn ? go(sharedLinksParams(linksReturn)) : detailParams.get("summarySource") === "project" ? overviewRoute(returnQuery) : detailRoute(isDemo ? "demos" : "documents");
    const onLink = (selectedId: string, linkId: string, query: ProjectDocumentAnalyticsQuery) =>
      go(linkAnalyticsParams(detailParams, selectedId, linkId, kind, query, "summary"));
    if (isDemo) return <DemoAnalyticsSummary key={`${id}:${contentId}`} projectId={id} contentId={contentId}
      initialQuery={selectedQuery} backLabel={backLabel} onBack={onBack} onDemo={() => detailRoute("demos")}
      onProjectAnalytics={() => overviewRoute(returnQuery ?? (selectedQuery && { ...selectedQuery, kind: "all" }))}
      onAccessLost={accessLost} onQueryChange={query => summaryRoute(query, true)} onLink={onLink} />;
    return <ProjectDocumentAnalytics key={`${id}:${contentId}`} projectId={id} contentId={contentId}
      initialQuery={selectedQuery} backLabel={backLabel} onBack={onBack} onDocuments={() => detailRoute("documents")}
      onProjectAnalytics={() => overviewRoute(returnQuery ?? (selectedQuery && { ...selectedQuery, kind: "all" }))}
      onAccessLost={accessLost} onQueryChange={query => summaryRoute(query, true)} onLink={onLink} />;
  }
  if (sharedLinks) {
    const query = sharedLinksQuery(detailParams);
    const initialShare = sharedLinksShareEntry(detailParams);
    const go = (params: URLSearchParams, replace = false) => navigate(`/projects/${id}?${params}`, replace);
    return <ProjectSharedLinks key={`${id}:${initialShare?.kind}:${initialShare?.contentId}:${initialShare?.linkId}`} project={project} query={query}
      initialShare={initialShare} returnUnavailable={detailParams.get('linksUnavailable') === '1'}
      onShareReturnClose={unavailable => { const next = sharedLinksParams(query); if (unavailable) next.set('linksUnavailable', '1'); go(next, true); }}
      onQuery={next => go(sharedLinksParams(next), true)} onBack={() => detailRoute(null)}
      onContents={kind => detailRoute(kind === "demo" ? "demos" : "documents")}
      onAccessLost={lifecycleAccessLost}
      onAnalytics={(contentId, kind, linkId) => go(linkId
        ? initialShare ? shareLinkAnalyticsParams({contentId,linkId,kind}) : sharedLinksAnalyticsParams(contentId, linkId, kind, query)
        : sharedLinksContentAnalyticsParams(contentId, kind, query))} />;
  }
  if (content)
    return (
      <ContentLibrary
        key={`${id}:${detailParams.get("view")}`}
        project={project}
        actorUserId={actorUserId}
        kind={detailParams.get("view") === "documents" ? "document" : "demo"}
        onProject={setProject}
        onBack={() => detailRoute(null)}
        onAccessLost={lifecycleAccessLost}
      />
    );
  if (media)
    return (
      <MediaLibrary
        key={id}
        project={project}
        onProject={setProject}
        onBack={() => detailRoute(null)}
        onAccessLost={lifecycleAccessLost}
      />
    );
  if (members)
    return (
      <ProjectMembers
        key={id}
        project={project}
        onProject={setProject}
        onBack={() => detailRoute(null)}
        onAccessLost={lifecycleAccessLost}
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
        onLifecycle={acceptLifecycle}
        onLifecycleAccessLost={lifecycleAccessLost}
        onAccessLost={lifecycleAccessLost}
      />
    );
  return <ProjectOverview project={project} actorUserId={actorUserId} onBack={onBack}
    onAccessLost={lifecycleAccessLost} onView={view => detailRoute(view)}
    onOpenContent={(selected, edit = false) => {
      const next = new URLSearchParams(detailParams);
      next.set("view", selected.kind === "document" ? "documents" : "demos");
      next.set("contentId", selected.id);
      next.delete(selected.kind === "document" ? "documentsStatus" : "demosStatus");
      // A new selection must not inherit a previous Draft's inspection mode.
      next.delete("contentEdit");
      next.delete("demoPreview");
      for (const name of [...next.keys()])
        if (name.startsWith("history")) next.delete(name);
      if (edit) next.set("contentEdit", "1");
      navigate(`/projects/${id}?${next}`);
    }} />;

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
