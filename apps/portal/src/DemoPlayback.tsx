import { DemoPlayerSize } from "./DemoPlayerSize";
import { intersectDemoCropRectangle } from "./demo-crop-presentation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Check, PanelBottomClose, PanelBottomOpen, SkipForward, X } from "lucide-react";
import { demoNavigation, resolveDemoGuideDestination, type DemoDraft, type DemoOverlay, type DemoTextNote } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, RefreshAnalyticsIcon } from "@ossie/ui/components/ossie-action-icons";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { DraftCoverImage } from "./DraftCoverImage";
import { DemoScreenStage, type DemoScreenMediaScope } from "./DemoScreenStage";
import { DemoPlaybackTextNotes } from "./DemoPlaybackTextNotes";
import { DemoGuideBody } from "./DemoGuideBody";
import { beginDemoPlayback, reconcileSavedDemoPlayback, transitionDemoPlayback, type DemoPlaybackAction } from "./demo-playback";
import { usePublicationAppearanceScope } from "./PublicationAppearanceScope";
import "./demo-private-preview.css";

type Props = DemoScreenMediaScope & {
  draft: DemoDraft;
  snapshotKey: string;
  verified: boolean;
  onClose: () => void;
  onFailure: (reason: unknown) => Promise<boolean>;
  historical?: boolean;
  onLibrary?: () => void;
  context?: "review" | "publication" | "public-link";
  closeLabel?: string;
  chrome?: "current" | "light" | "dark";
  onScreenReady?: (screenId: string | null) => void;
  onFinish?: (screenId: string, guideId: string) => void;
  onComplete?: (complete: boolean) => void;
  initialFocusPreventScroll?: boolean;
  initialNodeId?: string;
  focusedPreview?: boolean;
  hideIdentity?: boolean;
  navigationMetadata?: ReactNode;
};
/** A loaded canonical snapshot has an independent, read-only viewer journey. */
export function DemoPlayback(props: Props) {
  const scope = props.publicMediaBase ?? props.privatePreviewMediaBase ?? props.projectId;
  return <Playback key={`${scope}:${props.snapshotKey}`} {...props} />;
}
function Playback(props: Props) {
  const { draft, snapshotKey, verified, onClose, onFailure, historical = false, onLibrary, context, closeLabel, onScreenReady, onFinish } = props;
  const mediaScope: DemoScreenMediaScope = props.publicMediaBase !== undefined ? { publicMediaBase: props.publicMediaBase }
    : props.privatePreviewMediaBase !== undefined ? { privatePreviewMediaBase: props.privatePreviewMediaBase } : { projectId: props.projectId };
  const player = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(false);
  const initialNode = props.initialNodeId;
  const startChapter = initialNode ? draft.chapters.find(chapter => chapter.id === initialNode) : undefined;
  const startScreen = startChapter?.screens[0] ?? (initialNode ? draft.chapters.flatMap(chapter => chapter.screens)
    .find(screen => screen.id === initialNode || screen.overlays.some(overlay => overlay.id === initialNode)) : undefined);
  const startOverlay = startScreen?.overlays.find(overlay => overlay.id === initialNode);
  const navigated = useRef(false);
  const [result, setResult] = useState(() => startScreen
    ? { state: { screenId: startScreen.id, visited: [startScreen.id], complete: false } }
    : startChapter ? { state: { screenId: null, visited: [], complete: false } } : beginDemoPlayback(draft));
  // Reconcile before rendering children so refresh never mounts a false empty state.
  const [reviewSnapshot, setReviewSnapshot] = useState(draft);
  if (context === "review" && reviewSnapshot !== draft) {
    setReviewSnapshot(draft);
    setResult(reconcileSavedDemoPlayback(draft, result));
  }
  const [selectedGuide, setSelectedGuide] = useState<string | null>(startOverlay?.id ?? null);
  const [loadedScreen, setLoadedScreen] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [instructionsBelow, setInstructionsBelow] = useState(false);
  const [guideClipped, setGuideClipped] = useState(false);
  const [chapterOpen, setChapterOpen] = useState(false);
  const scope = usePublicationAppearanceScope();
  const readOnly = context !== undefined;
  const focusedPreview = !!props.focusedPreview && !historical;
  const sourceLabel = context === "publication" || context === "public-link" ? "Published copy" : context === "review" ? "Reviewed saved Demo" : historical ? "Historical Draft" : "Draft";
  const returnLabel = closeLabel ?? (historical ? "Back to saved change" : "Back to editor");
  const heading = useRef<HTMLHeadingElement>(null);
  const focusedInitially = useRef(false);
  const sequence = draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ chapter, screen })));
  // Reserve a steady height for the tallest visible crop. Each screen still
  // uses its own width, regardless of which screenshot came first.
  const stageAspect = sequence.reduce((aspect, { screen }) => {
    if ("cardKind" in screen) return Math.min(aspect, 1.6);
    const width = screen.width * (screen.crop?.width ?? 1);
    const height = screen.height * (screen.crop?.height ?? 1);
    return Math.min(aspect, Math.max(0.9, width / height));
  }, 2);
  const current = sequence.find(item => item.screen.id === result.state.screenId);
  const index = sequence.findIndex(item => item.screen.id === result.state.screenId);
  const overlays: DemoOverlay[] = current?.screen.overlays ?? [];
  const crop = current && !("cardKind" in current.screen) ? current.screen.crop : undefined;
  const actions = overlays.filter((item): item is Extract<DemoOverlay, {type:"guide"|"cta"}> => item.type === "guide" || item.type === "cta" && (!current || "cardKind" in current.screen || !!intersectDemoCropRectangle(item.rect,crop)));
  const skipOnly = focusedPreview && !actions.length && index >= 0 && index < sequence.length - 1;
  const guide = actions.find(item => item.id === selectedGuide) ?? actions[0];
  const pointOutsideCrop = guide?.type === "guide" && crop && (guide.point.x < crop.x || guide.point.y < crop.y || guide.point.x > crop.x + crop.width || guide.point.y > crop.y + crop.height);
  const destination = guide ? resolveDemoGuideDestination(draft, guide.id) : null;
  const showButtonLabel = focusedPreview && guide?.type === "cta" && destination?.status !== "stay";
  const finishLabels = [...new Set(actions
    .filter(action => resolveDemoGuideDestination(draft, action.id).status === "finish")
    .map(action => action.type === "cta" ? action.title : "Finish Demo"))];
  const publicFinishHint = context === "public-link"
    ? finishLabels.length
      ? `Choose ${new Intl.ListFormat("en", { type: "disjunction" }).format(finishLabels)} to complete this Demo.`
      : "Use a Finish action to complete this Demo."
    : null;
  const ready = verified && loadedScreen === current?.screen.id;
  useEffect(() => {
    onScreenReady?.(ready && !result.state.complete ? current?.screen.id ?? null : null);
  }, [ready, result.state.complete, current?.screen.id, onScreenReady]);
  useEffect(() => () => onScreenReady?.(null), [onScreenReady]);
  useEffect(() => {
    props.onComplete?.(result.state.complete);
  }, [result.state.complete, props.onComplete]);
  useEffect(() => () => props.onComplete?.(false), [props.onComplete]);
  useEffect(() => {
    if (!verified) {
      setGuideOpen(false);
      setChapterOpen(false);
      // A closed public player stays mounted to preserve the viewer's place.
      if (player.current?.closest("[hidden]") && document.fullscreenElement === player.current)
        void document.exitFullscreen().catch(() => {});
    } else if (player.current && document.activeElement === document.body) {
      // The initial heading may have been hidden while publication fonts loaded.
      heading.current?.focus({ preventScroll: true });
    }
  }, [verified]);
  useEffect(() => {
    setSelectedGuide(!navigated.current && result.state.screenId === startScreen?.id ? startOverlay?.id ?? null : null);
    setGuideClipped(false);
    setLoadedScreen(null);
    // Private editor entry already exposes its return header; initial title
    // focus must not scroll that header away. Journey changes still scroll.
    const focusOutsideReview = context === "review" && document.activeElement !== document.body && !player.current?.contains(document.activeElement);
    if (!focusOutsideReview) heading.current?.focus({ preventScroll: !focusedInitially.current && !!props.initialFocusPreventScroll });
    focusedInitially.current = true;
  }, [result.state.screenId, result.state.complete, startScreen?.id, startOverlay?.id]);
  async function closePlayer() {
    // The browser restores focus on fullscreen exit. Let that finish before
    // the parent focuses the closed screen or the editor.
    if (player.current && document.fullscreenElement === player.current) {
      await document.exitFullscreen().catch(() => {});
    }
    onClose();
  }
  function act(action: DemoPlaybackAction) {
    if (!verified) return;
    const next = transitionDemoPlayback(draft, result.state, action);
    if (next.state.screenId !== result.state.screenId || next.state.complete !== result.state.complete || action.type === "restart") {
      navigated.current = true;
      setSelectedGuide(null);
    }
    if (ready && !result.state.complete && next.state.complete && action.type === "guide" && current)
      onFinish?.(current.screen.id, action.guideId);
    // An outbound destination is always an explicit link; hotspot clicks never launch a window.
    setResult(next.externalUrl ? { state: next.state, error: "Use the external link below to open this destination in a new tab." } : next);
  }
  const chapterNavigation = <>
    <label htmlFor="demo-preview-chapter">{focusedPreview ? "Chapter" : "Chapter navigation"}</label><Select open={verified && !result.state.complete && chapterOpen} onOpenChange={setChapterOpen} items={draft.chapters.map(chapter => ({ value: chapter.id, label: `${chapter.title}${chapter.screens.length ? "" : " · Empty"}` }))} disabled={!verified || result.state.complete} value={current?.chapter.id ?? null} onValueChange={value => { if (value) act({ type: "chapter", chapterId: value }); }}>
        <SelectTrigger id="demo-preview-chapter"><SelectValue placeholder="Choose a Chapter" /></SelectTrigger><SelectContent portalContainer={focusedPreview ? player : undefined} {...scope} hidden={!verified}>{draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}{chapter.screens.length ? "" : " · Empty"}</SelectItem>)}</SelectContent>
      </Select>
  </>;
  const content = <>
    {(!focusedPreview || !props.hideIdentity) && <div className="demo-preview-title">{!historical && !props.hideIdentity && <div><h1 ref={focusedPreview ? undefined : heading} tabIndex={-1}>{draft.title}</h1><p>{draft.summary}</p></div>}
      {!focusedPreview && <span>{result.state.complete ? `Finish reached · ${sourceLabel}` : `Screen ${index >= 0 ? index + 1 : 0} of ${sequence.length} · ${sourceLabel}`}</span>}</div>}
    <DraftCoverImage cover={draft.cover} onMediaFailure={onFailure} mediaUrl={assetId => {
      const base = props.publicMediaBase !== undefined ? props.publicMediaBase
        : props.privatePreviewMediaBase !== undefined ? props.privatePreviewMediaBase : `/api/projects/${encodeURIComponent(props.projectId)}/media`;
      return `${base}/${encodeURIComponent(assetId)}/original`;
    }} />
    {focusedPreview && draft.chapters.length > 1 && !result.state.complete && <div className="demo-preview-chapter-navigation">{chapterNavigation}</div>}
    {result.error && <p className="form-error" role="alert">{result.error}</p>}
    {result.notice && <p role="status">{result.notice}</p>}
    {result.state.complete ? <div className="demo-preview-complete workspace-card">
      {readOnly && !focusedPreview && <EmptyStateIllustration kind="demos" />}
      <h2 ref={historical || focusedPreview || props.hideIdentity ? heading : undefined} tabIndex={historical || focusedPreview || props.hideIdentity ? -1 : undefined}>{focusedPreview ? "Demo complete" : "You reached Finish"}</h2><p className={focusedPreview ? "sr-only" : undefined}>{historical ? "This historical journey reached an explicit Finish action. Branches may skip Screens; this does not mean every Screen was visited." : context === "public-link" ? "You completed this Demo through a Finish action. Branches may skip Screens; this does not mean every Screen was visited." : "This private journey reached an explicit Finish action. Branches may skip Screens; this does not mean every Screen was visited."}</p>
      <p>{new Set(result.state.visited).size} of {sequence.length} screens visited</p>
      <div className="demo-preview-actions">{focusedPreview ? <><IconButton label="Restart Demo" disabled={!verified} onClick={() => act({ type: "restart" })}><RefreshAnalyticsIcon /></IconButton><IconButton label={returnLabel} variant="neutral" onClick={closePlayer}>{context === "public-link" ? <X /> : <BackActionIcon />}</IconButton></> : <><Button disabled={!verified} onClick={() => act({ type: "restart" })}>Restart Demo</Button><Button variant="neutral" onClick={closePlayer}>{returnLabel}</Button></>}</div>
    </div> : current ? <>
      <div className={focusedPreview ? "demo-preview-screen-heading" : undefined}>
        <h2 ref={historical || focusedPreview || props.hideIdentity ? heading : undefined} tabIndex={historical || focusedPreview || props.hideIdentity ? -1 : undefined} className={focusedPreview && "cardKind" in current.screen ? "sr-only" : "demo-preview-screen-title"}>{current.screen.title}</h2>
        {focusedPreview && <span>Screen {index + 1} of {sequence.length}</span>}
      </div>
      <div className={focusedPreview ? "demo-playback-stage" : undefined} style={focusedPreview ? { "--demo-playback-aspect": stageAspect } as CSSProperties : undefined}><DemoScreenStage onGuideFitChange={setGuideClipped} {...mediaScope} screen={current.screen} resetKey={`preview:${snapshotKey}`}
        selectedGuideId={verified ? guide?.id : null} positionDisabled={!ready || ("cardKind" in current.screen && destination?.status === "broken")} onFailure={onFailure}
        onReady={(id, loaded) => setLoadedScreen(loaded ? id : null)}
        playback={{ onSelect: id => { if (verified) setSelectedGuide(id); }, externalUrl: id => { const route = resolveDemoGuideDestination(draft, id); return route.status === "external" ? route.url! : null; }, onActivate: id => { if (verified) setSelectedGuide(id); if (ready && resolveDemoGuideDestination(draft, id).status !== "broken") act({ type: "guide", guideId: id }); } }} /></div>
      {(!('cardKind' in current.screen) || destination?.status === 'broken') && <div className={`demo-preview-instruction workspace-card${guideClipped || pointOutsideCrop || (instructionsBelow && guide?.type === "guide") ? " demo-preview-needs-fallback" : ""}${loadedScreen !== current.screen.id ? " demo-preview-media-unready" : ""}`}>
        {guide ? <>{!showButtonLabel && <div className="demo-preview-instruction-copy"><h3>{guide.title}</h3>{guide.type === "guide" && guide.body && <DemoGuideBody body={guide.body} />}</div>}
          {destination?.status === "external" ? <><p>External destination · Opens a new tab</p>{guide.type === "cta" && <p>Destination: {destination.url}</p>}{guide.type === "cta" ? <Button variant={guide.style === "neutral" ? "neutral" : "default"} disabled={!ready} nativeButton={false} render={<a href={ready ? destination.url! : undefined} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />} aria-label={guide.accessibleText}>{guide.title}<span className="sr-only"> · Opens a new tab</span></Button> : <a className="demo-preview-outbound" href={ready ? destination.url! : undefined} aria-disabled={!ready} target="_blank" rel="noopener noreferrer">{destination.url}</a>}</>
            : destination?.status === "stay" ? <p>Stay on this screen</p> : showButtonLabel && guide.type === "cta"
            ? <Button className="demo-preview-guide-action demo-preview-cta-action" aria-label={guide.accessibleText} variant={guide.style === "neutral" ? "neutral" : "default"}
                disabled={!ready || destination?.status === "broken"} onClick={() => act({ type: "guide", guideId: guide.id })}>
                {destination?.status === "finish" ? <Check aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}{guide.title}
              </Button>
            : focusedPreview ? <IconButton className="demo-preview-guide-action" label={destination?.status === "finish" ? "Finish Demo" : `Follow Guide: ${guide.accessibleText}`} disabled={!ready || destination?.status === "broken"} onClick={() => act({ type: "guide", guideId: guide.id })}><span className="demo-preview-next-icon"><BackActionIcon /></span></IconButton> : <Button disabled={!ready || destination?.status === "broken"} onClick={() => act({ type: "guide", guideId: guide.id })}>{guide.type === "cta" ? guide.title : destination?.status === "finish" ? "Finish Demo" : `Follow Guide: ${guide.accessibleText}`}</Button>}
          {destination?.status === "broken" && <p className="form-error" role="alert">This {guide.type === "cta" ? "CTA" : "Guide"} destination is unavailable ({destination.issue}). {readOnly ? "This saved copy is read-only. Browse another Screen or return to the review." : historical ? "This historical Draft is read-only; return to the saved change to inspect it." : "Return to the editor to repair it."}</p>}
          {actions.length > 1 && <><label htmlFor="demo-preview-guide">Instruction</label><Select open={verified && guideOpen} onOpenChange={setGuideOpen} disabled={!verified} items={actions.map((item, i) => ({ value: item.id, label: `${i + 1}. ${item.title}` }))} value={guide.id} onValueChange={value => { if (verified) setSelectedGuide(value); }}><SelectTrigger id="demo-preview-guide"><SelectValue /></SelectTrigger><SelectContent portalContainer={focusedPreview ? player : undefined} {...scope} hidden={!verified}>{actions.map((item, i) => <SelectItem key={item.id} value={item.id}>{i + 1}. {item.title}</SelectItem>)}</SelectContent></Select></>}
        </> : skipOnly ? null : <p className={focusedPreview ? "demo-preview-no-action" : undefined}>{focusedPreview ? "No action on this screen." : readOnly ? "This saved Screen has no navigation actions. Use Skip to browse the next Screen; this copy is read-only." : historical ? "This saved Screen has no navigation actions. Use Skip to inspect the next Screen; this historical Draft cannot be edited here." : "This Screen has no navigation actions. Use Skip to inspect the next Screen; add a Guide or CTA in the editor to define an action."}</p>}
      </div>}
      {!('cardKind' in current.screen) && <DemoPlaybackTextNotes key={current.screen.id} collapsed={focusedPreview} notes={overlays.filter((item): item is DemoTextNote => item.type === "text" && !!intersectDemoCropRectangle(item.rect,crop))} />}
      {historical && !('cardKind' in current.screen) && loadedScreen !== current.screen.id && onLibrary && <div className="content-note">
        <p>The recorded screenshot is not ready. Saved Screen and Guide values remain retained; this historical Draft is read-only.</p>
        <Button variant="neutral" disabled={!verified} onClick={onLibrary}>Open Project Media Library</Button>
      </div>}
    </> : <div className="collection-state"><EmptyStateIllustration kind="demos" /><h2 ref={historical || focusedPreview || props.hideIdentity ? heading : undefined} tabIndex={historical || focusedPreview || props.hideIdentity ? -1 : undefined}>{!navigated.current && startChapter ? startChapter.title : "No starting Screen"}</h2><p>{!navigated.current && startChapter ? "This saved Chapter has no Screen." : readOnly ? "The first Chapter in this saved copy has no Screen. Return to the review to inspect it." : historical ? "The first Chapter in this saved Draft has no Screen. This historical record is read-only." : "Add a Screen to the first Chapter to start this Demo."}</p></div>}
    <div className={`demo-preview-navigation${props.chrome ? " viewer-chrome" : ""}`} data-embed-chrome={props.chrome}>
      <div className="demo-preview-actions">{focusedPreview ? <IconButton label="Previous" variant="neutral" disabled={!verified || (!result.state.complete && result.state.visited.length < 2)} onClick={() => act({ type: "previous" })}><BackActionIcon /></IconButton> : <Button variant="neutral" disabled={!verified || (!result.state.complete && result.state.visited.length < 2)} onClick={() => act({ type: "previous" })}>Previous</Button>}
        {!result.state.complete && (skipOnly
          ? <Button disabled={!verified} onClick={() => act({ type: "skip" })}><SkipForward aria-hidden="true" />Skip Screen</Button>
          : focusedPreview ? <IconButton label="Skip Screen" variant="neutral" disabled={!verified || index < 0 || index >= sequence.length - 1} onClick={() => act({ type: "skip" })}><SkipForward /></IconButton>
          : <Button variant="neutral" disabled={!verified || index < 0 || index >= sequence.length - 1} onClick={() => act({ type: "skip" })}>Skip Screen</Button>)}</div>
      {focusedPreview && <DemoPlayerSize player={player} phone={phone}
        onPhone={!readOnly ? () => setPhone(value => !value) : undefined} />}
      {focusedPreview && !result.state.complete && guide?.type === "guide" && !phone && !pointOutsideCrop &&
        <IconButton className="demo-instruction-placement" disabled={!ready || guideClipped}
          label={instructionsBelow ? "Show instructions on screenshot" : "Move instructions below screenshot"}
          variant={instructionsBelow ? "default" : "neutral"} onClick={() => setInstructionsBelow(value => !value)}>
          {instructionsBelow ? <PanelBottomClose /> : <PanelBottomOpen />}
        </IconButton>}
      {props.navigationMetadata && <div className="demo-preview-navigation-metadata">{props.navigationMetadata}</div>}
      {!readOnly && !historical && !result.state.complete && index === sequence.length - 1 && index >= 0 && !demoNavigation(draft).reachableFinish && <p className="demo-preview-finish-note">Viewers can’t reach Finish from the first screen without skipping. Check the links in the editor.</p>}
      {!focusedPreview && chapterNavigation}{!(context === "public-link" && result.state.complete) && <p className={focusedPreview ? "sr-only" : undefined}>{publicFinishHint ?? (readOnly ? "Skip and Chapter navigation browse this saved copy. Only an explicit Finish action completes the journey." : "Skip and Chapter navigation browse Screens; they do not repair or validate Guide destinations.")}</p>}
    </div>
  </>;
  return focusedPreview ? <div ref={player} className="demo-preview-focused" data-phone={phone || undefined}
    onKeyDown={event => {
      if (!verified || event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
          (event.target as HTMLElement).closest("button, a, input, textarea, select, summary, .demo-guide-bubble, .demo-preview-text-notes, .demo-text-note-caption, [role=combobox], [role=listbox], [role=option], [contenteditable]")) return;
      if (event.key === "ArrowLeft" && (result.state.complete || result.state.visited.length > 1)) {
        event.preventDefault();
        act({ type: "previous" });
      }
      if (event.key === "ArrowRight" && ready && !result.state.complete) {
        if (actions.length === 1 && guide && !pointOutsideCrop && destination?.targetScreenId) {
          event.preventDefault();
          act({ type: "guide", guideId: guide.id });
        } else if (!actions.length && index < sequence.length - 1) {
          event.preventDefault();
          act({ type: "skip" });
        }
      }
    }}>{content}</div> : content;
}
