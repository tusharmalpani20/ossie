import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoHistoryPreview as Snapshot } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api } from "./api";
import { DemoPlayback } from "./DemoPlayback";
import { createDemoHistoryPreviewController, type DemoHistoryPreviewState } from "./demo-history-preview-snapshot";
import { historyTime } from "./document-history-types";
import "./demo-history-preview.css";

/** Mounted only for one exact selected event; closing disposes its private journey. */
export function DemoHistoryPreview({ contentId, projectId, eventId, onClose, onFailure, onMediaFailure, onLibrary }: {
  contentId: string; projectId: string; eventId: string;
  onClose: () => void; onFailure: (failure: unknown) => Promise<boolean>;
  onMediaFailure: (failure: unknown) => Promise<boolean>; onLibrary: () => void;
}) {
  const [state, setState] = useState<DemoHistoryPreviewState>({ status: "idle" });
  const callbacks = useRef({ onFailure });
  callbacks.current = { onFailure };
  const heading = useRef<HTMLHeadingElement>(null);
  const controller = useMemo(() => createDemoHistoryPreviewController({
    identity: { contentId, projectId, eventId },
    load: () => api<Snapshot>(`/api/contents/${encodeURIComponent(contentId)}/history/${encodeURIComponent(eventId)}/preview`),
    onFailure: failure => callbacks.current.onFailure(failure), onState: setState,
  }), [contentId, projectId, eventId]);
  useEffect(() => { void controller.load(); return () => controller.cancel(); }, [controller]);
  useEffect(() => { if (state.status === "error" || state.status === "ready") heading.current?.focus(); }, [state.status]);
  return <article className="demo-private-preview demo-history-playback" aria-label="Historical Demo playback">
    <header className="demo-preview-header">
      <div><strong>Historical Draft · Read-only</strong><p>Private to Project members · No public analytics</p></div>
      <Button variant="neutral" onClick={onClose}>Back to saved change</Button>
    </header>
    {state.status !== "ready" ? <div className="collection-state" aria-busy={state.status === "loading"}>
      <h1 ref={heading} tabIndex={-1}>{state.status === "error" ? "Historical Demo unavailable" : "Loading historical Demo…"}</h1>
      {state.status === "error" ? <><EmptyStateIllustration kind="offline" /><p className="ossie-alert" role="alert">{state.message}</p><Button onClick={() => void controller.load()}>Retry historical Preview</Button></>
        : <p role="status">Confirming the selected saved state and your current access…</p>}
    </div> : <>
      <div><h1 ref={heading} tabIndex={-1}>{state.snapshot.draft.title}</h1><p>{state.snapshot.draft.summary}</p></div>
      <p>{state.snapshot.event.actor.name} · <time dateTime={state.snapshot.event.createdAt}>{historyTime(state.snapshot.event.createdAt)}</time></p>
      <div className="demo-history-recorded-states">
        <div className="content-note"><strong>Recorded state</strong><span>Generation {state.snapshot.event.generation} · Saved revision {state.snapshot.event.revision}</span></div>
        <div className="content-note"><strong>Current Draft at load</strong><span>Generation {state.snapshot.content.generation} · Revision {state.snapshot.content.revision}</span></div>
      </div>
      <p className="content-note">This selected saved state is read-only. The current Draft and existing Publications remain separate.</p>
      <DemoPlayback draft={state.snapshot.draft} projectId={projectId} snapshotKey={`history:${eventId}`}
        historical verified onClose={onClose} onFailure={onMediaFailure} onLibrary={onLibrary} />
    </>}
  </article>;
}
