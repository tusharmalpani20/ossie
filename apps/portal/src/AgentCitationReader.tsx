import { useCallback, useEffect, useRef, useState } from "react";
import type { SourceRef } from "@ossie/mcp/contracts";
import type { AppearanceChoice, DemoPublication, DocumentPublication, Draft } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import { Brand } from "./Entry";
import { navigate } from "./navigation";
import { PrivateDemoReader } from "./PrivateDemoReader";
import { PrivateDocumentReader } from "./PrivateDocumentReader";

type Copy = {
  actor: string; projectId: string; source: SourceRef; nodeId: string | null; draft: Draft;
  publication?: DocumentPublication | DemoPublication;
  internalAppearance: AppearanceChoice | null;
  event?: { revision: number };
};
type State =
  | { status: "loading" | "unavailable" | "failed" }
  | { status: "stale"; currentPath: string | null }
  | { status: "ready"; copy: Copy };

function currentDraftPath(candidate: unknown, project: string | null) {
  if (typeof candidate !== "string" || !candidate.startsWith("/agent-citations?")) return null;
  try {
    const url = new URL(candidate, location.origin);
    return url.origin === location.origin && url.pathname === "/agent-citations" && url.searchParams.get("project") === project
      ? url.pathname + url.search : null;
  } catch { return null; }
}

const close = () => navigate("/?tab=projects", true);

export function AgentCitationReader({ route, userId, onAccessLost }: { route: string; userId: string; onAccessLost(): void }) {
  const [view, setView] = useState<State>({ status: "loading" });
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<AbortController | null>(null);
  const refreshAccount = useRef(onAccessLost);
  refreshAccount.current = onAccessLost;
  const query = route.split("?")[1] ?? "";
  const load = useCallback(async (restart = false) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    if (restart) setView({ status: "loading" });
    try {
      const copy = await api<Copy>(`/api/account/agent-citation?actor=${encodeURIComponent(userId)}&${query}`, undefined,
        AbortSignal.any([request.signal, AbortSignal.timeout(8000)]));
      if (request.signal.aborted) return false;
      if (copy.actor !== userId) throw new ApiError("This private citation is unavailable.", 401);
      // The exact source cannot change while its identity validates. Preserve
      // navigation and focus after a successful background authority check.
      setView(previous => {
        if (previous.status !== "ready") return { status: "ready", copy };
        const appearance = previous.copy.internalAppearance;
        return appearance?.preset === copy.internalAppearance?.preset && appearance?.fontPair === copy.internalAppearance?.fontPair
          ? previous : { status: "ready", copy: { ...previous.copy, internalAppearance: copy.internalAppearance } };
      });
      return true;
    } catch (error) {
      if (request.signal.aborted) return false;
      if (error instanceof ApiError && error.status === 409 && error.data.code === "stale_draft") {
        setView({ status: "stale", currentPath: currentDraftPath(error.data.currentPath, new URLSearchParams(query).get("project")) });
      } else if (error instanceof ApiError && [401, 403, 404, 409, 422].includes(error.status)) {
        setView({ status: "unavailable" });
        if (error.status === 401 || error.status === 404) refreshAccount.current();
      } else setView({ status: "failed" });
      return false;
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [query, userId]);
  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      pending.current?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(timer);
    };
  }, [load]);
  useEffect(() => { if (view.status !== "ready") heading.current?.focus(); }, [view.status]);

  if (view.status === "ready") {
    const { copy } = view;
    const { source, projectId, draft, publication, nodeId, event } = copy;
    const sourceRevision = source.kind === "draft" ? source.revision : source.kind === "history" ? event?.revision : undefined;
    const common = {
      contentId: source.content_id, projectId, initialNodeId: nodeId ?? undefined, sourceRevision,
      internalAppearance: source.kind === "publication" ? null : copy.internalAppearance,
      returnLabel: "Back to Projects", onClose: close, finalFocus: () => null,
      onAccessLost: () => { pending.current?.abort(); setView({ status: "unavailable" }); refreshAccount.current(); },
    };
    if (draft.kind === "document") return <PrivateDocumentReader {...common} draft={draft} error=""
      publication={publication && "sectionCount" in publication ? publication : undefined}
      context={source.kind === "draft" ? "draft-preview" : source.kind}
      publicationAppearance={source.kind === "publication"} onMediaFailure={() => load()}
      mediaUrl={(assetId, variant) => `/api/projects/${projectId}/media/${encodeURIComponent(assetId)}/${variant}`} />;
    return <PrivateDemoReader {...common} draft={draft} context={source.kind === "draft" ? "draft-preview" : source.kind}
      publication={publication && "chapterCount" in publication ? publication : undefined} onFailure={() => load()} />;
  }

  return <div className="workspace-shell">
    <header className="workspace-header"><Brand /></header>
    <main className="workspace-content">
      <section className="collection-state" aria-busy={view.status === "loading"}>
        <EmptyStateIllustration kind={view.status === "unavailable" ? "permission" : view.status === "failed" ? "offline" : "documents"} />
        <h1 ref={heading} tabIndex={-1}>{view.status === "loading" ? "Opening private citation"
          : view.status === "stale" ? "This cited saved Draft changed"
          : view.status === "failed" ? "Ossie couldn't check this citation" : "This private citation is unavailable"}</h1>
        {view.status === "loading" ? <p role="status">Checking the saved source and your current access…</p>
          : view.status === "stale" ? <><p>The cited saved revision is no longer available.</p>
            {view.currentPath && <Button onClick={() => navigate(view.currentPath!)}>Open current saved Draft</Button>}</>
          : view.status === "failed" ? <Button onClick={() => void load(true)}>Retry citation</Button>
          : <p>Ask someone with access to check this citation.</p>}
        <Button variant="neutral" onClick={close}>Back to Projects</Button>
      </section>
    </main>
  </div>;
}
