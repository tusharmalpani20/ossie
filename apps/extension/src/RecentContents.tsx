import { useEffect, useState } from "react";
import { ArrowUpRight, FileText, FolderOpen, Search, MonitorPlay, RefreshCw } from "lucide-react";
import { validateRecentContents, type RecentContents as RecentReceipt } from "@ossie/shared";
import { Input } from "@ossie/ui/components/input";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ossie/ui/components/tooltip";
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
    setRead(previous => ({ context, status: "loading", data: previous.context === context ? previous.data : undefined }));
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
  const panel = location.pathname.endsWith("/sidepanel.html");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const items = view.data?.items ?? [];
  const visible = panel ? items.filter(item =>
    (kind === "all" || item.kind === kind) &&
    item.title.toLowerCase().includes(query.trim().toLowerCase())
  ) : items.slice(0, 3);
  const projectPath = origin && projectId ? `${origin}/projects/${encodeURIComponent(projectId)}` : undefined;
  return <section className="extension-recents" aria-label="Recent in this Project" aria-busy={view.status === "loading"}>
    <div className="extension-recents-heading">
      <h2>Recent work</h2>
      <div className="extension-recents-actions">
        {view.status === "error" && <IconButton label="Retry recent items" variant="ghost"
          onClick={() => setRetry(value => value + 1)}>
          <RefreshCw aria-hidden="true" />
        </IconButton>}
        {!view.denied && projectPath && <IconButton label="Open Project overview" variant="ghost" nativeButton={false}
          render={<a href={projectPath} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />}>
          <FolderOpen aria-hidden="true" />
        </IconButton>}
      </div>
    </div>
    {panel && !!items.length && <div className="extension-recent-filter">
      <div className="extension-search">
        <Search aria-hidden="true" />
        <Input type="search" aria-label="Search recent work" placeholder="Search recent work"
          value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      <div role="group" aria-label="Filter recent work">
        {(["all", "document", "demo"] as const).map(value => (
          <Button key={value} variant={value === kind ? "noShadow" : "ghost"}
            size="sm" aria-pressed={value === kind} onClick={() => setKind(value)}>
            {value === "all" ? "All" : value === "document" ? "Documents" : "Demos"}
          </Button>
        ))}
      </div>
    </div>}
    {view.status === "loading" && !view.data ? <>
      <p role="status" className="sr-only">Loading recent items…</p>
      <div className="extension-recent-skeleton" aria-hidden="true" />
      <div className="extension-recent-skeleton" aria-hidden="true" />
    </> : view.status === "error" ? <div className="extension-status" data-state="error" role="alert">
      <strong>Recent items could not load</strong>
      {view.denied && <p>Check your Project access.</p>}
    </div> : !view.data?.items.length ? <p className="extension-recent-empty">No recent Documents or Demos.</p> :
      !visible.length ? <p role="status">No matching recent items.</p> : <ul className="extension-recent-list">
      {visible.map(item => {
        const isDocument = item.kind === "document";
        const count = isDocument ? item.stepCount : item.screenCount;
        const noun = isDocument ? "Step" : "Screen";
        return <li key={item.id}>
          <Tooltip>
            <TooltipTrigger delay={250} render={
              <Button variant="ghost" nativeButton={false} role="link" className="extension-recent-row"
                render={<a href={`${projectPath}?${new URLSearchParams({ view: isDocument ? "documents" : "demos", contentId: item.id })}`} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />} />
            }>
              {isDocument ? <FileText aria-hidden="true" /> : <MonitorPlay aria-hidden="true" />}
              <span>
                <strong>{item.title}</strong>
                <small>{isDocument ? "Document" : "Demo"} · {item.hasPublication ? "Has Publication" : "Draft"} · {count} {noun}{count === 1 ? "" : "s"}</small>
              </span>
              <ArrowUpRight aria-hidden="true" /><span className="sr-only">Opens in a new tab</span>
            </TooltipTrigger>
            <TooltipContent>Open {isDocument ? "Document" : "Demo"}</TooltipContent>
          </Tooltip>
        </li>;
      })}
    </ul>}
  </section>;
}
