import type { DemoDraft } from "@ossie/shared";
import { useLayoutEffect, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DemoPlayback } from "./DemoPlayback";
import type { DemoPreviewSnapshotState } from "./demo-preview-snapshot";
import "./demo-private-preview.css";

export function DemoPrivatePreview({ state, verified, outdated, onClose, onReload, onFailure }: {
  state: DemoPreviewSnapshotState; verified: boolean; outdated: boolean;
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
      <div><strong>Saved Draft preview</strong><p>Private to Project editors · No public analytics</p></div>
      <Button variant="neutral" aria-label="Back to editor" onClick={onClose}><span className="demo-preview-return-full">Back to editor</span><span className="demo-preview-return-compact" aria-hidden="true">Editor</span></Button>
    </header>
    <p className="content-note demo-preview-boundary-note">This tests a saved Working Draft. Changes here do not publish or change existing shared content.</p>
    {state.status !== "ready" ? <div className="collection-state" aria-busy={state.status === "loading"}>
      {state.status === "loading" || state.status === "idle" ? <><h1>Preparing Draft preview</h1><p role="status">{state.status === "loading" ? "Loading the saved Draft…" : "Waiting for the editor to confirm its connection and saved changes…"}</p></>
        : <><EmptyStateIllustration kind="offline" /><h1>Preview is unavailable</h1><p role="alert">{"message" in state ? state.message : "The saved Draft could not be confirmed."}</p>
          {state.status !== "stale" && <Button disabled={!verified} onClick={onReload}>Retry Preview</Button>}
          {state.status === "stale" && <p>Return to the editor and reopen the current Draft.</p>}</>}
    </div> : <>
      {!verified && <p className="form-error" role="status">Connection or saved state is unconfirmed. Playback is paused; return to the editor to reconnect and check.</p>}
      {outdated && <div className="content-note" role="status"><p>The saved Draft has changed. This Preview keeps its loaded snapshot.</p><Button variant="neutral" disabled={!verified} onClick={onReload}>Reload saved Preview</Button></div>}
      <DemoPlayback initialFocusPreventScroll draft={state.receipt.draft as DemoDraft} projectId={state.receipt.content.projectId} snapshotKey={`${state.receipt.content.generation}:${state.receipt.content.revision}`} verified={verified} onClose={onClose} onFailure={onFailure} />
    </>}
  </section>;
}
