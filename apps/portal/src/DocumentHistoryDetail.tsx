import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { api } from "./api";
import { contentError } from "./content-types";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DocumentHistoryPreview } from "./DocumentHistoryPreview";
import {
  documentHistoryChanges,
  type HistoryChange,
} from "./document-history-diff";
import {
  historyTime,
  type DocumentHistoryDetail as Detail,
} from "./document-history-types";

function value(change: HistoryChange, side: "before" | "after") {
  const item = change[side];
  return item === null ? (
    <p>Not present</p>
  ) : typeof item === "string" ? (
    <p className="document-history-text">{item || "Empty"}</p>
  ) : item.content.every(
      (block) => block.type === "paragraph" && block.content.length === 0,
    ) ? (
    <p>Empty body</p>
  ) : (
    <DocumentBodyRenderer body={item} />
  );
}
export function DocumentHistoryDetail({
  contentId,
  projectId,
  eventId,
  preview,
  onPreview,
  onBack,
  onFailure,
  onImageFailure,
  onLibrary,
  onRestore,
  suspendFocus = false,
}: {
  contentId: string;
  projectId: string;
  eventId: string;
  preview: boolean;
  onPreview: () => void;
  onBack: () => void;
  onFailure: (failure: unknown) => Promise<boolean>;
  onImageFailure: () => void;
  onLibrary: () => void;
  onRestore?: (trigger: HTMLButtonElement) => void;
  suspendFocus?: boolean;
}) {
  const [result, setResult] = useState<Detail | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const alive = useRef(false),
    reads = useRef(0),
    heading = useRef<HTMLHeadingElement>(null);
  const callbacks = useRef({ onFailure });
  callbacks.current = { onFailure };
  const focusSuspended = useRef(suspendFocus);
  focusSuspended.current = suspendFocus;
  useEffect(() => {
    alive.current = true;
    const sequence = ++reads.current;
    setLoading(true);
    setResult(null);
    setError("");
    void api<Detail>(
      `/api/contents/${encodeURIComponent(contentId)}/history/${encodeURIComponent(eventId)}`,
    )
      .then((value) => {
        if (!alive.current || sequence !== reads.current) return;
        if (
          value.content.id !== contentId ||
          value.content.projectId !== projectId ||
          value.content.kind !== "document" ||
          value.after.kind !== "document" ||
          value.event.id !== eventId
        )
          throw new Error("This saved change is unavailable.");
        setResult(value);
      })
      .catch(async (reason) => {
        if (!alive.current || sequence !== reads.current) return;
        if (await callbacks.current.onFailure(reason)) return;
        if (alive.current && sequence === reads.current)
          setError(contentError(reason));
      })
      .finally(() => {
        if (alive.current && sequence === reads.current) setLoading(false);
      });
    return () => {
      alive.current = false;
      reads.current++;
    };
  }, [contentId, eventId, projectId, retry]);
  useEffect(() => {
    if (!loading && !focusSuspended.current) heading.current?.focus();
  }, [loading, preview, eventId]);
  if (!result)
    return (
      <article
        className="workspace-card document-history-detail"
        aria-busy={loading}
      >
        <Button variant="neutral" onClick={onBack}>
          Back to saved changes
        </Button>
        <h2 ref={heading} tabIndex={-1}>
          {loading ? "Loading saved change…" : "Saved change unavailable"}
        </h2>
        {loading ? (
          <div className="content-skeleton" aria-hidden="true">
            <div />
            <div />
            <div />
          </div>
        ) : (
          <>
            <p className="form-error" role="alert">
              {error}
            </p>
            <Button onClick={() => setRetry((value) => value + 1)}>
              Retry saved change
            </Button>
          </>
        )}
      </article>
    );
  const { event, before, after } = result,
    changes = documentHistoryChanges(before, after).map((change, index) => ({
      ...change,
      key: String(index),
    }));
  return (
    <article
      className={`document-history-detail ${preview ? "document-history-detail-preview" : "workspace-card"}`}
    >
      <IconButton variant="neutral" label={preview ? "Back to saved change" : "Back to saved changes"} onClick={onBack}><BackActionIcon /></IconButton>
      <h2 ref={heading} tabIndex={-1}>
        {preview ? `Historical Draft · ${event.documentTitle}` : event.label}
      </h2>
      <p>
        {event.actor.name} ·{" "}
        <time dateTime={event.createdAt}>{historyTime(event.createdAt)}</time>
      </p>
      <p className="content-meta">
        Saved revision {event.revision} · Read-only record
      </p>
      {onRestore && (
        <Button
          variant="neutral"
          onClick={(event) => onRestore(event.currentTarget)}
        >
          Restore version
        </Button>
      )}
      {preview ? (
        <DocumentHistoryPreview
          draft={after}
          projectId={projectId}
          onImageFailure={onImageFailure}
          onLibrary={onLibrary}
        />
      ) : (
        <>
          <p>{event.summary}</p>
          {before === null && (
            <p className="content-note">
              This creation has no previous saved Draft.
            </p>
          )}
          {changes.length ? (
            <VirtualList hideKeyboardHelp
              items={changes}
              getKey={(change) => change.key}
              resetKey={eventId}
              label="Saved before and after changes"
              total={changes.length}
              renderItem={(change) => (
                <section className="document-history-change">
                  <h3>{change.label}</h3>
                  <div className="document-history-values">
                    <div>
                      <strong>Before</strong>
                      {value(change, "before")}
                    </div>
                    <div>
                      <strong>After</strong>
                      {value(change, "after")}
                    </div>
                  </div>
                </section>
              )}
            />
          ) : (
            <p className="content-note">
              No visible field or order differences in the retained snapshots.
              The saved event summary is shown above.
            </p>
          )}
          <p className="content-note">
            Draft at this point: {after.sections.length} Sections ·{" "}
            {after.sections.reduce(
              (count, section) => count + section.blocks.length,
              0,
            )}{" "}
            blocks.
          </p>
          <Button onClick={onPreview}>Preview version</Button>
        </>
      )}
    </article>
  );
}
