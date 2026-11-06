import { SavedDocumentActions } from './SavedDocumentActions';
import { SavedDocumentReading, SavedDocumentContents } from "./SavedDocumentReading";
import type { StepScreenshotCaptureReturn } from "@ossie/shared";
import { DocumentDivider } from "./DocumentDivider";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";
import { DemoGuideBody } from "./DemoGuideBody";
import { DocumentGif } from "./DocumentGif";
import { DocumentHeader } from "./DocumentHeader";
import { DocumentCallout } from "./DocumentCallout";
import { documentBlockName } from "./document-block-name";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { useEffect, useRef, useState } from "react";
import type {
  DocumentStep,
  DocumentText,
  DocumentHeader as HeaderBlock,
  DocumentGif as GifBlock,
  DocumentCallout as CalloutBlock,
  DemoScreen,
  Draft,
  DraftKind,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, DuplicateActionIcon, AnalyticsActionIcon, HistoryActionIcon, EditActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DraftEditor } from "./DraftEditor";
import { api, ApiError } from "./api";
import { contentError, type ContentReceipt } from "./content-types";
import { SavedDemoLoadingPlaceholder } from "./ReadingLoadingPlaceholder";

type Item = {
  id: string;
  group: string;
  index: number;
  stepNumber?: number;
  step?: DocumentStep;
  divider?: boolean;
  header?: HeaderBlock;
  gif?: GifBlock;
  text?: DocumentText | CalloutBlock;
  screen?: DemoScreen;
};
function draftItems(draft: Draft): Item[] {
  let stepNumber = 0;
  return draft.kind === "document"
    ? draft.sections
      .flatMap((section) =>
        section.blocks.map((step) => ({
          id: step.id,
          group: section.title,
          index: 0,
          ...(step.type === "step" ? { step } : step.type === "gif" ? { gif: step } : step.type === "header" ? { header: step } : step.type === "divider" ? { divider: true } : { text: step }),
        })),
      )
      .map((item, index) => ({
        ...item,
        index,
        ...("step" in item ? { stepNumber: ++stepNumber } : {}),
      }))
    : draft.chapters
      .flatMap((chapter) =>
        chapter.screens.map((screen) => ({
          id: screen.id,
          group: chapter.title,
          index: 0,
          screen,
        })),
      )
      .map((item, index) => ({ ...item, index }));
}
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
    [missing, setMissing] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [imageFailed, setImageFailed] = useState(false),
    [imageRetry, setImageRetry] = useState(0);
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
  async function load(background = false) {
    if (background && editingRef.current) return;
    const sequence = ++reads.current;
    if (!background) setLoading(true);
    setError("");
    try {
      if (!(await callbacks.current.checkAuthority())) return;
      const value = await api<ContentReceipt>(
        `/api/contents/${encodeURIComponent(id)}`,
      );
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
        setSelected(null);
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
      if (alive.current && sequence === reads.current) setLoading(false);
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
  const items = result ? draftItems(result.draft) : [];
  const active = items.find((item) => item.id === selected) ?? items[0];
  useEffect(() => {
    setImageFailed(false);
    setImageRetry(0);
  }, [active?.id]);
  if (loading && !result)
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
  const noun = draft.kind === "document" ? "Block" : "Screen";
  const title = active?.text
    ? documentBlockName(active.text)
    : (active?.step?.title ?? active?.screen?.title);
  const asset = active?.step?.assetId ?? (active?.screen && !('cardKind' in active.screen) ? active.screen.assetId : undefined);
  const alt = active?.step?.altText ?? (active?.screen && !('cardKind' in active.screen) ? active.screen.altText : undefined) ?? title ?? "";
  return (
    <section className={`content-draft${draft.kind === "document" ? " content-draft-document" : ""}`}>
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
          {draft.kind === "document" && !!items.length && <SavedDocumentContents key={id} contentId={id} draft={draft} />}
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
      <p className="content-meta">
        Updated {new Date(content.updatedAt).toLocaleDateString()} by{" "}
        {content.updatedBy.name}
      </p>
      {!items.length ? (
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
        <div className="content-draft-layout">
          <aside className="workspace-card content-outline">
            <h2>
              Chapters and Screens
            </h2>
            <p>
              {items.length} {noun.toLowerCase()}
              {items.length === 1 ? "" : "s"}
            </p>
            <VirtualList
              items={items}
              getKey={(item) => item.id}
              resetKey={id}
              label={`${noun} list`}
              total={items.length}
              renderItem={(item) => (
                <button
                  className="content-outline-item"
                  aria-current={item.id === active?.id ? "step" : undefined}
                  onClick={() => setSelected(item.id)}
                >
                  <span>
                    {item.gif ? "GIF block" : item.divider ? "Divider block" : item.header ? documentBlockName(item.header) : item.text
                      ? documentBlockName(item.text)
                      : item.step
                        ? `Step ${item.stepNumber}`
                        : `Screen ${item.index + 1}`}
                  </span>
                  <strong>
                    {item.gif ? "GIF block" : item.divider ? "Divider block" : item.header ? documentBlockName(item.header) : item.text
                      ? documentBlockName(item.text)
                      : (item.step?.title ?? item.screen?.title)}
                  </strong>
                  <small>{item.group}</small>
                </button>
              )}
            />
          </aside>
          <article className="workspace-card content-stage">
            <p className="content-meta">
              {active!.group} ·{" "}
              {active?.gif ? "GIF" : active?.divider ? "Divider" : active?.header ? "Header" : active?.text
                ? documentBlockName(active.text)
                : active?.step
                  ? `Step ${active.stepNumber}`
                  : `Screen ${active!.index + 1}`}
            </p>
            {active?.gif ? <h2>GIF block</h2> : active?.divider ? <><h2>Divider</h2><DocumentDivider /></> : active?.header ? <DocumentHeader title={active.header.title} /> : <h2>{title}</h2>}
            {active?.gif && <DocumentGif projectId={projectId} gif={active.gif}
              resetKey={`saved:${content.generation}:${active.id}`}
              onImageFailure={() => {
                void callbacks.current.checkAuthority().catch(failure => setError(contentError(failure)));
              }} />}
            {(active?.step || active?.text) && (
              <DocumentCallout type={active.text?.type === "tip" || active.text?.type === "alert" ? active.text.type : undefined}>
                <DocumentBodyRenderer body={(active.step ?? active.text)!.body} />
              </DocumentCallout>
            )}
            {active?.step && !asset && (
              <p className="content-note">
                This Step has no screenshot. Its instruction and source link
                remain available.
              </p>
            )}
            {asset &&
              (!imageFailed ? (
                <DocumentAnnotatedImage
                  className="content-image"
                  annotations={active?.step?.annotations ?? []}
                  crop={active?.step?.crop}
                  decorative={active?.step?.decorative}
                  src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(asset)}/original?v=${imageRetry}`}
                  altText={alt}
                  onError={() => {
                    setImageFailed(true);
                    void callbacks.current
                      .checkAuthority()
                      .catch((failure) => setError(contentError(failure)));
                  }}
                />
              ) : (
                <div className="content-image-error">
                  <p role="alert">
                    This screenshot could not load. Its saved reference has been
                    retained.
                  </p>
                  <Button
                    variant="neutral"
                    onClick={() => {
                      setImageFailed(false);
                      setImageRetry((value) => value + 1);
                    }}
                  >
                    Retry screenshot
                  </Button>
                </div>
              ))}
            {active?.step && (
              <>
                {active.step.sourceUrl && (
                  <p className="content-source">
                    Captured page: {active.step.sourceUrl}
                  </p>
                )}
              </>
            )}
            {active?.screen && (
              <div className="content-guides">
                <h3>Saved Overlays</h3>
                {active.screen.overlays.length ? (
                  active.screen.overlays.map((guide) => (
                    <div key={guide.id} className="content-note">
                      <strong>{guide.title}</strong>
                      {guide.type === "guide" && <DemoGuideBody body={guide.body} />}
                      {guide.type === "text" ? <DocumentBodyRenderer body={guide.body} /> : guide.type === "highlight" ? <><p>Highlight · {guide.style} · {guide.intensity} intensity · {guide.color} color</p><p className="demo-guide-body">{guide.tooltip}</p></> : <p>{guide.accessibleText}</p>}
                      {(guide.type === "guide" || guide.type === "cta") && <p>
                        Click destination:{" "}
                        {draft.kind === "demo" && `${describeDemoGuideDestination(draft, guide.id).choice} · ${describeDemoGuideDestination(draft, guide.id).target}`}
                        .
                      </p>}
                      <p>
                        {guide.type === "guide" ? <>Target: {Math.round(guide.point.x * 100)}% across, {Math.round(guide.point.y * 100)}% down.</> : <>{guide.type === "text" ? "Text note" : guide.type === "highlight" ? "Highlight" : "CTA"} rectangle: {guide.rect.x * 100}% across, {guide.rect.y * 100}% down, {guide.rect.width * 100}% wide, {guide.rect.height * 100}% high{guide.type !== "text" && ` · ${guide.style}`}.</>} This is saved
                        configuration; playback is unavailable.
                      </p>
                    </div>
                  ))
                ) : (
                  <p>No Overlays in this Screen.</p>
                )}
              </div>
            )}
            <div className="content-step-nav">
              <Button
                variant="neutral"
                disabled={active!.index === 0}
                onClick={() => setSelected(items[active!.index - 1]!.id)}
              >
                Previous {noun}
              </Button>
              <Button
                variant="neutral"
                disabled={active!.index === items.length - 1}
                onClick={() => setSelected(items[active!.index + 1]!.id)}
              >
                Next {noun}
              </Button>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
