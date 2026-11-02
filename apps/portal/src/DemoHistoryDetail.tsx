import { useEffect, useRef, useState } from "react";
import type { DemoHistoryDetail as Detail } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { api } from "./api";
import { contentError } from "./content-types";
import { demoHistoryChanges, type HistoryChange } from "./demo-history-diff";
import { historyTime } from "./document-history-types";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
function value(change: HistoryChange, side: "before" | "after") {
  if (change.richBody) {
    const body = change.richBody[side];
    return body === null ? <p>Not present</p> : body.content.every(block => block.type === "paragraph" && block.content.length === 0)
      ? <p>Empty body</p> : <DocumentBodyRenderer body={body} />;
  }
  const text = change[side];
  return text === null ? <p>Not present</p> : <p className="document-history-text">{text || "Empty"}</p>;
}
export function DemoHistoryDetail({ contentId, projectId, eventId, onBack, onFailure, onRestore, onPreview, focusPreviewOnLoad = false, suspendFocus = false }: {
  contentId: string;
  projectId: string;
  eventId: string;
  onBack: () => void;
  onFailure: (failure: unknown) => Promise<boolean>;
  onPreview: () => void;
  focusPreviewOnLoad?: boolean;
  onRestore?: (trigger: HTMLButtonElement) => void;
  suspendFocus?: boolean;
}) {
  const [result, setResult] = useState<Detail | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const alive = useRef(false), reads = useRef(0), heading = useRef<HTMLHeadingElement>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null), returnToPreview = useRef(focusPreviewOnLoad);
  const focusSuspended = useRef(suspendFocus);
  focusSuspended.current = suspendFocus;
  const callbacks = useRef({ onFailure });
  callbacks.current = { onFailure };
  useEffect(() => {
    alive.current = true;
    const sequence = ++reads.current;
    setLoading(true); setResult(null); setError("");
    void api<Detail>(`/api/contents/${encodeURIComponent(contentId)}/history/${encodeURIComponent(eventId)}`)
      .then(value => {
        if (!alive.current || sequence !== reads.current) return;
        if (value.content.id !== contentId || value.content.projectId !== projectId ||
            value.content.kind !== "demo" || value.event.id !== eventId ||
            value.after.kind !== "demo" || value.after.schemaVersion !== 1 ||
            (value.before !== null && (value.before.kind !== "demo" || value.before.schemaVersion !== 1)))
          throw Error("This saved Demo change is unavailable.");
        setResult(value);
      })
      .catch(async failure => {
        if (!alive.current || sequence !== reads.current) return;
        if (await callbacks.current.onFailure(failure)) return;
        if (alive.current && sequence === reads.current) setError(contentError(failure));
      })
      .finally(() => { if (alive.current && sequence === reads.current) setLoading(false); });
    return () => { alive.current = false; reads.current++; };
  }, [contentId, projectId, eventId, retry]);
  useEffect(() => {
    if (!loading && !focusSuspended.current) {
      const target = returnToPreview.current && previewTrigger.current ? previewTrigger.current : heading.current;
      target?.focus();
      target?.scrollIntoView({ block: "nearest" });
    }
  }, [loading, eventId]);
  if (!result) return (
    <article className="workspace-card document-history-detail" aria-busy={loading}>
      <IconButton variant="neutral" label="Back to saved changes" onClick={onBack}><BackActionIcon /></IconButton>
      <h2 ref={heading} tabIndex={-1}>{loading ? "Loading saved change…" : "Saved change unavailable"}</h2>
      {loading ? <div className="content-skeleton" aria-hidden="true"><div /><div /><div /></div> : <>
        <p className="form-error" role="alert">{error}</p>
        <Button onClick={() => setRetry(value => value + 1)}>Retry saved change</Button>
      </>}
    </article>
  );
  const { event, before, after } = result;
  const changes = demoHistoryChanges(before, after).map((change, index) => ({ ...change, key: String(index) }));
  const screens = after.chapters.flatMap(chapter => chapter.screens);
  return (
    <article className="workspace-card document-history-detail">
      <IconButton variant="neutral" label="Back to saved changes" onClick={onBack}><BackActionIcon /></IconButton>
      <h2 ref={heading} tabIndex={-1}>{event.label}</h2>
      <p className="document-history-text">{event.contentTitle}</p>
      <p>{event.actor.name} · <time dateTime={event.createdAt}>{historyTime(event.createdAt)}</time></p>
      <p className="content-meta">Saved revision {event.revision} · Generation {event.generation} · Read-only record</p>
      <p>{event.summary}</p>
      <Button ref={previewTrigger} onClick={onPreview}>Preview version</Button>
      {onRestore && <Button onClick={event => onRestore(event.currentTarget)}>Restore version</Button>}
      {before === null && <p className="content-note">This creation has no previous saved Draft.</p>}
      {changes.length ? <VirtualList hideKeyboardHelp
        items={changes} getKey={change => change.key} resetKey={eventId}
        label="Saved before and after Demo changes" total={changes.length}
        renderItem={change => <section className="document-history-change">
          <h3>{change.label}</h3>
          <div className="document-history-values">
            <div><strong>Before</strong>{value(change, "before")}</div>
            <div><strong>After</strong>{value(change, "after")}</div>
          </div>
        </section>}
      /> : <p className="content-note">No visible field, membership or order differences in the retained snapshots. The saved event summary is shown above.</p>}
      <p className="content-note">Draft at this point: {after.chapters.length} Chapters · {screens.length} Screens · {screens.reduce((count, screen) => count + screen.overlays.length, 0)} Guides.</p>
      <p className="content-note">Recorded screenshots are identified in text. Open the historical Preview to inspect its recorded screenshots and Guide actions.</p>
    </article>
  );
}
