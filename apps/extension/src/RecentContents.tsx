import { useEffect, useState } from "react";
import { ArrowUpRight, FileText, MonitorPlay, RefreshCw } from "lucide-react";
import { validateRecentContents, type RecentContents as RecentReceipt } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { request } from "./runtime-client";
import { connectionStatus, type ConnectionState } from "./extension-types";

type Read = { context: string; status: "loading" | "ready" | "error"; data?: RecentReceipt; denied?: boolean };
export function RecentContents({ connection, onRefreshConnection }: {
  connection: ConnectionState;
  onRefreshConnection: () => void;
}) {
  const context = JSON.stringify([connection.instance?.id, connection.instance?.origin,
    connection.user?.id, connection.organization?.id, connection.project?.id,
    connection.sessionExpiresAt, connection.pendingSignIn, connection.exchangeUnknown,
    connection.signoutUnknown]);
  const [read, setRead] = useState<Read>({ context, status: "loading" });
  const [retry, setRetry] = useState(0);
  const projectId = connection.project?.id;
  const origin = connection.instance?.origin;
  useEffect(() => {
    const focus = () => setRetry(value => value + 1);
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  useEffect(() => {
    let current = true;
    setRead({ context, status: "loading" });
    // A lost broker reply must leave a usable Retry without accepting a late read.
    const timeout = window.setTimeout(() => {
      if (!current) return;
      current = false;
      setRead({ context, status: "error" });
    }, 20_000);
    void request<unknown>("extensionRecentContents").then(raw => {
      if (!current) return;
      const data = projectId ? validateRecentContents(raw, projectId) : null;
      if (!data) throw new Error("Recent items could not be confirmed.");
      setRead({ context, status: "ready", data });
    }).catch(error => {
      if (!current) return;
      const denied = [401, 403, 404].includes(connectionStatus(error) ?? 0);
      setRead({ context, status: "error", denied });
      if (denied) onRefreshConnection();
    }).finally(() => window.clearTimeout(timeout));
    return () => { current = false; window.clearTimeout(timeout); };
  }, [context, projectId, retry]);
  // Hide another scope's rows during the render before the new read effect starts.
  const view: Read = read.context === context ? read : { context, status: "loading" };
  const projectPath = origin && projectId ? `${origin}/projects/${encodeURIComponent(projectId)}` : undefined;
  return <section className="extension-recents" aria-label="Recent in this Project" aria-busy={view.status === "loading"}>
    <div className="extension-recents-heading">
      <h2>Recent work</h2>
      <IconButton label="Refresh recent items" variant="neutral" disabled={view.status === "loading"} onClick={() => setRetry(value => value + 1)}><RefreshCw aria-hidden="true" /></IconButton>
    </div>
    {view.status === "loading" ? <>
      <p role="status">Loading recent items…</p>
      <div className="extension-recent-skeleton" aria-hidden="true" />
      <div className="extension-recent-skeleton" aria-hidden="true" />
    </> : view.status === "error" ? <div className="extension-status" data-state="error" role="alert">
      <strong>Recent items could not load</strong>
      <p>{view.denied ? "Project access needs checking. Your saved work has not changed." : "Your Project selection and capture controls are still available."}</p>
      <IconButton label="Retry recent items" variant="neutral" onClick={() => setRetry(value => value + 1)}><RefreshCw aria-hidden="true" /></IconButton>
    </div> : !view.data?.items.length ? <div className="extension-recent-empty">
      <EmptyStateIllustration kind="documents" />
      <div><strong>No recent items yet</strong><p>Saved Documents and Demos for this Project will appear here.</p></div>
    </div> : <ul className="extension-recent-list">
      {view.data.items.map(item => <li key={item.id}>
        <Button variant="neutral" nativeButton={false} className="extension-recent-row"
          render={<a href={`${projectPath}?${new URLSearchParams({ view: item.kind === "document" ? "documents" : "demos", contentId: item.id })}`} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />}>
          {item.kind === "document" ? <FileText aria-hidden="true" /> : <MonitorPlay aria-hidden="true" />}
          <span><strong>{item.title}</strong><small>{item.kind === "document" ? "Document" : "Demo"} · {item.hasPublication ? "Has Publication" : "Draft"} · {item.kind === "document" ? `${item.stepCount} Steps` : `${item.screenCount} Screens`}</small></span>
          <ArrowUpRight aria-hidden="true" /><span className="sr-only">Opens in portal in a new tab</span>
        </Button>
      </li>)}
    </ul>}
    {!view.denied && projectPath && <div className="extension-icon-actions"><IconButton label="View all in Project" variant="neutral" nativeButton={false}
      render={<a href={projectPath} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />}><ArrowUpRight aria-hidden="true" /></IconButton></div>}
  </section>;
}
