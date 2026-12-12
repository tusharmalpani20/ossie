import { SavedDocumentActions } from './SavedDocumentActions';
import { SavedDocumentReading, SavedDocumentContents } from "./SavedDocumentReading";
import type { StepScreenshotCaptureReturn } from "@ossie/shared";
import { DemoPlayback } from "./DemoPlayback";
import { useEffect, useRef, useState } from "react";
import type { DraftKind } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, DuplicateActionIcon, AnalyticsActionIcon, HistoryActionIcon, EditActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DraftEditor } from "./DraftEditor";
import { api, ApiError } from "./api";
import { contentError, type ContentReceipt } from "./content-types";
import { SavedDemoLoadingPlaceholder } from "./ReadingLoadingPlaceholder";

export function ContentDraft({
  id,
  projectId,
  actorUserId,
  kind,
  onBack,
  onHistory,
  onAnalytics,
  initialEditing = false,
  onEditingChange,
  screenshotCaptureReturn,
  checkAuthority,
  onAccessLost,
  onDelete,
  onDuplicate,
  lifecycleOpen = false,
}: {
  id: string;
  projectId: string;
  actorUserId: string;
  kind: DraftKind;
  onBack: () => void;
  onHistory: () => void;
  onAnalytics?: () => void;
  initialEditing?: boolean;
  onEditingChange?: (editing: boolean, accepted: () => void) => void;
  screenshotCaptureReturn?: StepScreenshotCaptureReturn;
  checkAuthority: () => Promise<boolean>;
  onAccessLost: () => void;
  onDelete?: (invoker: HTMLButtonElement) => void;
  onDuplicate?: (invoker: HTMLButtonElement) => void;
  lifecycleOpen?: boolean;
}) {
  const requestedEditing = initialEditing || !!(screenshotCaptureReturn && kind === "document");
  const [editing, setEditing] = useState(requestedEditing);
  const [result, setResult] = useState<ContentReceipt | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [missing, setMissing] = useState(false);
  const [publicationBlocked, setPublicationBlocked] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const alive = useRef(false),
    reads = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    first = useRef(true);
  const callbacks = useRef({ checkAuthority, onAccessLost });
  callbacks.current = { checkAuthority, onAccessLost };
  const loader = useRef<(background?: boolean) => Promise<void>>(
    async () => { },
  );
  const refreshing = useRef(false);
  async function load(background = false) {
    if (background && (editingRef.current || refreshing.current)) return;
    refreshing.current = true;
    const sequence = ++reads.current;
    if (!background) setLoading(true);
    setError("");
    try {
      if (!(await callbacks.current.checkAuthority())) return;
      if (!alive.current || sequence !== reads.current) return;
      const known = background && result?.draft.kind === "document" && result.content.id === id ? result : null;
      const query = known ? `?knownDraft=${known.content.generation}.${known.content.revision}` : "";
      const { content, draft } = await api<{ content: ContentReceipt["content"]; draft: ContentReceipt["draft"] | null }>(
        `/api/contents/${encodeURIComponent(id)}${query}`,
      );
      const current = draft ?? (known && content.generation === known.content.generation &&
        content.revision === known.content.revision ? known.draft : null);
      if (!current || content.id !== id) throw new Error("The saved Draft could not be confirmed.");
      const value = { content, draft: current };
      if (!alive.current || sequence !== reads.current) return;
      if (
        value.content.projectId !== projectId ||
        value.content.kind !== kind ||
        value.draft.kind !== kind
      ) {
        setResult(null);
        setMissing(true);
        return;
      }
      setResult(value);
      setMissing(false);
      if (first.current) {
        first.current = false;
        window.requestAnimationFrame(() => {
          // Orient an untouched entry, but preserve a persistent shell control
          // the user chose while this saved read was pending.
          if (alive.current && sequence === reads.current && document.activeElement === document.body)
            heading.current?.focus();
        });
      }
    } catch (failure) {
      if (!alive.current || sequence !== reads.current) return;
      if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
        setResult(null);
        callbacks.current.onAccessLost();
      } else if (
        failure instanceof ApiError &&
        [404, 410].includes(failure.status)
      ) {
        setResult(null);
        // A missing target is not proof that Project access remains valid.
        try {
          const allowed = await callbacks.current.checkAuthority();
          if (alive.current && sequence === reads.current && allowed)
            setMissing(true);
        } catch (authorityFailure) {
          if (alive.current && sequence === reads.current)
            setError(contentError(authorityFailure));
        }
      } else setError(contentError(failure));
    } finally {
      if (alive.current && sequence === reads.current) {
        refreshing.current = false;
        setLoading(false);
      }
    }
  }
  loader.current = load;
  // Same-content Back/Forward changes the accepted route without replacing this
  // component. Unrelated query changes keep the current editor and its proposals.
  useEffect(() => {
    const leaving = editingRef.current && !requestedEditing;
    setEditing(requestedEditing);
    if (leaving) { first.current = true; void loader.current(); }
  }, [requestedEditing]);
  function changeEditing(next: boolean) {
    const accepted = () => {
      if (!alive.current) return;
      setEditing(next);
      if (!next) { first.current = true; void loader.current(); }
    };
    if (onEditingChange) onEditingChange(next, accepted);
    else accepted();
  }
  useEffect(() => {
    alive.current = true;
    first.current = true;
    void loader.current();
    const refresh = () => void loader.current(true);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      alive.current = false;
      reads.current++;
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [id]);
  const itemCount = result ? result.draft.kind === "document"
    ? result.draft.sections.reduce((count, section) => count + section.blocks.length, 0)
    : result.draft.chapters.reduce((count, chapter) => count + chapter.screens.length, 0) : 0;
  if (loading && (!result || (kind === "document" && !editing)))
    return (
      <div className="workspace-card" aria-busy="true">
        <p role="status">{kind === "demo" ? "Loading saved Demo…" : "Loading saved Draft…"}</p>
        {kind === "demo" ? <SavedDemoLoadingPlaceholder /> : <div className="content-skeleton" />}
      </div>
    );
  if (missing)
    return (
      <div className="collection-state">
        <EmptyStateIllustration kind="offline" />
        <h1>This saved Draft is unavailable</h1>
        <p>It may have been removed, or your access may have changed.</p>
        <Button onClick={onBack}>Back to library</Button>
      </div>
    );
  if (!result)
    return (
      <div className="collection-state">
        <EmptyStateIllustration kind="offline" />
        <h1>We couldn't load this Draft</h1>
        <p role="alert">{error}</p>
        <Button onClick={() => void load()}>Retry loading</Button>
        <Button variant="neutral" onClick={onBack}>
          Back to library
        </Button>
      </div>
    );
  if (editing)
    return (
      <DraftEditor
        receipt={result}
        screenshotCaptureReturn={screenshotCaptureReturn}
        actorUserId={actorUserId}
        onHistory={onHistory}
        onDelete={onDelete}
        onDuplicate={onDuplicate}
        lifecycleOpen={lifecycleOpen}
        onAccessLost={() => {
          setResult(null);
          setEditing(false);
          void load();
        }}
        onBack={() => changeEditing(false)}
      />
    );
  const { content, draft } = result;
  const updatedMetadata = <p className="content-meta">
    Updated {new Date(content.updatedAt).toLocaleDateString()} by{" "}
    {content.updatedBy.name}
  </p>;
  return (
    <section className={`content-draft${draft.kind === "document" ? " content-draft-document" : " content-draft-demo"}`}>
      <div className="collection-heading content-preview-heading">
        <div className="content-preview-identity">
          <IconButton variant="neutral" label={`Back to ${draft.kind === "document" ? "Documents" : "Demos"}`} disabled={publicationBlocked} onClick={onBack}><BackActionIcon /></IconButton>
          <div>
            <h1 ref={heading} tabIndex={-1}>
              {content.title}
            </h1>
            {content.summary && <p>{content.summary}</p>}
          </div>
        </div>
        <div className="content-preview-actions">
          {draft.kind === "document" && !!itemCount && <SavedDocumentContents key={id} contentId={id} draft={draft} />}
          {draft.kind === "document" && <SavedDocumentActions contentId={id} projectId={projectId} generation={content.generation} draft={draft}
            heading={heading} ready={!loading && !error && !lifecycleOpen} onBlocked={setPublicationBlocked}
            onEdit={() => changeEditing(true)} onAccessLost={() => { setResult(null); callbacks.current.onAccessLost(); }} />}
          {onDuplicate && <IconButton variant="neutral" label={`Duplicate ${draft.kind === 'document' ? 'Document' : 'Demo'}`} disabled={publicationBlocked} onClick={event => onDuplicate(event.currentTarget)}><DuplicateActionIcon /></IconButton>}
          {onAnalytics && <IconButton variant="neutral" label={`${draft.kind === "demo" ? "Demo" : "Document"} analytics`} disabled={publicationBlocked} onClick={onAnalytics}><AnalyticsActionIcon /></IconButton>}
          <IconButton variant="neutral" label={draft.kind === "document" ? "Document history" : "Demo history"} disabled={publicationBlocked} onClick={onHistory}><HistoryActionIcon /></IconButton>
          <IconButton label={draft.kind === "document" ? "Edit Document" : "Edit Demo"} disabled={publicationBlocked} onClick={() => changeEditing(true)}><EditActionIcon /></IconButton>
        </div>
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error} This is the last confirmed Draft.{" "}
          <Button variant="neutral" onClick={() => void load()}>
            Retry loading
          </Button>
        </div>
      )}
      {draft.kind === "document" && updatedMetadata}
      {!itemCount ? (
        <div className="collection-state content-preview-empty">
          <EmptyStateIllustration
            kind={draft.kind === "document" ? "documents" : "demos"}
          />
          <h2>
            {draft.kind === "document"
              ? "Start your Document"
              : "Start your Demo"}
          </h2>
          <p>
            {draft.kind === "document"
              ? "Add your first Step."
              : "Add your first Screen."}
          </p>
          <Button disabled={publicationBlocked} onClick={() => changeEditing(true)}>{draft.kind === "document" ? "Edit Document" : "Edit Demo"}</Button>
        </div>
      ) : draft.kind === "document" ? (
        <SavedDocumentReading contentId={id} draft={draft} projectId={projectId} generation={content.generation}
          onMediaFailure={async () => { try { return await callbacks.current.checkAuthority(); } catch (failure) { setError(contentError(failure)); return false; } }} />
      ) : (
        <div className="demo-private-preview saved-demo-playback">
          <DemoPlayback draft={draft} projectId={projectId} snapshotKey={`saved:${id}:${content.generation}`}
            verified={!loading && !error && !lifecycleOpen} context="review" focusedPreview hideIdentity initialFocusPreventScroll navigationMetadata={updatedMetadata}
            closeLabel="Back to Demos" onClose={onBack}
            onFailure={async () => { try { return await callbacks.current.checkAuthority(); } catch (failure) { setError(contentError(failure)); return false; } }} />
        </div>
      )}
    </section>
  );
}
