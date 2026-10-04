import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import type { Project } from "./projects-api";
import { navigate, useBrowserLocation } from "./navigation";
import { ProjectSettings } from "./ProjectSettings";
import { ProjectMembers } from "./ProjectMembers";
import { MediaLibrary } from "./MediaLibrary";
import { ContentLibrary } from "./ContentLibrary";
import { ProjectLifecycle } from "./ProjectLifecycle";
import type { ProjectLifecycleState } from "./project-lifecycle-types";
import { DocumentLinkAnalytics } from "./DocumentLinkAnalytics";
import { DemoLinkAnalytics } from "./DemoLinkAnalytics";
import { ProjectDocumentAnalytics } from "./ProjectDocumentAnalytics";
import { validateProjectDocumentAnalyticsQuery, type ProjectDocumentAnalyticsQuery } from "@ossie/shared";

export function ProjectScreen({
  onContext,
  id,
  onBack,
  onAccessLost,
  actorUserId,
}: {
  id: string;
  actorUserId: string;
  onContext: (organizationId: string) => Promise<void>;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation();
  const detailParams = new URLSearchParams(route.split("?")[1]);
  function detailRoute(
    view: "settings" | "members" | "media" | "documents" | "demos" | "analytics" | null,
    transfer = false,
    replace = false,
  ) {
    const next = new URLSearchParams(detailParams);
    if (view) next.set("view", view);
    else next.delete("view");
    if (view !== "documents" && view !== "demos" && view !== "analytics") next.delete("contentId");
    if (view !== "analytics") next.delete("linkId");
    if (view !== "analytics") {
      for (const key of ["from", "to", "status", "page", "analyticsKind", "analyticsSource", "summarySource", "projectFrom", "projectTo", "projectStatus", "projectPage"]) next.delete(key);
    }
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
  const overviewProject = useRef(project);
  overviewProject.current = project;
  useEffect(() => {
    if (settings || members || media || content || analytics || lifecycle) return;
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
  }, [id, settings, members, media, content, analytics, !!lifecycle]);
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
    const selectedQuery = validateProjectDocumentAnalyticsQuery({
      from: detailParams.get("from"), to: detailParams.get("to"),
      status: detailParams.get("status"), page: Number(detailParams.get("page")),
    }) ?? undefined;
    function overviewRoute(query?: ProjectDocumentAnalyticsQuery, replace = false) {
      const next = new URLSearchParams(detailParams);
      next.set("view", "analytics");
      for (const key of ["contentId", "linkId", "analyticsKind", "analyticsSource", "contentEdit", "memberAction", "summarySource", "projectFrom", "projectTo", "projectStatus", "projectPage"]) next.delete(key);
      if (query) for (const [key, value] of Object.entries(query)) next.set(key, String(value));
      navigate(`/projects/${id}?${next}`, replace);
    }
    const contentId = detailParams.get("contentId") ?? undefined;
    const returnQuery = validateProjectDocumentAnalyticsQuery({
      from: detailParams.get("projectFrom"), to: detailParams.get("projectTo"),
      status: detailParams.get("projectStatus"), page: Number(detailParams.get("projectPage")),
    }) ?? undefined;
    function summaryRoute(query?: ProjectDocumentAnalyticsQuery, replace = false) {
      const next = new URLSearchParams(detailParams);
      next.delete("linkId"); next.delete("analyticsKind"); next.delete("analyticsSource");
      if (query) for (const [key, value] of Object.entries(query)) next.set(key, String(value));
      navigate(`/projects/${id}?${next}`, replace);
    }
    const accessLost = () => { detailRoute(null, false, true); lifecycleAccessLost(); };
    const source = detailParams.get("analyticsSource");
    if (detailParams.has("linkId")) {
      // This route hint chooses a strict reader; it grants no authority and
      // cannot turn a wrong-kind response into an accepted analytics receipt.
      const isDemo = detailParams.get("analyticsKind") === "demo";
      const LinkAnalytics = isDemo ? DemoLinkAnalytics : DocumentLinkAnalytics;
      return <LinkAnalytics key={`${isDemo}:${id}:${contentId}:${detailParams.get("linkId")}:${selectedQuery?.from}:${selectedQuery?.to}`}
        projectId={id} contentId={contentId ?? ""} linkId={detailParams.get("linkId") ?? ""}
        initialRange={selectedQuery && { from: selectedQuery.from, to: selectedQuery.to }}
        backLabel={source === "project" ? "← Back to Project analytics" : source === "document" ? "← Back to Document analytics" : undefined}
        onBack={() => !isDemo && source === "project" ? overviewRoute(selectedQuery) : !isDemo && source === "document" ? summaryRoute(selectedQuery) : detailRoute(isDemo ? "demos" : "documents")}
        onAccessLost={accessLost} />;
    }
    return <ProjectDocumentAnalytics key={`${id}:${contentId ?? "project"}`} projectId={id} contentId={contentId} initialQuery={selectedQuery}
      backLabel={contentId ? detailParams.get("summarySource") === "project" ? "Back to Project analytics" : "Back to Document" : undefined}
      onBack={() => contentId ? detailParams.get("summarySource") === "project" ? overviewRoute(returnQuery) : detailRoute("documents") : detailRoute(null)}
      onDocuments={() => detailRoute("documents")}
      onAccessLost={accessLost} onQueryChange={query => contentId ? summaryRoute(query, true) : overviewRoute(query, true)}
      onDocument={(selectedId, query) => {
        const next = new URLSearchParams({ view: "analytics", contentId: selectedId, summarySource: "project" });
        for (const [key, value] of Object.entries(query)) {
          next.set(key, String(value));
          next.set(`project${key[0]!.toUpperCase()}${key.slice(1)}`, String(value));
        }
        navigate(`/projects/${id}?${next}`);
      }}
      onLink={(selectedId, linkId, query) => {
        const next = new URLSearchParams(detailParams);
        next.set("view", "analytics"); next.set("contentId", selectedId); next.set("linkId", linkId);
        next.delete("analyticsKind");
        next.set("analyticsSource", contentId ? "document" : "project");
        for (const [key, value] of Object.entries(query)) next.set(key, String(value));
        navigate(`/projects/${id}?${next}`);
      }} />;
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
      <div className="workspace-card">
        <h2>Project media</h2>
        <p>
          Upload images, edit their metadata and download protected originals.
        </p>
        <Button onClick={() => detailRoute("media")}>Media Library</Button>
      </div>
      <div className="workspace-card">
        <h2>Documents and Demos</h2>
        <p>
          Create Documents and Demos, edit their Drafts, and publish saved Documents.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => detailRoute("documents")}>Documents</Button>
          <Button variant="neutral" onClick={() => detailRoute("demos")}>
            Demos
          </Button>
        </div>
      </div>
      <div className="workspace-card">
        <h2>Document analytics</h2>
        <p>Compare public Document Link views and completions, including historical Links.</p>
        <Button variant="neutral" onClick={() => detailRoute("analytics")}>View Project analytics</Button>
      </div>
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
