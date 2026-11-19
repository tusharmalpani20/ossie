import { useDemoOverlayDrag } from "./useDemoOverlayDrag";
import { ScreenshotLoadingPlaceholder } from "./ReadingLoadingPlaceholder";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { useDemoCropFocusVisibility } from "./useDemoCropFocusVisibility";
import { DemoHighlightTarget } from "./DemoHighlightTarget";
import { constrainTextNoteSize, measureTextNoteMinimum } from './demo-text-note-size';
import { DemoTextNoteCaption } from "./DemoTextNoteCaption";
import { DemoCtaButton } from "./DemoCtaButton";
import { DemoCtaPlacementTarget } from "./DemoCtaPlacementTarget";
import { DemoOverlayPlacementCapture, type DemoRectanglePicking } from "./DemoOverlayPlacementCapture";
import { DemoGuideBubble } from "./DemoGuideBubble";
import { documentCropProjection } from "@ossie/shared";
import type { DemoOverlay, DemoCtaRect, DemoGuide, DemoGuideAppearance, DemoScreen, DemoScreenshotScreen } from "@ossie/shared";
import { DemoCardStage } from "./DemoCardStage";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Scan } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoStageWidth, type DemoStageZoom } from "./demo-stage-zoom";
import { api } from "./api";
import { mediaError, type MediaAsset } from "./media-types";
import { displayedImageBounds, moveGuidePoint, pointFromPointer, projectGuidePoint, type GuidePoint } from "./demo-guide-position";
import type { useDemoGuidePosition } from "./useDemoGuidePosition";
import { intersectDemoCropRectangle } from "./demo-crop-presentation";
import { publicDemoImageUrl, readPublicDemoImage, privateDemoPreviewImageUrl, readPrivateDemoPreviewImage } from "./public-demo-image";

export type DemoScreenMediaScope =
  | { projectId: string; publicMediaBase?: never; privatePreviewMediaBase?: never }
  | { projectId?: never; publicMediaBase: string; privatePreviewMediaBase?: never }
  | { projectId?: never; publicMediaBase?: never; privatePreviewMediaBase: string };
type Props = DemoScreenMediaScope & {
  screen: DemoScreen;
  resetKey: string;
  imageRetryKey?: number;
  onFailure: (reason: unknown) => Promise<boolean>;
  position?: ReturnType<typeof useDemoGuidePosition>;
  selectedGuideId?: string | null;
  onSelectGuide?: (id: string) => void;
  onDismissGuide?: () => void;
  onInspectGuide?: (id: string) => void;
  cardEditor?: { title: ReactNode; body: ReactNode };
  guideEditor?: ReactNode;
  guideActionSummary?: string;
  onGuideFitChange?: (clipped: boolean) => void;
  onEditPosition?: (id: string) => void;
  onMoveOverlay?: (id: string, before: DemoCtaRect, after: DemoCtaRect) => Promise<void>;
  onOverlayGesture?: (active: boolean) => void;
  playback?: { onActivate: (id: string) => void; onSelect: (id: string) => void; externalUrl?: (id: string) => string | null };
  positionDisabled?: boolean;
  guideSettingsDisabled?: boolean;
  appearance?: {value:DemoGuideAppearance;proposed:boolean};
  onReady?: (screenId: string, ready: boolean) => void;
  editorZoom?: boolean;
  editorCardAspect?: number;
  editorActions?: ReactNode;
  onReplace?: () => void;
  replaceDisabled?: boolean;
  rectanglePicking?: DemoRectanglePicking | null;
  proposedGuide?: {point: GuidePoint; title: string};
  placement?: { label?: string; help?: string; point: GuidePoint; onPoint: (point: GuidePoint) => void; onReview: () => void; onCancel: () => void } | null;
  ctaPlacement?: { editingCtaId?:string; rect: DemoCtaRect; onRect: (rect: DemoCtaRect) => void; onReview: () => void; onCancel: () => void; disabled?: boolean } | null;
  highlightPlacement?: { controls?: ReactNode; editingHighlightId?: string; rect: DemoCtaRect; onRect: (rect: DemoCtaRect) => void; onReview: () => void; onCancel: () => void; disabled?: boolean } | null;
  textNotePlacement?: { editingNoteId?: string; rect: DemoCtaRect; onRect: (rect: DemoCtaRect) => void; onReview: () => void; onCancel: () => void; disabled?: boolean } | null;
};

/** Selection and generation changes remove the previous protected image immediately. */
export function DemoScreenStage(props: Props) {
  const scope = props.publicMediaBase !== undefined ? `public:${props.publicMediaBase}`
    : props.privatePreviewMediaBase !== undefined ? `private-preview:${props.privatePreviewMediaBase}` : `project:${props.projectId}`;
  if ('cardKind' in props.screen) {
    const card = <DemoCardStage editor={props.cardEditor} key={`${scope}:${props.screen.id}:${props.resetKey}`} screen={props.screen} onReady={props.onReady} selectedGuideId={props.selectedGuideId} onSelectGuide={props.onSelectGuide} onInspectGuide={props.onInspectGuide} playback={props.playback} disabled={props.positionDisabled} />;
    if (!props.editorActions) return card;
    const aspect = props.editorCardAspect ?? 16 / 10;
    // Match Fit stage's 480px height cap; authored cards may grow for longer text.
    return <div className="demo-card-editor-stage" style={{ maxWidth: `${480 * aspect}px` }}>
      <div className="demo-editor-tools" role="group" aria-label="Demo editing tools">{props.editorActions}</div>
      {card}
    </div>;
  }
  return <ScreenImage key={`${scope}:${props.screen.id}:${props.screen.assetId}:${props.resetKey}`} {...props} screen={props.screen} />;
}

function ScreenImage({ imageRetryKey = 0, projectId, publicMediaBase, privatePreviewMediaBase, screen, onFailure, position, selectedGuideId, onSelectGuide, onDismissGuide, onInspectGuide, guideEditor, guideActionSummary, onGuideFitChange, onEditPosition, onMoveOverlay, onOverlayGesture, playback, positionDisabled, guideSettingsDisabled, appearance, onReady, rectanglePicking, proposedGuide, placement, ctaPlacement, highlightPlacement, textNotePlacement, editorZoom, editorActions, onReplace, replaceDisabled }: Props & {screen:DemoScreenshotScreen}) {
  const [loaded, setLoaded] = useState(false);
  const loadingId = useId();
  const [zoom, setZoom] = useState<DemoStageZoom>("fit");
  const [availableWidth, setAvailableWidth] = useState(0);
  const [geometryEpoch, setGeometryEpoch] = useState(0);
  const sourceViewport = screen.crop ?? { x:0, y:0, width:1, height:1 };
  const cropKey = JSON.stringify(screen.crop ?? null);
  const projection = screen.crop ? documentCropProjection(screen, screen.crop) : null;
  const cropUnavailable = !!screen.crop && !projection;
  const visibleWidth = screen.width * sourceViewport.width, visibleHeight = screen.height * sourceViewport.height;
  const projected = (point: GuidePoint) => projectGuidePoint(point, sourceViewport);
  const pointVisible = (point: GuidePoint) => { const value=projected(point);return value.x>=0&&value.x<=1&&value.y>=0&&value.y<=1; };
  const image = useRef<HTMLImageElement>(null);
  const savedHandleFocus = useRef<{ id: string; label: string; plane: HTMLDivElement; settled: boolean } | null>(null);
  const [focusVersion, setFocusVersion] = useState(0);
  async function saveRectangle(id: string, before: DemoCtaRect, after: DemoCtaRect) {
    const focused = document.activeElement, plane = sourcePlane.current;
    const owner = focused instanceof HTMLButtonElement && focused.matches('.demo-cta-placement-handle') && plane?.contains(focused)
      ? { id, label: focused.getAttribute('aria-label') ?? '', plane, settled: false } : null;
    savedHandleFocus.current = owner;
    try { await onMoveOverlay?.(id, before, after); }
    finally {
      if (owner && savedHandleFocus.current === owner && owner.plane.isConnected && sourcePlane.current === owner.plane) {
        owner.settled = true; setFocusVersion(value => value + 1);
      }
    }
  }
  useLayoutEffect(() => {
    const owner = savedHandleFocus.current;
    if (!owner?.settled || positionDisabled || !loaded) return;
    savedHandleFocus.current = null;
    if (selectedGuideId !== owner.id || sourcePlane.current !== owner.plane || !owner.plane.isConnected) return;
    // Pending Save disables the focused handle. Restore only its same selected
    // owner after settlement, without stealing another control's focus.
    if (document.activeElement !== document.body && !document.activeElement?.matches('.demo-cta-placement-handle')) return;
    const target = Array.from(owner.plane.querySelectorAll<HTMLButtonElement>('.demo-cta-placement-handle'))
      .find(button => button.getAttribute('aria-label') === owner.label && !button.disabled);
    target?.focus({ preventScroll: true });
  }, [focusVersion, positionDisabled, selectedGuideId, loaded]);
  const rectangleDrag = useDemoOverlayDrag({
    resetKey: `${screen.id}:${screen.assetId}:${cropKey}:${zoom}:${availableWidth}:${geometryEpoch}:${JSON.stringify(screen.overlays.filter(item => item.type !== "guide"))}`,
    disabled: !!positionDisabled || !!playback || !loaded || !!rectanglePicking || !!placement || !!ctaPlacement || !!highlightPlacement || !!textNotePlacement,
    bounds: () => image.current ? displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height) : null,
    select: id => onSelectGuide?.(id), save: playback || !onMoveOverlay ? undefined : saveRectangle, onGesture: onOverlayGesture,
  });
  const rectangles = screen.overlays.filter((overlay): overlay is Exclude<DemoOverlay, DemoGuide> => overlay.type !== "guide").map(overlay => {
    const rect = rectangleDrag.preview?.id === overlay.id ? rectangleDrag.preview.rect : overlay.type === "cta" && ctaPlacement?.editingCtaId === overlay.id ? ctaPlacement.rect
      : overlay.type === "highlight" && highlightPlacement?.editingHighlightId === overlay.id ? highlightPlacement.rect
      : overlay.type === "text" && textNotePlacement?.editingNoteId === overlay.id ? textNotePlacement.rect : overlay.rect;
    return {...overlay, rect};
  }).filter(overlay => !!intersectDemoCropRectangle(overlay.rect, screen.crop));
  function fitTextNote(id: string | undefined, rect: DemoCtaRect, before?: DemoCtaRect) {
    const caption = sourcePlane.current?.querySelector<HTMLElement>(`[data-demo-text-note-id="${id}"]`);
    if (!caption || !image.current) return rect;
    const bounds = displayedImageBounds(image.current.getBoundingClientRect(),screen.width,screen.height);
    return constrainTextNoteSize(rect, bounds, measureTextNoteMinimum(caption, rect.width * bounds.width, bounds.width), before);
  }
  function originalRectangle(id: string, fallback: DemoCtaRect) {
    const item = screen.overlays.find(item=>item.id===id); return item && item.type!=="guide" ? item.rect : fallback;
  }
  function cancelRectangleSelection(id: string) {
    const plane = sourcePlane.current;
    rectangleDrag.cancel(); onDismissGuide?.();
    // Dismissing the selection removes its focused handles. Return to the
    // retained Overlay, but never follow a stale Screen/generation mount.
    requestAnimationFrame(() => {
      if (!plane?.isConnected || sourcePlane.current !== plane) return;
      const target = Array.from(plane.querySelectorAll<HTMLButtonElement>('button[data-demo-overlay-id]'))
        .find(button => button.dataset.demoOverlayId === id && !button.disabled && button.getClientRects().length);
      target?.focus({ preventScroll: true });
    });
  }
  const placing = !!rectanglePicking || !!placement || !!ctaPlacement || !!highlightPlacement || !!textNotePlacement;
  const placingOnlyNote = !rectanglePicking && !!textNotePlacement && !placement && !ctaPlacement && !highlightPlacement;
  const viewport = useRef<HTMLDivElement>(null);
  const sourcePlane = useRef<HTMLDivElement>(null);
  const cropBoundary = useRef<HTMLDivElement>(null);
  useDemoCropFocusVisibility({ active: !!screen.crop && !cropUnavailable && loaded, scopeKey: `${cropKey}:${zoom}:${geometryEpoch}`, plane: sourcePlane, clip: cropBoundary, viewport });
  const guideGesture = useRef<{ x: number; y: number; moved: boolean; selected: boolean } | null>(null);
  const currentPosition = useRef(position);
  currentPosition.current = position;
  useEffect(() => {
    const element = viewport.current;
    if (!editorZoom || !element) return;
    const observer = new ResizeObserver(() => {
      currentPosition.current?.cancelDrag();
      setAvailableWidth(Math.max(1, element.clientWidth - 16));
      // Height-only viewport resizes also retire any captured rectangle gesture.
      setGeometryEpoch(value => value + 1);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [editorZoom, loaded]);
  useEffect(() => {
    currentPosition.current?.cancelDrag(); guideGesture.current=null;
    setGeometryEpoch(value => value + 1);
  }, [cropKey]);
  function changeZoom(value: DemoStageZoom) {
    currentPosition.current?.cancelDrag();
    setZoom(value);
    if (value === "fit") viewport.current?.scrollTo({left: 0, top: 0});
  }
  const [asset, setAsset] = useState<Pick<MediaAsset, "id" | "mimeType" | "width" | "height"> | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [bubbleFit, setBubbleFit] = useState({ adjusted: false, overlapsTarget: false, clipped: false });
  const reportBubbleFit = useCallback((adjusted: boolean, overlapsTarget: boolean, clipped: boolean) => {
    setBubbleFit(previous => previous.adjusted === adjusted && previous.overlapsTarget === overlapsTarget && previous.clipped === clipped
      ? previous : { adjusted, overlapsTarget, clipped });
  }, []);
  useEffect(() => { onGuideFitChange?.(bubbleFit.clipped || bubbleFit.overlapsTarget); }, [bubbleFit.clipped, bubbleFit.overlapsTarget, onGuideFitChange]);
  const failure = useRef(onFailure);
  const proposed = useRef<HTMLButtonElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  failure.current = onFailure;
  useEffect(() => { ready.current?.(screen.id, loaded && !error && !cropUnavailable); }, [screen.id, loaded, error, cropKey, cropUnavailable]);
  const base = publicMediaBase !== undefined ? `${publicMediaBase}/${encodeURIComponent(screen.assetId)}`
    : privatePreviewMediaBase !== undefined ? `${privatePreviewMediaBase}/${encodeURIComponent(screen.assetId)}`
    : `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(screen.assetId)}`;
  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    setAsset(null);
    setError("");
    setLoaded(false);
    ready.current?.(screen.id, false);
    const metadata = publicMediaBase !== undefined ? readPublicDemoImage(publicMediaBase, screen, { signal: abort.signal })
      : privatePreviewMediaBase !== undefined ? readPrivateDemoPreviewImage(privatePreviewMediaBase, screen, { signal: abort.signal })
      : api<{ asset: MediaAsset }>(base).then(value => {
        if (value.asset.projectId !== projectId) throw new Error("The screenshot scope could not be confirmed.");
        return value.asset;
      });
    void metadata.then(asset => {
      if (!active) return;
      if (asset.id !== screen.assetId || asset.width !== screen.width || asset.height !== screen.height)
        throw new Error("The screenshot dimensions could not be confirmed.");
      setAsset(asset);
    }).catch(async reason => {
      if (!active) return;
      try { if (await failure.current(reason)) return; }
      catch (authority) { reason = authority; }
      if (active) setError(mediaError(reason));
    });
    return () => { active = false; abort.abort(); position?.cancel(); ready.current?.(screen.id, false); };
  }, [base, attempt, imageRetryKey, projectId, publicMediaBase, privatePreviewMediaBase, screen.assetId, screen.width, screen.height]);
  // These are the authorized saved Screen/crop dimensions, never guessed image
  // metadata. The actual image still needs matching metadata and a load event.
  // Fit follows the CSS viewport width immediately, even before ResizeObserver
  // publishes its next measurement. Explicit zoom still uses original pixels.
  const imageStyle = {
    aspectRatio: `${visibleWidth} / ${visibleHeight}`,
    ...(editorZoom && zoom !== "fit"
      ? { width: `${demoStageWidth(visibleWidth, visibleHeight, availableWidth, zoom)}px`, maxWidth: "none" }
      : { maxWidth: `${(playback ? 360 : 480) * visibleWidth / visibleHeight}px` }),
  };
  const publicPending = publicMediaBase !== undefined && !loaded && !error && !cropUnavailable;
  const fitCopy = {
    adjusted: "Bubble adjusted to fit this Screen.",
    clipped: "Scroll the instruction bubble to read the full text.",
    overlapsTarget: `Bubble covers the target at this size. ${playback ? "Use the instruction action below the screenshot." : "The selected point remains available for editing."}`,
  };
  const reserveGuideFit = publicMediaBase !== undefined && !!playback && !placing
    && screen.overlays.some(overlay => overlay.type === "guide" && overlay.id === selectedGuideId);
  // Size the public caption from its real wrapping copy before pixels arrive.
  // Only measured warnings are visible/accessibly exposed; navigation below
  // must not move away from a pointer already resting on Skip.
  const publicGuideFitCaption = reserveGuideFit ? <span className="demo-public-guide-fit">
    <span aria-hidden="true" className="demo-public-guide-fit-space">{Object.values(fitCopy).join(" ")}</span>
    <span>{loaded ? Object.entries(fitCopy).filter(([key]) => bubbleFit[key as keyof typeof bubbleFit]).map(([, text]) => text).join(" ") : null}</span>
  </span> : null;
  return <figure className={`demo-screen-stage${publicMediaBase !== undefined ? " demo-screen-public" : ""}`} style={{ "--demo-stage-aspect": visibleWidth / visibleHeight } as CSSProperties}>
    {rectangleDrag.error && <p role="alert" className="form-error">{rectangleDrag.error}</p>}
    {publicPending && <div className="demo-screenshot-status" role="status" aria-labelledby={loadingId} style={imageStyle}>
      <p id={loadingId}>Loading screenshot…</p><ScreenshotLoadingPlaceholder />
    </div>}
    {(editorActions || editorZoom) && <div className="demo-editor-tools" role="group" aria-label="Demo editing tools"
      style={{ width: '100%', maxWidth: `${editorZoom && availableWidth ? Math.min(availableWidth, demoStageWidth(visibleWidth, visibleHeight, availableWidth, zoom)) : 480 * visibleWidth / visibleHeight}px`, marginInline: 'auto' }}>
    {editorActions}
    {editorZoom && <div className="demo-stage-zoom-controls">
      <label><span className="sr-only">Stage zoom</span><Select value={zoom} onValueChange={value => changeZoom(value as DemoStageZoom)} disabled={!loaded || !!error}>
        <SelectTrigger aria-label="Stage zoom"><SelectValue>{zoom === "fit" ? "Fit stage" : `${zoom}%`}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="fit">Fit stage</SelectItem>{(["50", "75", "100", "150", "200"] as const).map(value => <SelectItem key={value} value={value}>{value}%</SelectItem>)}</SelectContent>
      </Select></label>
      <>{zoom !== "fit" && <IconButton label="Fit stage" variant="neutral" disabled={!loaded || !!error} onClick={() => changeZoom("fit")}><Scan aria-hidden="true" /></IconButton>}</>
      <small className="sr-only">Zoom changes this view only. Scroll to inspect the screenshot.</small>
    </div>}
    </div>}
    {cropUnavailable ? <div className="content-image-error" role="status"><strong>Screenshot crop unavailable</strong><p>The saved crop cannot be displayed safely. Original pixels and Overlay positions are retained.</p></div> : error ? <div className="content-image-error" role="status">
      <strong>Screenshot unavailable</strong>
      <p>{error} Screen labels and captured Guide positions are retained.{textNotePlacement && " Your Text note rectangle proposal is retained."}</p>
      <Button variant="neutral" disabled={placing && !placingOnlyNote} onClick={() => setAttempt(value => value + 1)}>Retry screenshot</Button>
      {onReplace && <Button variant="neutral" disabled={replaceDisabled || placing} onClick={onReplace}>Replace screenshot</Button>}
    </div> : !asset ? publicMediaBase !== undefined ? <>
      <div className="demo-screen-image" style={imageStyle} aria-hidden="true" /><figcaption>{publicGuideFitCaption}</figcaption>
    </> : <div className="content-skeleton" role="status" aria-label="Loading Screen screenshot"><div /><div /><div /></div> : <>
      <div ref={viewport} className={editorZoom ? `demo-stage-viewport${zoom === "fit" ? " demo-stage-fit" : ""}` : undefined} tabIndex={editorZoom && loaded ? 0 : screen.crop ? -1 : undefined} role={editorZoom || screen.crop ? "region" : undefined} aria-label={editorZoom || screen.crop ? "Screen stage viewport" : undefined}>
      <div ref={cropBoundary} className={`demo-screen-image${screen.crop ? " demo-screen-cropped" : ""}${placement ? " demo-guide-placement-stage" : ""}`} style={imageStyle}
        onClick={event => {
          if (!playback && !placing && !positionDisabled && event.target === image.current) onDismissGuide?.();
        }}
        onKeyDown={event => {
          if (!playback && !placing && !positionDisabled && event.key === 'Escape') { event.stopPropagation(); onDismissGuide?.(); }
        }}
        onPointerDown={event => {
          if (!placement || ctaPlacement || highlightPlacement || textNotePlacement || !loaded || event.button !== 0 || !event.isPrimary || !image.current || !(event.target as HTMLElement).closest(".demo-guide-placement-capture")) return;
          // The image keeps its full source bounds behind a crop. Converting
          // against those bounds retains the exact source point viewers click.
          event.preventDefault(); event.stopPropagation();
          placement.onPoint(pointFromPointer(displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height), event.clientX, event.clientY));
          placement.onReview();
        }}>
        {/* Rectangles retain their original fitting plane; the viewport clips it. */}
        <div ref={sourcePlane} className="demo-screen-source-plane" style={projection ? {width:projection.width,height:projection.height,left:projection.left,top:projection.top} : undefined}>
        <img ref={image} src={publicMediaBase !== undefined ? publicDemoImageUrl(publicMediaBase, screen.assetId, asset.mimeType, attempt)
          : privatePreviewMediaBase !== undefined ? privateDemoPreviewImageUrl(privatePreviewMediaBase, screen.assetId, asset.mimeType, attempt)
          : `${base}/${asset.mimeType === "image/gif" ? "thumbnail" : "original"}?v=${attempt}`} alt={screen.altText}
          style={publicPending ? { visibility: "hidden" } : undefined}
          referrerPolicy={publicMediaBase !== undefined || privatePreviewMediaBase !== undefined ? "no-referrer" : undefined}
          onLoad={() => { setLoaded(true); ready.current?.(screen.id, !cropUnavailable); }} onError={() => {
            position?.cancel();
            setLoaded(false);
            ready.current?.(screen.id, false);
            setError("The protected image could not be loaded.");
            // Image failures have no HTTP status; refresh content authority before retaining the fallback.
            void failure.current(new Error("The protected image could not be loaded.")).catch(() => {});
          }} />
        {loaded && rectangles.map(guide => guide.type === "text" ? <DemoTextNoteCaption key={guide.id} note={guide}
          selected={selectedGuideId === guide.id} disabled={positionDisabled || placing}
          drag={rectangleDrag.handlers(guide.id, originalRectangle(guide.id, guide.rect))}
          onSelect={!playback && onSelectGuide ? () => onSelectGuide(guide.id) : undefined}
          onEditPosition={!playback && onEditPosition ? () => onEditPosition(guide.id) : undefined}
          onInspect={!playback && onInspectGuide ? () => onInspectGuide(guide.id) : undefined} /> : guide.type === "highlight" ? <DemoHighlightTarget key={guide.id}
          highlight={guide}
          onSelect={!playback && onSelectGuide ? () => onSelectGuide(guide.id) : undefined}
          onEditPosition={!playback && onEditPosition ? () => onEditPosition(guide.id) : undefined}
          onInspect={!playback && onInspectGuide ? () => onInspectGuide(guide.id) : undefined}
          selected={selectedGuideId === guide.id} disabled={positionDisabled || placing}
          drag={rectangleDrag.handlers(guide.id, originalRectangle(guide.id, guide.rect))} /> : guide.type === "cta" ? <DemoCtaButton key={guide.id} cta={guide}
          disabled={positionDisabled || placing || (!playback && !onSelectGuide)} selected={selectedGuideId === guide.id}
          onSelect={() => playback ? playback.onSelect(guide.id) : onSelectGuide?.(guide.id)}
          onActivate={playback ? () => playback.onActivate(guide.id) : undefined}
          onEditPosition={!playback && onEditPosition ? () => onEditPosition(guide.id) : undefined}
          onInspect={!playback && onInspectGuide ? () => onInspectGuide(guide.id) : undefined}
          drag={rectangleDrag.handlers(guide.id, originalRectangle(guide.id, guide.rect))}
          externalUrl={playback?.externalUrl?.(guide.id)} /> : null)}
        {loaded && !playback && !placing && onMoveOverlay && rectangles.filter(item=>item.id===selectedGuideId).map(item=><DemoCtaPlacementTarget key={`handles:${item.id}`}
          kind={item.type==="highlight"?"Highlight":item.type==="text"?"Text note":"CTA"} surface={false} autoFocus={false}
          rect={item.rect} onRect={rect=>rectangleDrag.propose(item.id, originalRectangle(item.id,item.rect),item.type === "text" ? fitTextNote(item.id, rect, originalRectangle(item.id,item.rect)) : rect)}
          onCommit={rect=>void rectangleDrag.commit(item.id, originalRectangle(item.id,item.rect),item.type === "text" ? fitTextNote(item.id, rect, originalRectangle(item.id,item.rect)) : rect)}
          onGesture={onOverlayGesture} onReview={()=>onInspectGuide?.(item.id)} onCancel={()=>cancelRectangleSelection(item.id)} disabled={positionDisabled}
          resetKey={`${zoom}:${availableWidth}:${loaded}:${geometryEpoch}:${cropKey}:${JSON.stringify(originalRectangle(item.id,item.rect))}`}
          bounds={()=>image.current?displayedImageBounds(image.current.getBoundingClientRect(),screen.width,screen.height):null} />)}
        {loaded && ctaPlacement && !placement && !highlightPlacement && !textNotePlacement && <DemoCtaPlacementTarget {...ctaPlacement}
          resetKey={`${zoom}:${availableWidth}:${loaded}:${geometryEpoch}:${cropKey}`}
          bounds={() => image.current ? displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height) : null} />}
        {loaded && highlightPlacement && !placement && !ctaPlacement && !textNotePlacement && <DemoCtaPlacementTarget {...highlightPlacement} kind="Highlight"
          resetKey={`${zoom}:${availableWidth}:${loaded}:${geometryEpoch}:${cropKey}`}
          bounds={() => image.current ? displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height) : null} />}
        {loaded && textNotePlacement && !placement && !ctaPlacement && !highlightPlacement && <DemoCtaPlacementTarget {...textNotePlacement} kind="Text note"
          onRect={rect => textNotePlacement.onRect(fitTextNote(textNotePlacement.editingNoteId, rect, textNotePlacement.rect))}
          resetKey={`${zoom}:${availableWidth}:${loaded}:${geometryEpoch}:${cropKey}:${textNotePlacement.editingNoteId ?? "new"}`}
          bounds={() => image.current ? displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height) : null} />}
        </div>
        {loaded && screen.overlays.filter((guide): guide is DemoGuide => guide.type === "guide").map(guide => {
          const index=screen.overlays.findIndex(overlay=>overlay.id===guide.id);
          const sourcePoint=selectedGuideId===guide.id&&position?.preview ? position.preview : guide.point;
          if(!pointVisible(sourcePoint))return null;
          const point=projected(sourcePoint);
          return playback ? <Button key={guide.id} variant="noShadow" size="icon"
          className="demo-guide-target demo-guide-playback-target" disabled={positionDisabled || placing} aria-label={`Follow Guide ${index + 1}: ${guide.accessibleText}`}
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: `translate(-${point.x * 100}%, -${point.y * 100}%)` }}
          onFocus={() => playback.onSelect(guide.id)} onClick={() => playback.onActivate(guide.id)}>
          <span aria-hidden="true" className="demo-guide-point demo-guide-hotspot" style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }} />
        </Button> : position ? <Button key={guide.id} variant="noShadow" size="icon"
          className="demo-guide-target" disabled={positionDisabled || placing} aria-pressed={selectedGuideId === guide.id}
          aria-label={`Guide ${index + 1}: ${guide.accessibleText}`} aria-describedby={placement ? "demo-guide-placement-help" : "demo-guide-stage-help"}
          style={(() => { const point = projected(selectedGuideId === guide.id && position.preview ? position.preview : guide.point);
            // Keep the entire hit target inside the source bounds, with the visible point exactly at its source coordinate.
            return { left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: `translate(-${point.x * 100}%, -${point.y * 100}%)` }; })()}
          onClick={event => {
            const dragged = event.detail !== 0 && guideGesture.current?.moved;
            const wasSelected = event.detail !== 0 && guideGesture.current ? guideGesture.current.selected : selectedGuideId === guide.id;
            guideGesture.current = null;
            // A released drag commits position; its generated click must not
            // turn that gesture into an inspector activation.
            if (!dragged) {
              if (wasSelected && onDismissGuide) onDismissGuide();
              else (guideEditor ? onSelectGuide : onInspectGuide ?? onSelectGuide)?.(guide.id);
            }
          }}
          onDoubleClick={() => { if (!positionDisabled && !placing) onInspectGuide?.(guide.id); }}
          onPointerDown={event => {
            if (event.button !== 0 || !image.current) return;
            const bounds = displayedImageBounds(image.current.getBoundingClientRect(), screen.width, screen.height);
            if (position.begin(guide.id, bounds, { x: event.clientX, y: event.clientY }, screen.crop)) {
              guideGesture.current = { x: event.clientX, y: event.clientY, moved: false, selected: selectedGuideId === guide.id };
              event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
            }
          }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            const gesture = guideGesture.current;
            if (gesture && (gesture.x !== event.clientX || gesture.y !== event.clientY)) gesture.moved = true;
            position.move({ x: event.clientX, y: event.clientY });
          } }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            const gesture = guideGesture.current;
            if (gesture && (gesture.x !== event.clientX || gesture.y !== event.clientY)) gesture.moved = true;
            // Selection starts a provisional gesture. An unmoved click is
            // navigation only and must not enter collaboration/history.
            if (gesture?.moved) position.end({ x: event.clientX, y: event.clientY });
            else position.cancel();
            event.currentTarget.releasePointerCapture(event.pointerId);
          } }}
          onPointerCancel={position.cancel} onLostPointerCapture={position.cancel}
          onKeyDown={event => { if (position.key(guide.id, event.key, event.shiftKey, screen.crop)) event.preventDefault(); }}>
          <span aria-hidden="true" className="demo-guide-point demo-guide-hotspot" style={(() => { const point = projected(selectedGuideId === guide.id && position.preview ? position.preview : guide.point);
            return { left: `${point.x * 100}%`, top: `${point.y * 100}%` }; })()} />
        </Button> : <span key={guide.id} className="demo-guide-point demo-guide-hotspot"
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
          role="img" aria-label={`Guide ${index + 1}: ${guide.accessibleText}`} />;})}
        {loaded && !placing && selectedGuideId && screen.overlays.filter((guide): guide is DemoGuide=>guide.type==="guide"&&guide.id===selectedGuideId&&pointVisible(position?.preview??guide.point)).map(guide=><DemoGuideBubble actionSummary={guideActionSummary} key={guide.id} guide={guide} point={projected(position?.preview??guide.point)} appearance={appearance?.value??guide.appearance??{placement:"auto",pointerVisible:true}} proposed={appearance?.proposed??false} onFit={reportBubbleFit} editor={!playback ? guideEditor : undefined} onDismiss={!playback && guideEditor ? onDismissGuide : undefined} onSettings={!playback && guideEditor && onInspectGuide ? () => onInspectGuide(guide.id) : undefined} settingsDisabled={guideSettingsDisabled} disabled={positionDisabled} />)}
        {loaded && proposedGuide && <>
          <span className="demo-guide-point demo-guide-hotspot" role="img" aria-label="Proposed Guide point" style={{left:`${projected(proposedGuide.point).x*100}%`,top:`${projected(proposedGuide.point).y*100}%`}} />
          <DemoGuideBubble guide={{id:"proposed-guide",type:"guide",title:proposedGuide.title||"New instruction",body:"",accessibleText:proposedGuide.title||"New instruction",point:proposedGuide.point,trigger:"click",enabled:true,destination:{type:"next"}}} point={projected(proposedGuide.point)} appearance={{placement:"auto",pointerVisible:true}} proposed={false} onFit={reportBubbleFit} />
        </>}
        {loaded && rectanglePicking && <DemoOverlayPlacementCapture picking={rectanglePicking} crop={screen.crop}
          resetKey={`${zoom}:${availableWidth}:${loaded}:${geometryEpoch}:${cropKey}:${rectanglePicking.kind}`}
          bounds={()=>image.current?displayedImageBounds(image.current.getBoundingClientRect(),screen.width,screen.height):null} />}
        {loaded && placement && !ctaPlacement && !highlightPlacement && !textNotePlacement && <Button ref={proposed} autoFocus variant="noShadow" className="demo-guide-placement-capture"
          aria-label={placement.label ?? "Choose Guide position"} aria-describedby="demo-guide-placement-help"
          style={{position:"absolute",inset:0,zIndex:20,width:"100%",height:"100%",minWidth:0,minHeight:0,padding:0,border:0,borderRadius:0,background:"transparent",boxShadow:"none",transform:"none",translate:"none",cursor:"crosshair",touchAction:"none"}}
          onClick={event=>{event.stopPropagation();if(event.detail===0)placement.onReview();}}
          onKeyDown={event => {
            const point = moveGuidePoint(placement.point, event.key, event.shiftKey, screen.crop);
            if (point) { event.preventDefault(); event.stopPropagation(); placement.onPoint(point); }
            else if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); placement.onReview(); }
            else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); placement.onCancel(); }
          }} /> }
      </div>
      </div>
      <figcaption className={loaded && editorZoom && zoom === "fit" && !placing && !appearance?.proposed && !bubbleFit.clipped && !bubbleFit.overlapsTarget ? "sr-only" : undefined}>{loaded ? editorZoom && zoom !== "fit" ? `Screenshot shown at ${zoom}% of its original pixel size${screen.crop ? " through the saved crop" : " without cropping"}.` : screen.crop ? "Saved crop fits the stage; original pixels and Overlay coordinates are retained." : publicMediaBase !== undefined ? null : "Screenshot fits the stage without cropping." : publicMediaBase !== undefined ? null : "Loading screenshot…"}
        {asset.mimeType === "image/gif" && (loaded || publicMediaBase === undefined) && " GIF shown as a still."}
        {loaded && screen.overlays.some(overlay=>overlay.type==="cta") && <span>CTA buttons fit this stage without changing their saved rectangles. {playback ? "Full labels and actions are below the screenshot." : "Full labels are retained in Overlay details."}</span>}
        {loaded && screen.overlays.some(overlay=>overlay.type==="text") && <span>Text notes fit this stage for readability without changing their saved rectangles. {playback ? "Full notes are below the screenshot." : "Scroll each caption to read its full body."}</span>}
        {loaded && selectedGuideId && !placing && <>
          {appearance?.proposed && <span role="status">Unsaved local appearance.</span>}
          {!reserveGuideFit && bubbleFit.adjusted && <span>{fitCopy.adjusted}</span>}
          {!reserveGuideFit && bubbleFit.clipped && <span>{fitCopy.clipped}</span>}
          {!reserveGuideFit && bubbleFit.overlapsTarget && <span>{fitCopy.overlapsTarget}</span>}
        </>}
        {publicGuideFitCaption}
        {placement && !ctaPlacement && !highlightPlacement && !textNotePlacement ? <span id="demo-guide-placement-help">{placement.help ?? "Click a point on the screenshot to open Guide settings. Arrow keys move the keyboard point 1%; Shift + Arrow moves 0.1%. Enter opens settings. Escape cancels placement."}</span>
          : position && !placing && <span id="demo-guide-stage-help">Drag a point and release to apply. Arrow keys move 1%; Shift + Arrow moves 0.1%. Escape cancels a drag.</span>}
      </figcaption>
    </>}
  </figure>;
}
