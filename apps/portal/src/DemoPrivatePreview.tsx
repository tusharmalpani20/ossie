import type { DemoDraft } from "@ossie/shared";
import { useLayoutEffect, useRef } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, RefreshAnalyticsIcon } from "@ossie/ui/components/ossie-action-icons";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DemoPlayback } from "./DemoPlayback";
import type { DemoPreviewSnapshotState } from "./demo-preview-snapshot";
import "./demo-private-preview.css";

export function DemoPrivatePreview({ initialNodeId, state, verified, outdated, onClose, onReload, onFailure }: {
  initialNodeId?: string; state: DemoPreviewSnapshotState; verified: boolean; outdated: boolean;
  onClose: () => void; onReload: () => void; onFailure: (reason: unknown) => Promise<boolean>;
}) {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // The editor's sheet restores selection focus farther down the page.
    // Enter each loading/result view at its header. Loading can shorten the
    // page before the saved snapshot expands it again and restores scrolling.
    root.current?.scrollIntoView({ block: "start" });
  }, [state.status]);
  return <section ref={root} className="demo-private-preview" aria-label="Private Demo Draft preview">
    <header className="demo-preview-header">
      <div><strong>Private preview</strong></div>
      <IconButton label="Back to editor" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
    </header>
    <p className="sr-only">Preview of the saved Working Draft, visible only to Project editors. No public analytics are collected.</p>
    {state.status !== "ready" ? <div className="collection-state" aria-busy={state.status === "loading"}>
      {state.status === "loading" || state.status === "idle" ? <><h1>Preparing Draft preview</h1><p role="status">{state.status === "loading" ? "Loading the saved Draft…" : "Waiting for the editor to confirm its connection and saved changes…"}</p></>
        : <><EmptyStateIllustration kind="offline" /><h1>Preview is unavailable</h1><p role="alert">{"message" in state ? state.message : "The saved Draft could not be confirmed."}</p>
          {state.status !== "stale" && <IconButton label="Retry Preview" disabled={!verified} onClick={onReload}><RefreshAnalyticsIcon /></IconButton>}
          {state.status === "stale" && <p>Return to the editor and reopen the current Draft.</p>}</>}
    </div> : <>
      {!verified && <p className="form-error" role="status">Connection or saved state is unconfirmed. Playback is paused; return to the editor to reconnect and check.</p>}
      {outdated && <div className="demo-preview-update" role="status"><p>A newer saved version is available.</p><IconButton label="Reload saved Preview" variant="neutral" disabled={!verified} onClick={onReload}><RefreshAnalyticsIcon /></IconButton></div>}
      <DemoPlayback initialNodeId={initialNodeId} focusedPreview initialFocusPreventScroll draft={state.receipt.draft as DemoDraft} projectId={state.receipt.content.projectId} snapshotKey={`${state.receipt.content.generation}:${state.receipt.content.revision}`} verified={verified} onClose={onClose} onFailure={onFailure} />
    </>}
  </section>;
}
