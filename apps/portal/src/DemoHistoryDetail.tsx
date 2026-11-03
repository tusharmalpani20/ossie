import { useEffect, useRef, useState } from "react";
import type { DemoHistoryDetail as Detail } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { Eye, RotateCcw } from "lucide-react";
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
      <IconButton density="compact" variant="neutral" label="Back to saved changes" onClick={onBack}><BackActionIcon /></IconButton>
      <h2 ref={heading} tabIndex={-1}>{loading ? "Loading saved change…" : "Saved change unavailable"}</h2>
      {loading ? <div className="content-skeleton" aria-hidden="true"><div /><div /><div /></div> : <>
        <p className="form-error" role="alert">{error}</p>
        <Button onClick={() => setRetry(value => value + 1)}>Retry saved change</Button>
      </>}
    </article>
  );
  const { event, before, after } = result;
  const changes = demoHistoryChanges(before, after).map((change, index) => ({ ...change, key: String(index) }));
  return (
    <article className="workspace-card document-history-detail">
      <header className="history-version-header">
        <IconButton density="compact" variant="neutral" label="Back to saved changes" onClick={onBack}><BackActionIcon /></IconButton>
        <div>
          <h2 ref={heading} tabIndex={-1}>{event.label}</h2>
          <p>{event.actor.name} · <time dateTime={event.createdAt}>{historyTime(event.createdAt)}</time></p>
          <p className="content-meta">Version {event.revision} · Read-only</p>
        </div>
        <div className="history-version-actions">
          <IconButton density="compact" ref={previewTrigger} label="Preview version" onClick={onPreview}><Eye aria-hidden="true" /></IconButton>
          {onRestore && <IconButton density="compact" variant="neutral" label="Restore version" onClick={event => onRestore(event.currentTarget)}><RotateCcw aria-hidden="true" /></IconButton>}
        </div>
      </header>
      <p>{event.summary}</p>
      {changes.length ? before === null ? <section className="history-created-fields" aria-label="What was created">
        <h3>What was created</h3>
        {changes.map(change => <section className="document-history-change" key={change.key}>
          <h4>{change.label}</h4>{value(change, "after")}
        </section>)}
      </section> : <details className="history-version-changes" key={eventId}>
        <summary>View changes</summary>
        <div role="list" aria-label="Saved before and after Demo changes">
          {changes.map(change => <section role="listitem" className="document-history-change" key={change.key}>
            <h3>{change.label}</h3>
            <div className="document-history-values">
              <div><strong>Before</strong>{value(change, "before")}</div>
              <div><strong>After</strong>{value(change, "after")}</div>
            </div>
          </section>)}
        </div>
      </details> : <p>No visible changes in this version.</p>}
    </article>
  );
}
