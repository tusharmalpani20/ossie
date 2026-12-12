import { defaultDemoCardPlacement } from "./demo-card-defaults";
import "./document-option-dialog.css";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, Check, Play, FilePenLine, Settings2, Undo2, Redo2, Trash2, X } from "lucide-react";
import { PreviewActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { DemoEditorContents } from "./DemoEditorContents";
import { DemoDraftLabelFields } from "./DemoDraftLabelFields";
import { useDemoThumbnailMove } from "./useDemoThumbnailMove";
import { DemoScreenNavigator } from "./DemoScreenNavigator";
import { DocumentEditorPeople } from './DocumentEditorPresence';
import { overlappingDemoCtas } from "./demo-cta-overlap";
import { preserveDraftHistoryFocus } from "./draft-history-focus";
import { demoEditorActionPending, demoEditorStatus, DemoEditorOperationStatus } from "./DemoEditorOperationStatus";
import { useDemoCropOwner } from "./useDemoCropOwner";
import { DemoCropSurface } from "./DemoCropSurface";
import { DraftEditorHeader } from "./DraftEditorHeader";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { DemoOutline } from "./DemoOutline";
import { DemoEditorTools } from "./DemoEditorTools";
import { DraftEditorInspector } from "./DraftEditorInspector";
import { DraftCaptureBatchHistoryStatus } from "./DraftCaptureBatchHistoryStatus";
import { DraftCoverEditor } from "./DraftCoverEditor";
import { useDraftCover } from "./useDraftCover";
import { useDraftMediaFailure } from "./useDraftMediaFailure";
import { DemoTextNoteSaveDialog } from "./DemoTextNoteSaveDialog";
import { DemoTextNoteInsertDialog } from "./DemoTextNoteInsertDialog";
import { DemoTextNoteDeleteDialog } from "./DemoTextNoteDeleteDialog";
import { DemoOverlayContentFields } from "./DemoOverlayContentFields";
import { DemoCardBodyEditor } from "./DemoCardBodyEditor";
import type { DemoScreenChoice } from "./DemoScreenTypeDialog";
import { DemoScreenInsertionDialogs } from "./DemoScreenInsertionDialogs";
import { useDemoCaptureHandoff } from "./useDemoCaptureHandoff";
import { DemoHighlightSaveDialog } from "./DemoHighlightSaveDialog";
import { DemoHighlightInsertDialog } from "./DemoHighlightInsertDialog";
import { DemoHighlightDeleteDialog } from "./DemoHighlightDeleteDialog";
import { DemoCtaSaveDialog } from "./DemoCtaSaveDialog";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { DemoScreenReplaceDialog } from "./DemoScreenReplaceDialog";
import { DemoGuideInsertDialog } from "./DemoGuideInsertDialog";
import { DemoCtaInsertDialog } from "./DemoCtaInsertDialog";
import { DemoCtaDeleteDialog } from "./DemoCtaDeleteDialog";
import { DemoCtaPlacementPanel } from "./DemoCtaPlacementPanel";
import { DemoGuideDeleteDialog } from "./DemoGuideDeleteDialog";
import type { GuidePoint } from "./demo-guide-position";
import { DemoGuideDestinationFields } from "./DemoGuideDestinationFields";
import { DemoGuideDestinationOwner } from "./DemoGuideDestinationOwner";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import type { DemoScreenshotScreen, DemoCtaRect, DemoChapterPlacement, DemoScreenPlacement, DemoPublicationReviewIssue } from "@ossie/shared";
import { demoPublicationRepairTarget } from "./demo-publication-repair-focus";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import type { ContentReceipt } from "./content-types";
import { groups, type Field } from "./draft-editor-fields";
import { labelKey, useDraftCollaboration } from "./useDraftCollaboration";
import { beforeNavigateEvent, useBrowserLocation, type NavigationRequest } from "./navigation";
import { DemoScreenStage } from "./DemoScreenStage";
import { useDemoGuideAppearance } from "./useDemoGuideAppearance";
import { DemoGuideAppearanceFields } from "./DemoGuideAppearanceFields";
import { useDemoGuidePosition } from "./useDemoGuidePosition";
import { useDemoGuidePointRepair } from "./useDemoGuidePointRepair";
import { useDemoRectangleSave } from "./useDemoRectangleSave";
import { DemoScreenMoveDialog } from "./DemoScreenMoveDialog";
import { DemoScreenDuplicateDialog } from "./DemoScreenDuplicateDialog";
import { DemoScreenDeleteDialog } from "./DemoScreenDeleteDialog";
import { DemoChapterDeleteDialog } from "./DemoChapterDeleteDialog";
import { demoChapterDeletionSelection } from "./demo-chapter-deletion-selection";
import { demoDeletionSelection } from "./demo-deletion-selection";
import { DemoChapterMoveDialog } from "./DemoChapterMoveDialog";
import { DemoPrivatePreview } from "./DemoPrivatePreview";
import { useDemoPreview } from "./useDemoPreview";
import { isDemoPreviewTransition } from "./demo-preview-route";
import { DemoChapterInsertDialog } from "./DemoChapterInsertDialog";
import { useDemoPublicationFlow } from "./useDemoPublicationFlow";
import { DraftActionsMenu } from "./DraftActionsMenu";
import { DemoStageActionsMenu } from "./DemoStageActionsMenu";
import "./draft-editor.css";
import "./demo-draft-editor.css";

export function DemoDraftEditor({ receipt, actorUserId, onBack, onAccessLost, onHistory, onDelete, onDuplicate, lifecycleOpen = false }: {
  receipt: ContentReceipt;
  actorUserId: string;
  onBack: () => void;
  onAccessLost: () => void;
  onHistory?: () => void;
  onDelete?: (invoker: HTMLButtonElement) => void;
  onDuplicate?: (invoker: HTMLButtonElement) => void;
  lifecycleOpen?: boolean;
}) {
  const [compactCanvas, setCompactCanvas] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 640px)");
    const change = () => setCompactCanvas(media.matches);
    media.addEventListener("change", change); return () => media.removeEventListener("change", change);
  }, []);
  const collaboration = useDraftCollaboration(receipt, onAccessLost, actorUserId);
  const mediaFailure = useDraftMediaFailure({ actorUserId, content: receipt.content, onAccessLost });
  const cover = useDraftCover(collaboration, { scopeKey: `${actorUserId}:${receipt.content.projectId}` });
  const acceptedRoute = useBrowserLocation();
  const crop = useDemoCropOwner(collaboration,actorUserId,acceptedRoute,onAccessLost);
  const cropInvoker = useRef<HTMLElement|null>(null);
  const acceptedRouteRef = useRef(acceptedRoute);
  acceptedRouteRef.current = acceptedRoute;
  const lifecycleOpenRef = useRef(lifecycleOpen);
  lifecycleOpenRef.current = lifecycleOpen;
  const [previewGenerationChanged, setPreviewGenerationChanged] = useState(false);
  const [guidePlacement, setGuidePlacement] = useState<{ screenId: string; point: GuidePoint } | null>(null);
  const [guideReview, setGuideReview] = useState(false);
  const [proposedGuideTitle, setProposedGuideTitle] = useState("");
  const [ctaPlacement, setCtaPlacement] = useState<{screenId:string;rect:DemoCtaRect}|null>(null);
  const [ctaReview, setCtaReview] = useState(false);
  const [ctaSettings, setCtaSettings] = useState<{ctaId:string;screenId:string;rect:DemoCtaRect}|null>(null);
  const [ctaSettingsReview, setCtaSettingsReview] = useState(false);
  const editCtaTrigger = useRef<HTMLButtonElement>(null);
  const positionInvoker = useRef<{scope:string;element:HTMLElement|null}|null>(null);
  const [deletingCta, setDeletingCta] = useState<string|null>(null);
  const [notePlacement, setNotePlacement] = useState<{screenId:string;rect:DemoCtaRect}|null>(null);
  const [noteReview, setNoteReview] = useState(false);
  const [noteSettings, setNoteSettings] = useState<{noteId:string;screenId:string;rect:DemoCtaRect}|null>(null);
  const [noteSettingsReview, setNoteSettingsReview] = useState(false);
  const editNoteTrigger = useRef<HTMLButtonElement>(null);
  const [deletingNote, setDeletingNote] = useState<string|null>(null);
  const addNoteTrigger = useRef<HTMLButtonElement>(null);
  const ownNotes = useRef(new Map<string,string>());
  const [highlightPlacement, setHighlightPlacement] = useState<{screenId:string;rect:DemoCtaRect}|null>(null);
  const [highlightReview, setHighlightReview] = useState(false);
  const [highlightSettings, setHighlightSettings] = useState<{highlightId:string;screenId:string;rect:DemoCtaRect}|null>(null);
  const [highlightSettingsReview, setHighlightSettingsReview] = useState(false);
  const [deletingHighlight, setDeletingHighlight] = useState<string|null>(null);
  const addHighlightTrigger = useRef<HTMLButtonElement>(null), editHighlightTrigger = useRef<HTMLButtonElement>(null);
  const ownHighlights = useRef(new Map<string,string>());
  const [noteImageRetry, setNoteImageRetry] = useState(0);
  const [loadedScreen, setLoadedScreen] = useState<string | null>(null);
  const addGuideTrigger = useRef<HTMLButtonElement>(null);
  const addCtaTrigger = useRef<HTMLButtonElement>(null);
  const ownCtas = useRef(new Map<string,string>());
  const ownGuides = useRef(new Map<string, string>());
  const [appearanceDirty, setAppearanceDirty] = useState(false);
  const [overlayGesture, setOverlayGesture] = useState(false);
  const [destinationDirty, setDestinationDirty] = useState(false);
  const [selected, setSelected] = useState(() => receipt.draft.kind === "demo"
    ? receipt.draft.chapters[0]?.screens[0]?.id ?? receipt.draft.chapters[0]?.id ?? "draft" : "draft");
  const settingsSelection = useRef<string | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const outlineTrigger = useRef<HTMLButtonElement>(null);
  const outlineSelection = useRef(false);
  const insertionInvoker = useRef<{ scope: string; element: HTMLElement | null; picker: boolean } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorInteraction, setInspectorInteraction] = useState<{ scope: string; id: string | undefined; busy: boolean } | null>(null);
  const inspectorTrigger = useRef<HTMLButtonElement>(null);
  const titleFocusScope = useRef<string | null>(null);
  const repairFocus = useRef<{ scope: string; issue: DemoPublicationReviewIssue } | null>(null);
  const [proposals, setProposals] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNoticeState] = useState("");
  const [historyNotice, setHistoryNotice] = useState("");
  function setNotice(message: string) { setHistoryNotice(""); setNoticeState(message); }
  const [discard, setDiscard] = useState(false);
  const [placement, setPlacement] = useState<DemoScreenPlacement | null>(null);
  const [screenChoice, setScreenChoice] = useState<DemoScreenChoice|null>(null);
  const [chapterPlacement, setChapterPlacement] = useState<DemoChapterPlacement | null>(null);
  const [movingScreen, setMovingScreen] = useState<string | null>(null);
  const [movingChapter, setMovingChapter] = useState<string | null>(null);
  const [replacingScreen, setReplacingScreen] = useState<string | null>(null);
  const [duplicatingScreen, setDuplicatingScreen] = useState<string | null>(null);
  const [deletingScreen, setDeletingScreen] = useState<string | null>(null);
  const [deletingChapter, setDeletingChapter] = useState<string | null>(null);
  const [deletingGuide, setDeletingGuide] = useState<string | null>(null);
  const focusDeleted = useRef(false);
  const [historyDirection, setHistoryDirection] = useState<"undo" | "redo">("undo");
  const heading = useRef<HTMLHeadingElement>(null);
  const historyHelpId = useId();
  const focusInserted = useRef<{ id: string; type: "screen" | "chapter" | "guide" | "cta" | "highlight" | "text-note" } | null>(null);
  const rectangleSave = useDemoRectangleSave({ collaboration, scopeKey: `${actorUserId}:${receipt.content.id}:${receipt.content.generation}` });
  const operationPending = demoEditorActionPending(collaboration,lifecycleOpen);
  const moving = operationPending || !!crop.view || rectangleSave.busy;
  const unresolved = cover.pending || moving || collaboration.stale || collaboration.pending > 0 || collaboration.invalidLabels || Object.keys(proposals).length > 0;
  const guarded = useRef(unresolved);
  guarded.current = unresolved;
  useEffect(() => {
    heading.current?.focus();
    const guard = (event: Event) => {
      if (lifecycleOpenRef.current) return;
      collaboration.boundary();
      if (!cover.hasProposals() && !crop.owner.snapshot() && isDemoPreviewTransition(acceptedRouteRef.current, (event as NavigationRequest).detail.destination, receipt.content.id)) return;
      if (guarded.current || cover.hasProposals() || collaboration.hasUnconfirmedChanges()) {
        event.preventDefault();
        setNotice("Your changes are not confirmed. Correct incomplete labels and reconnect before leaving.");
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (lifecycleOpenRef.current) return;
      if (guarded.current || cover.hasProposals() || collaboration.hasUnconfirmedChanges()) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => { window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener("beforeunload", unload); };
  }, []);
  const draft = collaboration.draft?.kind === "demo" ? collaboration.draft : null;
  const all = draft ? groups(draft) : [];
  const active = all.find(group => group.id === selected) ?? all[0];
  useEffect(() => {
    if (active && selected !== active.id) setSelected(active.id);
  }, [active?.id, selected]);
  const canvasSelection = active?.id === 'draft' ? settingsSelection.current : active?.id;
  const chapter = draft?.chapters.find(chapter => chapter.id === canvasSelection || chapter.screens.some(screen => screen.id === canvasSelection || screen.overlays.some(guide => guide.id === canvasSelection))) ?? draft?.chapters[0];
  const screen = chapter?.screens.find(screen => screen.id === canvasSelection || screen.overlays.some(guide => guide.id === canvasSelection));
  const overlay = screen?.overlays.find(overlay => overlay.id === active?.id) ?? null;
  const guide = overlay?.type === "guide" ? overlay : null;
  const cta = overlay?.type === "cta" ? overlay : null;
  const highlight = overlay?.type === "highlight" ? overlay : null;
  const textNote = overlay?.type === "text" ? overlay : null;
  const cardBody = screen && 'cardKind' in screen ? collaboration.bodyBinding(screen.id) : null;
  const inspectorScope = `${actorUserId}:${receipt.content.projectId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`;
  const guidePosition = useDemoGuidePosition({ guideId: guide?.id ?? null, generation: receipt.content.generation,
    disabled: moving || collaboration.stale || destinationDirty || appearanceDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings), review: collaboration.getGuidePointReview, apply: collaboration.applyGuidePoint, select: setSelected });
  const guideAppearance = useDemoGuideAppearance({ guideId:guide?.id??null,generation:receipt.content.generation,connected:collaboration.connected&&collaboration.synced,disabled:moving||collaboration.stale||guidePosition.dirty||destinationDirty||(!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings),savedAppearance:guide?.appearance??{placement:"auto",pointerVisible:true},review:collaboration.getGuideAppearanceReview,apply:collaboration.applyGuideAppearance });
  useEffect(()=>setAppearanceDirty(guideAppearance.dirty),[guideAppearance.dirty]);
  const guideRepair = useDemoGuidePointRepair({ scope: inspectorScope, guideId: guide?.id ?? null, screen: screen && !("cardKind" in screen) ? screen : null,
    disabled: moving || unresolved || collaboration.stale || destinationDirty || appearanceDirty || guidePosition.dirty || !collaboration.connected || !collaboration.synced,
    review: collaboration.getGuidePointReview, apply: collaboration.applyGuidePoint, boundary: collaboration.boundary, onOpenChange: setInspectorOpen });
  guarded.current = guideRepair.active || unresolved || overlayGesture || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings);
  useEffect(() => {
    if (guidePlacement && !guideReview && (active?.id !== guidePlacement.screenId || collaboration.stale)) setGuidePlacement(null);
  }, [active?.id, collaboration.stale, guidePlacement, guideReview]);
  useEffect(() => {
    if (ctaPlacement && !ctaReview && (active?.id !== ctaPlacement.screenId || collaboration.stale)) setCtaPlacement(null);
    if (collaboration.stale && !collaboration.demoCta.unknown && !collaboration.demoCta.pending) { setCtaPlacement(null); setCtaReview(false); }
  }, [active?.id, collaboration.stale, collaboration.demoCta.unknown, collaboration.demoCta.pending, ctaPlacement, ctaReview]);
  useEffect(() => {
    if (ctaSettings && !ctaSettingsReview && (active?.id !== ctaSettings.ctaId || collaboration.stale)) setCtaSettings(null);
    if (collaboration.stale && !collaboration.demoCtaSave.pending && !collaboration.demoCtaSave.unknown) { setCtaSettings(null); setCtaSettingsReview(false); }
  }, [active?.id, collaboration.stale, collaboration.demoCtaSave.pending, collaboration.demoCtaSave.unknown, ctaSettings, ctaSettingsReview]);
  useEffect(() => {
    if (highlightPlacement && !highlightReview && (active?.id !== highlightPlacement.screenId || collaboration.stale)) setHighlightPlacement(null);
    if (collaboration.stale && !collaboration.demoHighlight.unknown && !collaboration.demoHighlight.pending) { setHighlightPlacement(null); setHighlightReview(false); }
  }, [active?.id, collaboration.stale, collaboration.demoHighlight.unknown, collaboration.demoHighlight.pending, highlightPlacement, highlightReview]);
  useEffect(() => {
    if (highlightSettings && !highlightSettingsReview && (active?.id !== highlightSettings.highlightId || collaboration.stale)) setHighlightSettings(null);
    if (collaboration.stale && !collaboration.demoHighlightSave.pending && !collaboration.demoHighlightSave.unknown) { setHighlightSettings(null); setHighlightSettingsReview(false); }
  }, [active?.id, collaboration.stale, collaboration.demoHighlightSave.pending, collaboration.demoHighlightSave.unknown, highlightSettings, highlightSettingsReview]);
  useEffect(() => {
    // Keep the rectangle and any typed review Name reachable until explicit Cancel.
    if (notePlacement && !noteReview && (active?.id !== notePlacement.screenId || collaboration.stale)) setNoteReview(true);
  }, [active?.id, collaboration.stale, notePlacement, noteReview]);
  useEffect(() => {
    // A peer deletion or generation replacement must leave the unsent rectangle
    // reachable for explicit Cancel; it cannot authorize saving into another source.
    if (noteSettings && !noteSettingsReview && (active?.id !== noteSettings.noteId || collaboration.stale)) setNoteSettingsReview(true);
  }, [active?.id, collaboration.stale, noteSettings, noteSettingsReview]);
  const orderedScreens = draft?.chapters.flatMap(chapter => chapter.screens) ?? [];
  const firstCapture = orderedScreens.find(candidate => !("cardKind" in candidate));
  const cardStageAspect = firstCapture && "width" in firstCapture ? firstCapture.width / firstCapture.height : 16 / 10;
  const outlineScope = JSON.stringify([actorUserId, receipt.content.id, receipt.content.generation]);
  useEffect(() => {
    if (focusDeleted.current && !deletingScreen && !deletingChapter && !deletingGuide && !deletingCta && !deletingHighlight && !deletingNote && !replacingScreen) {
      document.getElementById("demo-selected-heading")?.focus();
      focusDeleted.current = false;
    }
  }, [draft, active?.id, deletingScreen, deletingChapter, deletingGuide, deletingCta, deletingHighlight, deletingNote, replacingScreen]);
  function edit(field: Field, value: string) {
    if (lifecycleOpen || capture.isOpen) return;
    setNotice("");
    const key = labelKey(field.path);
    setProposals(previous => ({ ...previous, [key]: value }));
    try {
      if (!collaboration.edit(field.path, value)) {
        setErrors(previous => ({ ...previous, [key]: "Editing is temporarily unavailable. Your proposal remains here." }));
        return;
      }
      setProposals(previous => { const next = { ...previous }; delete next[key]; return next; });
      setErrors(previous => { const next = { ...previous }; delete next[key]; return next; });
    } catch {
      const message = field.path.type === "guide" && field.path.field === "body"
        ? `Use plain text without unsupported characters, up to ${field.maximum.toLocaleString("en")} characters.`
        : `${field.label} ${field.optional ? `must contain no more than ${field.maximum} characters.` : `requires 1–${field.maximum} characters and cannot be blank.`}`;
      setErrors(previous => ({ ...previous, [key]: message }));
    }
  }
  const insertionBaseDisabled = guideRepair.active || overlayGesture || (!!ctaSettings || !!highlightSettings || !!noteSettings) || unresolved || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !collaboration.connected || !collaboration.synced;
  const insertionDisabled = insertionBaseDisabled || !!guidePlacement || !!highlightPlacement || !!notePlacement || !!ctaPlacement;
  const pickingTool = guidePlacement && !guideReview ? 'guide' : highlightPlacement && !highlightReview ? 'highlight' : notePlacement && !noteReview ? 'text' : ctaPlacement && !ctaReview ? 'cta' : null;
  const switchingPlacement = !!pickingTool && !insertionBaseDisabled && !moving && !collaboration.stale && !lifecycleOpen;
  function openDemoSettings() {
    if (selected !== 'draft') settingsSelection.current = selected;
    titleFocusScope.current = inspectorScope; collaboration.boundary(); setSelected('draft'); setInspectorOpen(true);
  }
  const [previewStart, setPreviewStart] = useState<string>();
  const preview = useDemoPreview({ receipt, eligible: !insertionDisabled && !collaboration.error,
    canEnter: () => !cover.hasProposals() && !guarded.current && !collaboration.hasUnconfirmedChanges(),
    onDenied: onAccessLost, onGenerationChanged: () => { setPreviewGenerationChanged(true); collaboration.retry(); }, boundary: collaboration.boundary });
  const publication = useDemoPublicationFlow({ actorUserId, contentId: receipt.content.id, projectId: receipt.content.projectId,
    generation: receipt.content.generation, draft, connected: collaboration.connected && collaboration.synced,
    // Publication's own pending/unknown state must not invalidate its frozen source.
    savedSafe: () => !cover.hasProposals() && !guarded.current && !collaboration.hasUnconfirmedChanges() && collaboration.synced && !collaboration.error,
    currentDraft: collaboration.currentDraft, onAccessLost, onSelect: setSelected,
    onRepairFocus: issue => {
      if (issue.location.field === "image" || issue.location.field === "crop") return false;
      repairFocus.current = { scope: inspectorScope, issue }; return true;
    },
    boundary: collaboration.boundary, onNotice: setNotice });
  // The owning Add Screen chooser is permitted; every other proposal still fences preparation.
  const capture = useDemoCaptureHandoff({ scope: { origin: window.location.origin, projectId: receipt.content.projectId, contentId: receipt.content.id, generation: receipt.content.generation }, scopeKey: inspectorScope, draft,
    allowed: collaboration.sourceReady && !publication.blocked && !publication.overlayOpen && !preview.requested && !previewGenerationChanged && !insertionDisabled && !collaboration.error && !cover.hasProposals() && !lifecycleOpen && !outlineOpen && !discard && !guideReview && !chapterPlacement && !movingScreen && !movingChapter && !replacingScreen && !duplicatingScreen && !deletingScreen && !deletingChapter && !deletingGuide && !ctaReview && !ctaSettingsReview && !deletingCta && !highlightReview && !highlightSettingsReview && !deletingHighlight && !noteReview && !noteSettingsReview && !deletingNote,
    canPrepare: () => collaboration.sourceReady && !cover.hasProposals() && !collaboration.hasUnconfirmedChanges() && collaboration.connected && collaboration.synced,
    boundary: collaboration.boundary, onAccessLost });
  guarded.current = guarded.current || capture.isOpen;
  const stagedDialogOpen = guideRepair.active || capture.isOpen || outlineOpen || discard || guideReview || !!placement || !!chapterPlacement
    || !!movingScreen || !!movingChapter || !!replacingScreen || !!duplicatingScreen
    || !!deletingScreen || !!deletingChapter || !!deletingGuide || ctaReview || ctaSettingsReview || !!deletingCta || highlightReview || highlightSettingsReview || !!deletingHighlight || noteReview || noteSettingsReview || !!deletingNote;
  const guideBodyPreparing = () => active?.fields.some(field => field.path.type === "guide"
    && field.path.field === "body" && collaboration.getLabelValue(field.path) === null) ?? false;
  // An ordering review stays usable while open; other staged work still fences it.
  const orderingUnavailable = capture.isOpen || !draft || insertionDisabled || guideBodyPreparing() || !!collaboration.error
    || publication.blocked || publication.overlayOpen || preview.requested || previewGenerationChanged
    || outlineOpen || discard || guideReview || !!placement || !!chapterPlacement
    || !!replacingScreen || !!duplicatingScreen || !!deletingScreen || !!deletingChapter || !!deletingGuide || ctaReview || ctaSettingsReview || !!deletingCta || highlightReview || highlightSettingsReview || !!deletingHighlight || noteReview || noteSettingsReview || !!deletingNote;
  const orderingReady = useRef(false); orderingReady.current = !orderingUnavailable;
  function beginOrdering() {
    collaboration.boundary();
    return !cover.hasProposals() && orderingReady.current && !collaboration.hasUnconfirmedChanges();
  }
  const thumbnailMove = useDemoThumbnailMove({ collaboration, scopeKey: inspectorScope, disabled: orderingUnavailable, begin: beginOrdering,
    confirmed: (id, feedback) => { setSelected(id); setNotice(""); setHistoryNotice(feedback); } });
  const deleteDisabled = !draft || insertionDisabled || guideBodyPreparing() || !!collaboration.error || publication.blocked
    || publication.overlayOpen || preview.requested || previewGenerationChanged || stagedDialogOpen;
  const historyDisabled = guideRepair.active || overlayGesture || capture.isOpen || unresolved || publication.blocked || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings;
  const duplicateDisabled = deleteDisabled || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings);
  const renameDisabled = guideRepair.active || !draft || moving || collaboration.stale || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings;
  const positionFocusScope = useRef<string|null>(inspectorScope);
  positionFocusScope.current = inspectorScope;
  useLayoutEffect(() => {
    positionFocusScope.current = inspectorScope;
    return () => { positionFocusScope.current = null; };
  }, [inspectorScope]);
  const onInspectorInteraction = useCallback((busy: boolean) => {
    setInspectorInteraction({ scope: inspectorScope, id: active?.id, busy });
  }, [inspectorScope, active?.id]);
  const inspectorSuspended = guideRepair.active || stagedDialogOpen || publication.overlayOpen || lifecycleOpen || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings || !!crop.view || preview.requested;
  // Reopen the same proposal owner; an active point drag still fences settings.
  const guideSettingsDisabled = guideRepair.active || overlayGesture || unresolved || (guidePosition.dirty && !guidePosition.fields) || moving || collaboration.stale || capture.isOpen || lifecycleOpen || !collaboration.connected || !collaboration.synced || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings;
  useEffect(() => {
    if (titleFocusScope.current !== inspectorScope || inspectorSuspended) titleFocusScope.current = null;
    if (repairFocus.current?.scope !== inspectorScope) repairFocus.current = null;
    if (inspectorSuspended) setInspectorOpen(false);
  }, [inspectorScope, inspectorSuspended]);
  function createdDetailsField() {
    const inserted = focusInserted.current;
    if (!inserted || active?.id !== inserted.id) return null;
    return document.getElementById(inserted.type === "highlight" ? `demo-edit-highlight-${inserted.id}` : `demo-label-${inserted.type}-${inserted.id}-title`);
  }
  useEffect(() => {
    if (inspectorSuspended) return;
    if (repairFocus.current?.scope === inspectorScope) {
      if (screen && "cardKind" in screen && active?.id === screen.id) { demoPublicationRepairTarget(repairFocus.current.issue)?.focus(); repairFocus.current = null; setInspectorOpen(false); }
      else setInspectorOpen(true);
      return;
    }
    if (!focusInserted.current || active?.id !== focusInserted.current.id) return;
    if (["cta", "text-note", "highlight"].includes(focusInserted.current.type)) {
      if (insertionDisabled || loadedScreen !== screen?.id) return;
      const id = focusInserted.current.id; focusInserted.current = null; inspectOverlay(id); return;
    }
    if (focusInserted.current.type === "screen" && screen && !("cardKind" in screen)) {
      focusInserted.current = null;
      document.getElementById("demo-selected-heading")?.focus({ preventScroll: true });
      return;
    }
    // A closed retained sheet contains hidden fields. Open it first and consume
    // creation focus only at the mounted Dialog boundary.
    if (!guide && !(screen && "cardKind" in screen && active?.id === screen.id)) { setInspectorOpen(true); return; }
    const field = createdDetailsField();
    if (field) { field.focus(); focusInserted.current = null; }
  }, [draft, active?.id, inspectorSuspended, inspectorScope, insertionDisabled, loadedScreen]);
  function selectItem(id: string) {
    outlineSelection.current = true;
    if (id === 'draft') { openDemoSettings(); setOutlineOpen(false); return; }
    collaboration.boundary(); setSelected(id); setOutlineOpen(false);
    titleFocusScope.current = null; setInspectorOpen(false);
  }
  function selectDetails(id: string, rename = false) {
    selectItem(id);
    if (draft?.chapters.some(item => item.screens.some(candidate => candidate.id === id && "cardKind" in candidate))) {
      requestAnimationFrame(() => {
        if (positionFocusScope.current !== inspectorScope) return;
        const input = document.getElementById(`demo-label-screen-${id}-title`);
        input?.focus();
        if (rename && input instanceof HTMLInputElement) input.select();
      });
      return;
    }
    if (rename) titleFocusScope.current = inspectorScope;
    setInspectorOpen(true);
  }
  function inspectorInitialFocus() {
    if (!inspectorOpen || inspectorSuspended) return null;
    const repair = repairFocus.current; repairFocus.current = null;
    if (repair?.scope === inspectorScope && !inspectorSuspended) {
      const target = demoPublicationRepairTarget(repair.issue);
      // Repair shortcuts must reveal advanced controls before moving focus.
      const details = target?.closest("details"); if (details) details.open = true;
      if (repair.issue.location.field === "point") target?.scrollIntoView({ block: "center" });
      return target;
    }
    const created = createdDetailsField();
    if (created && !inspectorSuspended) { focusInserted.current = null; return created; }
    const requested = titleFocusScope.current; titleFocusScope.current = null;
    if (requested !== inspectorScope || renameDisabled || inspectorSuspended) return null;
    const input = document.getElementById(active?.id === 'draft' ? "demo-label-draft--title"
      : `demo-label-${active?.id === chapter?.id ? "chapter" : "screen"}-${active?.id}-title`);
    if (input instanceof HTMLInputElement) requestAnimationFrame(() => { if (document.activeElement === input) input.select(); });
    return input instanceof HTMLInputElement && !input.disabled ? input : null;
  }
  function readyToDelete() {
    // Flushing collaboration must not discard any direct Guide or staged proposal.
    return !cover.hasProposals() && !deleteDisabled && !lifecycleOpen && !guidePosition.dirty && !guideAppearance.dirty
      && !destinationDirty && !guidePlacement && !ctaPlacement && !ctaSettings && !highlightPlacement && !highlightSettings && !notePlacement && !noteSettings && collaboration.connected && collaboration.synced
      && !guideBodyPreparing() && !collaboration.hasUnconfirmedChanges();
  }
  const previewWasOpen = useRef(preview.requested);
  useEffect(() => {
    if (previewWasOpen.current && !preview.requested) {
      window.requestAnimationFrame(() => document.getElementById("demo-selected-heading")?.focus());
    }
    previewWasOpen.current = preview.requested;
  }, [preview.requested]);
  function cancelGuidePlacement() {
    setGuidePlacement(null); setGuideReview(false);
    requestAnimationFrame(() => {
      const target = addGuideTrigger.current;
      if (target?.isConnected && !target.disabled) target.focus();
      else document.getElementById("demo-selected-heading")?.focus();
    });
  }
  function openOverlayPlacement(tool: 'guide' | 'highlight' | 'text' | 'cta') {
    if (!screen || 'cardKind' in screen || capture.isOpen || moving || collaboration.stale || (insertionDisabled && !switchingPlacement) || loadedScreen !== screen.id) return;
    if (pickingTool === tool) { ({guide:cancelGuidePlacement,highlight:cancelHighlightPlacement,text:cancelNotePlacement,cta:cancelCtaPlacement})[tool](); return; }
    collaboration.boundary(); setNotice(''); setSelected(screen.id);
    setGuidePlacement(null); setHighlightPlacement(null); setNotePlacement(null); setCtaPlacement(null);
    setGuideReview(false); setHighlightReview(false); setNoteReview(false); setCtaReview(false);
    if (tool === 'guide') { collaboration.dismissDemoGuide(); setProposedGuideTitle(''); setGuidePlacement({screenId:screen.id,point:screen.crop?{x:screen.crop.x+screen.crop.width/2,y:screen.crop.y+screen.crop.height/2}:{x:.5,y:.5}}); }
    else if (tool === 'highlight') { collaboration.dismissDemoHighlight(); setHighlightPlacement({screenId:screen.id,rect:{x:.3,y:.3,width:.3,height:.2}}); }
    else if (tool === 'text') { collaboration.dismissDemoTextNote(); setNotePlacement({screenId:screen.id,rect:{x:.3,y:.3,width:.4,height:.3}}); }
    else { collaboration.dismissDemoCta(); setCtaPlacement({screenId:screen.id,rect:{x:.4,y:.6,width:.25,height:.12}}); }
  }
  function openGuideDeletion() {
    if (!guide || insertionDisabled) return;
    collaboration.boundary(); collaboration.dismissDemoGuide(); setNotice(""); setDeletingGuide(guide.id);
  }
  function cancelCtaPlacement() {
    setCtaPlacement(null);
    requestAnimationFrame(() => {
      const target=addCtaTrigger.current;
      if(target?.isConnected&&!target.disabled)target.focus();
      else document.getElementById("demo-selected-heading")?.focus();
    });
  }
  function cancelCtaSettings() {
    if (collaboration.demoCtaSave.pending || collaboration.demoCtaSave.unknown) return;
    setCtaSettings(null); setCtaSettingsReview(false); collaboration.dismissDemoCtaSave();
    restorePositionInvoker(editCtaTrigger.current);
  }
  function openCtaSettings() {
    if (!cta || !screen || insertionDisabled || loadedScreen !== screen.id) return;
    if (!('cardKind' in screen)) { inspectOverlay(cta.id); return; }
    positionInvoker.current = null;
    collaboration.boundary(); collaboration.dismissDemoCtaSave(); setNotice("");
    setCtaSettings({ctaId:cta.id,screenId:screen.id,rect:{...cta.rect}});
    if ('cardKind' in screen) setCtaSettingsReview(true);
  }
  function openCtaDeletion() {
    if(!cta||insertionDisabled)return;
    collaboration.boundary();collaboration.dismissDemoCta();setNotice("");setDeletingCta(cta.id);
  }
  function cancelHighlightPlacement() {
    if (collaboration.demoHighlight.pending || collaboration.demoHighlight.unknown) return;
    setHighlightPlacement(null); setHighlightReview(false); collaboration.dismissDemoHighlight();
    requestAnimationFrame(() => {const target=addHighlightTrigger.current;if(target?.isConnected&&!target.disabled)target.focus();else document.getElementById("demo-selected-heading")?.focus();});
  }
  function cancelHighlightSettings() {
    if(collaboration.demoHighlightSave.pending||collaboration.demoHighlightSave.unknown)return;
    setHighlightSettings(null);setHighlightSettingsReview(false);collaboration.dismissDemoHighlightSave();
    restorePositionInvoker(editHighlightTrigger.current);
  }
  function openHighlightSettings() { if (highlight) inspectOverlay(highlight.id); }
  function openHighlightDeletion() {
    if(!highlight||insertionDisabled)return;
    collaboration.boundary();collaboration.dismissDemoHighlight();setNotice("");setDeletingHighlight(highlight.id);
  }
  function cancelNotePlacement() {
    if (collaboration.demoTextNote.pending || collaboration.demoTextNote.unknown) return;
    setNotePlacement(null); setNoteReview(false); collaboration.dismissDemoTextNote();
    requestAnimationFrame(() => { const target = addNoteTrigger.current; if (target?.isConnected && !target.disabled) target.focus(); else document.getElementById("demo-selected-heading")?.focus(); });
  }
  function cancelNoteSettings() {
    if (collaboration.demoTextNoteSave.pending || collaboration.demoTextNoteSave.unknown) return;
    setNoteSettings(null); setNoteSettingsReview(false); collaboration.dismissDemoTextNoteSave();
    restorePositionInvoker(editNoteTrigger.current);
  }
  function restorePositionInvoker(fallback: HTMLButtonElement|null) {
    const invoker = positionInvoker.current; positionInvoker.current = null;
    requestAnimationFrame(() => {
      // Retired editor callbacks must not focus a replacement editor's heading.
      if (positionFocusScope.current !== inspectorScope) return;
      const target = invoker ? invoker.scope === inspectorScope ? invoker.element : null : fallback;
      if (target?.isConnected && !target.matches(':disabled') && target.getClientRects().length) {
        target.scrollIntoView({block:'center'}); target.focus({preventScroll:true});
      }
      else document.getElementById("demo-selected-heading")?.focus();
    });
  }
  function inspectOverlay(id: string) {
    const retainedGuide = id === guide?.id && (destinationDirty || guideAppearance.dirty || !!guidePosition.fields) && !guideSettingsDisabled;
    if (!screen || (insertionDisabled && !retainedGuide) || loadedScreen !== screen.id) return;
    const target = screen.overlays.find(item => item.id === id);
    if (!target) return;
    if (target.type === 'guide') { selectDetails(id); return; }
    collaboration.boundary(); setNotice(''); setSelected(id);
    positionInvoker.current = { scope: inspectorScope, element: document.activeElement instanceof HTMLElement ? document.activeElement : null };
    if (target.type === 'highlight') {
      collaboration.dismissDemoHighlightSave(); setHighlightSettings({ highlightId: id, screenId: screen.id, rect: { ...target.rect } }); setHighlightSettingsReview(true);
    } else if (target.type === 'text') {
      collaboration.dismissDemoTextNoteSave(); setNoteSettings({ noteId: id, screenId: screen.id, rect: { ...target.rect } }); setNoteSettingsReview(true);
    } else {
      collaboration.dismissDemoCtaSave(); setCtaSettings({ ctaId: id, screenId: screen.id, rect: { ...target.rect } }); setCtaSettingsReview(true);
    }
  }
  function openNoteSettings() { if (textNote) inspectOverlay(textNote.id); }
  function openNoteDeletion() {
    if (!textNote || insertionDisabled) return;
    collaboration.boundary(); collaboration.dismissDemoTextNote(); setNotice(""); setDeletingNote(textNote.id);
  }
  async function runHistory(direction: "undo" | "redo") {
    if (cover.hasProposals()) return;
    if (lifecycleOpen || operationPending || notePlacement) return;
    setNotice("");
    const before = collaboration.currentDraft();
    const finishFocus = preserveDraftHistoryFocus(direction);
    try {
      const message = await collaboration.runHistory(direction);
      if (message) setHistoryNotice(message);
    } finally { finishFocus(); }
    const after = collaboration.currentDraft();
    if (before?.kind !== "demo" || after?.kind !== "demo") return;
    const previous = new Set(before.chapters.flatMap(chapter => chapter.screens.flatMap(screen => screen.overlays.map(guide => guide.id))));
    const current = new Set(after.chapters.flatMap(chapter => chapter.screens.flatMap(screen => screen.overlays.map(guide => guide.id))));
    const selectedOwner = before.chapters.flatMap(chapter => chapter.screens)
      .find(screen => screen.overlays.some(guide => guide.id === selected));
    if (selectedOwner && !current.has(selected)) {
      const ownerVisible = after.chapters.some(chapter => chapter.screens.some(screen => screen.id === selectedOwner.id));
      setSelected(ownerVisible ? selectedOwner.id : "draft"); focusDeleted.current = true;
    }
    for (const [id, owner] of ownGuides.current) {
      if (!previous.has(id) && current.has(id)) { setSelected(id); focusInserted.current = { id, type: "guide" }; }
      else if (previous.has(id) && !current.has(id) && selected === id) { setSelected(owner); focusDeleted.current = true; }
    }
    for (const [id, owner] of ownNotes.current) {
      if (!previous.has(id) && current.has(id)) { setSelected(id); focusInserted.current = {id,type:"text-note"}; }
      else if (previous.has(id) && !current.has(id) && selected === id) { setSelected(owner); focusDeleted.current = true; }
    }
    for (const [id, owner] of ownHighlights.current) {
      if(!previous.has(id)&&current.has(id)){setSelected(id);focusInserted.current={id,type:"highlight"};}
      else if(previous.has(id)&&!current.has(id)&&selected===id){setSelected(owner);focusDeleted.current=true;}
    }
    for (const [id, owner] of ownCtas.current) {
      if(!previous.has(id)&&current.has(id)){setSelected(id);focusInserted.current={id,type:"cta"};}
      else if(previous.has(id)&&!current.has(id)&&selected===id){setSelected(owner);focusDeleted.current=true;}
    }
  }
  const explicitGap = useRef(false);
  function openInsertion() {
    if (!chapter || insertionDisabled) return;
    const index = screen ? chapter.screens.findIndex(candidate => candidate.id === screen.id) + 1 : 0;
    openInsertionAt({ chapterId: chapter.id, previousScreenId: chapter.screens[index - 1]?.id ?? null, nextScreenId: chapter.screens[index]?.id ?? null }, false);
  }
  function openInsertionAt(gap: DemoScreenPlacement, explicit = true) {
    explicitGap.current = explicit;
    if (!draft || insertionDisabled || capture.isOpen) return;
    insertionInvoker.current = { scope: inspectorScope, element: document.activeElement instanceof HTMLElement ? document.activeElement : null, picker: outlineOpen };
    setNotice("");
    collaboration.boundary();
    collaboration.dismissDemoScreen();
    setOutlineOpen(false);
    setScreenChoice(null);
    setPlacement({ ...gap });
  }
  function openFinalInsertion() {
    const last = draft?.chapters.at(-1);
    if (last) openInsertionAt({ chapterId: last.id, previousScreenId: last.screens.at(-1)?.id ?? null, nextScreenId: null });
  }
  function insertionReturnFocus() {
    const invoker = insertionInvoker.current;
    if (!invoker || invoker.scope !== inspectorScope) return null;
    const target = invoker.element?.isConnected && invoker.element.getClientRects().length ? invoker.element : invoker.picker ? outlineTrigger.current : null;
    target?.scrollIntoView({ block: "center" });
    return demoDialogReturnFocus(target);
  }
  function openChapterInsertion() {
    if (!draft || insertionDisabled || capture.isOpen) return;
    setNotice(""); collaboration.boundary(); collaboration.dismissDemoChapter();
    const index = active?.id === "draft" ? draft.chapters.length : draft.chapters.findIndex(candidate => candidate.id === chapter?.id) + 1;
    setChapterPlacement({ previousChapterId: draft.chapters[index - 1]?.id ?? null, nextChapterId: draft.chapters[index]?.id ?? null });
  }
  function openReplacement() {
    if (!screen || 'cardKind' in screen || insertionDisabled) return false;
    setNotice(""); collaboration.boundary(); collaboration.dismissDemoScreenReplacement(); setReplacingScreen(screen.id);
    return true;
  }
  function openDuplication() {
    if (!screen || insertionDisabled) return false;
    setNotice(""); collaboration.boundary(); collaboration.dismissDemoScreen(); setDuplicatingScreen(screen.id);
    return true;
  }
  function openMove() {
    if (!screen || !beginOrdering()) return false;
    setNotice(""); collaboration.dismissDemoScreenMove(); setMovingScreen(screen.id);
    return true;
  }
  function openChapterMove() {
    if (!chapter || !beginOrdering()) return false;
    setNotice(""); collaboration.dismissDemoChapterMove(); setMovingChapter(chapter.id);
    return true;
  }
  function openScreenDeletion() {
    if (!screen || insertionDisabled) return false;
    setNotice(""); collaboration.boundary(); collaboration.dismissDemoScreen(); setDeletingScreen(screen.id);
    return true;
  }
  function openChapterDeletion() {
    if (!chapter || insertionDisabled) return false;
    setNotice(""); collaboration.boundary(); collaboration.dismissDemoChapter(); setDeletingChapter(chapter.id);
    return true;
  }
  const outline = draft && <DemoOutline groups={all} draft={draft} selectedScreenId={screen?.id} activeId={active?.id}
    editorScope={outlineScope} projectId={receipt.content.projectId}
    selectionDisabled={destinationDirty || guideAppearance.dirty || moving || !!notePlacement || !!noteSettings}
    insertionDisabled={insertionDisabled || capture.isOpen} onSelect={selectItem} onMediaFailure={mediaFailure} onInsert={openInsertionAt} />;
  const activeTool = guidePlacement || guidePosition.dirty ? 'guide' : highlightPlacement || highlightSettings ? 'highlight'
    : notePlacement || noteSettings ? 'text' : ctaPlacement || ctaSettings ? 'cta' : null;
  const toolContext = guidePlacement ? 'Placing Guide' : highlightPlacement ? 'Placing Highlight'
    : notePlacement ? 'Placing Text note' : ctaPlacement ? 'Placing CTA'
    : highlightSettings ? `Editing Highlight position: ${highlight?.title ?? 'Highlight'}`
    : noteSettings ? `Editing Text note position: ${textNote?.title ?? 'Text note'}`
    : ctaSettings ? `Editing CTA position: ${cta?.title ?? 'CTA'}`
    : guidePosition.dirty ? `Editing Guide position: ${guide?.title ?? 'Guide'}`
    : overlay ? `Selected ${overlay.type === 'text' ? 'Text note' : overlay.type === 'cta' ? 'CTA' : overlay.type === 'guide' ? 'Guide' : 'Highlight'}: ${overlay.title}`
    : screen ? `Selected Screen: ${screen.title}` : chapter ? `Selected Chapter: ${chapter.title}` : 'Demo details';
  function openCrop(clear:boolean) {
    if(!screen||'cardKind' in screen||insertionDisabled||capture.isOpen||publication.blocked||!collaboration.sourceReady)return false;
    collaboration.boundary();
    cropInvoker.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    void crop.open(screen.id,clear);return true;
  }
  const coverBlocked = moving || collaboration.stale || collaboration.invalidLabels || collaboration.pending > 0 || Object.keys(proposals).length > 0 || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings || !!collaboration.error || publication.blocked || publication.overlayOpen || stagedDialogOpen;
  const cardEditor = screen && "cardKind" in screen ? {
    title: <DemoDraftLabelFields fields={all.find(group => group.id === screen.id)?.fields ?? []} proposals={proposals} errors={errors} collaboration={collaboration} disabled={moving || collaboration.stale || inspectorSuspended} onEdit={edit} />,
    body: cardBody ? <DemoCardBodyEditor
            key={`${receipt.content.generation}:${screen.id}`} body={cardBody} screenId={screen.id}
            connected={collaboration.connected && collaboration.synced} stale={collaboration.stale} disabled={moving}
            onViewInteractionChange={onInspectorInteraction}
            onBoundary={collaboration.boundary} onFocus={focused=>collaboration.focusBody(focused?screen.id:null)}
            onUndo={()=>{if(!Object.keys(proposals).length){setHistoryDirection("undo");void runHistory("undo");}}}
            onRedo={()=>{if(!Object.keys(proposals).length){setHistoryDirection("redo");void runHistory("redo");}}} />
            : <p className="content-note" role="status">Waiting for the card body editor to connect…</p>
  } : undefined;
  const overlayContent = <DemoOverlayContentFields fields={active?.fields ?? []} noteId={textNote?.id}
    collaboration={collaboration} proposals={proposals} errors={errors} disabled={moving || collaboration.stale}
    onEdit={edit} onInteraction={onInspectorInteraction} onHistory={direction => { if (!Object.keys(proposals).length) { setHistoryDirection(direction); void runHistory(direction); } }} />;
  const inspectorControl = screen && "cardKind" in screen ? null : <IconButton ref={inspectorTrigger} variant="neutral" label={compactCanvas && guide ? "Guide settings" : screen ? "Screen settings" : "Chapter settings"} aria-haspopup="dialog"
            disabled={inspectorSuspended} onClick={() => { titleFocusScope.current = null; if (screen && !compactCanvas) selectDetails(screen.id); else setInspectorOpen(true); }}><Settings2 aria-hidden="true" /></IconButton>;
  const stageTools = <DemoEditorTools placementSwitching={switchingPlacement && !capture.isOpen} screenshot={!!screen && !('cardKind' in screen)} insertionDisabled={insertionDisabled || capture.isOpen || !chapter}
    mediaReady={!!screen && loadedScreen === screen.id} activePlacement={activeTool} context={toolContext}
    positionKind={overlay && overlay.type !== 'guide' ? overlay.type === 'text' ? 'Text note' : overlay.type === 'cta' ? 'CTA' : 'Highlight' : null}
    onEditPosition={() => { if (overlay) inspectOverlay(overlay.id); }}
    addGuideRef={addGuideTrigger} addHighlightRef={addHighlightTrigger} addTextNoteRef={addNoteTrigger} addCtaRef={addCtaTrigger}
    onAddScreen={openInsertion} onAddGuide={()=>openOverlayPlacement('guide')} onAddHighlight={()=>openOverlayPlacement('highlight')} onAddTextNote={()=>openOverlayPlacement('text')} onAddCta={()=>openOverlayPlacement('cta')}>
          {active?.id !== "draft" && <DemoStageActionsMenu
            key={`${inspectorScope}:${active?.id}:${screen?.id}:${chapter?.id}`}
            screen={screen ?? null} chapter={chapter ?? null} screenshot={!!screen && !('cardKind' in screen)}
            unavailable={inspectorSuspended || moving || collaboration.stale}
            insertionDisabled={insertionDisabled || capture.isOpen} orderingDisabled={orderingUnavailable}
            onReplace={openReplacement} onCrop={()=>openCrop(false)} onClearCrop={()=>openCrop(true)} cropped={!!screen && !('cardKind' in screen) && !!screen.crop} onDuplicate={openDuplication} onMoveScreen={openMove}
            onDeleteScreen={openScreenDeletion} onMoveChapter={openChapterMove} onDeleteChapter={openChapterDeletion} />}

    {inspectorControl}
  </DemoEditorTools>;
  const status = demoEditorStatus(collaboration,{lifecycleOpen,moving:operationPending,cropProposal:crop.view?.phase==="proposal",cropReview:!!crop.view,coverPending:cover.pending,labelProposals:Object.keys(proposals).length>0,destinationDirty,
    noteSettings:!!noteSettings,notePlacement:!!notePlacement,highlightSettings:!!highlightSettings,highlightPlacement:!!highlightPlacement,ctaSettings:!!ctaSettings,ctaPlacement:!!ctaPlacement,guidePlacement:!!guidePlacement,
    positionDirty:guidePosition.dirty,appearanceDirty:guideAppearance.dirty,hasDraft:!!draft});
  if (preview.requested) return <DemoPrivatePreview initialNodeId={previewStart} state={preview.state} verified={!insertionDisabled && !collaboration.error}
    outdated={preview.state.status === "ready" && !!draft && JSON.stringify(preview.state.receipt.draft) !== JSON.stringify(draft)}
    onClose={preview.close} onReload={() => void preview.reload()} onFailure={mediaFailure} />;
  if (previewGenerationChanged) return <section className="collection-state"><h1>The Draft was replaced</h1><p>Reopen the current saved Draft before editing or previewing it.</p><Button onClick={onBack}>Reopen saved Draft</Button></section>;
  return <section className="draft-editor demo-draft-editor">
    <DraftEditorHeader kind="demo" title={draft?.title ?? receipt.draft.title} heading={heading}
      status={<DemoEditorOperationStatus collaboration={collaboration} summary={status} panels={{guide:!!guide,guideReview,deletingGuide:!!deletingGuide,noteSettingsReview,noteReview,deletingNote:!!deletingNote,highlightReview,deletingHighlight:!!deletingHighlight,highlightSettingsReview,ctaReview,deletingCta:!!deletingCta,ctaSettingsReview,replacingScreen:!!replacingScreen,cropReview:crop.view?.phase==="review"}} />}
      collaborators={<DocumentEditorPeople people={collaboration.presence} connected={collaboration.connected && collaboration.synced} />}
      presence={null}
      help={onHistory && <p id={historyHelpId} className="sr-only">Opening saved history ends this editor’s in-memory Undo session. Saved changes remain available in history.</p>}>
      <IconButton label="Back to saved Draft" variant="neutral" disabled={guideRepair.active || overlayGesture || capture.isOpen || publication.blocked || unresolved || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)} onClick={onBack}><ArrowLeft aria-hidden="true" /></IconButton>
      <IconButton label="Demo details" variant="neutral" disabled={renameDisabled || inspectorSuspended} onClick={openDemoSettings}><FilePenLine aria-hidden="true" /></IconButton>
      <DemoEditorContents open={outlineOpen} onOpenChange={value => { if (value) outlineSelection.current = false; setOutlineOpen(value); }}
        triggerRef={outlineTrigger} disabled={guideRepair.active || !draft || capture.isOpen || publication.overlayOpen || lifecycleOpen || destinationDirty || guideAppearance.dirty || moving || !!notePlacement || !!noteSettings}
        insertionDisabled={insertionDisabled} onAddScreen={() => { outlineSelection.current = true; openFinalInsertion(); }} onAddChapter={() => { outlineSelection.current = true; setOutlineOpen(false); openChapterInsertion(); }}
        finalFocus={() => outlineSelection.current ? false : outlineTrigger.current}>{outline}</DemoEditorContents>
      <DraftActionsMenu kind="demo" compact key={`${actorUserId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`}
        renameDisabled={renameDisabled} onRename={() => {
          if (renameDisabled || inspectorSuspended) return false;
          openDemoSettings(); return true;
        }}
        unavailable={stagedDialogOpen || publication.overlayOpen || lifecycleOpen}
        historyDisabled={historyDisabled} duplicateDisabled={duplicateDisabled} deleteDisabled={deleteDisabled}
        historyDescriptionId={historyHelpId}
        onHistory={onHistory && (() => {
          if (historyDisabled) return false;
          onHistory(); return true;
        })}
        onDuplicate={onDuplicate && (invoker => {
          collaboration.boundary();
          if (duplicateDisabled || !readyToDelete()) return false;
          onDuplicate(invoker); return true;
        })}
        onDelete={onDelete && (invoker => {
          collaboration.boundary();
          if (deleteDisabled || !readyToDelete()) return false;
          onDelete(invoker); return true;
        })} />
      {screen && orderedScreens[0]?.id !== screen.id && <IconButton label="Preview from this screen" variant="neutral"
        disabled={publication.blocked || insertionDisabled || !!collaboration.error}
        onClick={() => { setPreviewStart(screen.id); preview.open(); }}><Play /></IconButton>}
      <IconButton label="Preview Demo" variant="neutral" disabled={publication.blocked || insertionDisabled || !!collaboration.error || !orderedScreens.length} onClick={() => { setPreviewStart(undefined); preview.open(); }}><PreviewActionIcon /></IconButton>
      {publication.toolbar}
      <div className="demo-header-history" role="group" aria-label="Edit history">{(["undo", "redo"] as const).map(direction => <IconButton key={direction} label={direction === "undo" ? "Undo" : "Redo"} variant="neutral" data-history-direction={direction}
        disabled={capture.isOpen || cover.pending || moving || !draft || collaboration.stale || !collaboration[direction] || Object.keys(proposals).length > 0 || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)}
        onClick={() => { setNotice(""); setHistoryDirection(direction); void runHistory(direction); }}>{direction === "undo" ? <Undo2 aria-hidden="true" /> : <Redo2 aria-hidden="true" />}</IconButton>)}</div>
    </DraftEditorHeader>
    {collaboration.stale && <Button className="draft-editor-reopen" variant="neutral" disabled={moving || publication.blocked} onClick={() => setDiscard(true)}>Discard old proposals and reopen current Draft</Button>}
    {historyNotice && !collaboration.error && <p className="content-note" role="status">{historyNotice}</p>}
    {(notice || collaboration.error) && <p role="alert" className="form-error">{notice || collaboration.error}</p>}
    {collaboration.demoTextNoteSave.error && !noteSettingsReview && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoTextNoteSave.error}</p>{!moving&&<Button variant="neutral" onClick={collaboration.dismissDemoTextNoteSave}>Dismiss Text note position error</Button>}</div>}
    {collaboration.demoTextNote.error && !noteReview && !deletingNote && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoTextNote.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoTextNote}>Dismiss Text note error</Button>}</div>}
    {collaboration.demoHighlight.error && !highlightReview && !deletingHighlight && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoHighlight.error}</p>{!moving&&<Button variant="neutral" onClick={collaboration.dismissDemoHighlight}>Dismiss Highlight error</Button>}</div>}
    {collaboration.demoHighlightSave.error && !highlightSettingsReview && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoHighlightSave.error}</p>{!moving&&<Button variant="neutral" onClick={collaboration.dismissDemoHighlightSave}>Dismiss Highlight settings error</Button>}</div>}
    {collaboration.demoCta.error && !ctaReview && !deletingCta && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoCta.error}</p>{!moving&&<Button variant="neutral" onClick={collaboration.dismissDemoCta}>Dismiss CTA error</Button>}</div>}
    {collaboration.demoCtaSave.error && !ctaSettingsReview && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoCtaSave.error}</p>{!moving&&<Button variant="neutral" onClick={collaboration.dismissDemoCtaSave}>Dismiss CTA settings error</Button>}</div>}
    {collaboration.demoGuide.error && !guideReview && !deletingGuide && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoGuide.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoGuide}>Dismiss Guide error</Button>}</div>}
    {collaboration.demoScreen.error && !placement && !deletingScreen && !collaboration.historyUnavailable && <div role="alert" className="form-error">
      <p>{collaboration.demoScreen.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoScreen}>Dismiss Screen error</Button>}
    </div>}
    {collaboration.demoChapter.error && !chapterPlacement && !deletingChapter && !collaboration.historyUnavailable && <div role="alert" className="form-error">
      <p>{collaboration.demoChapter.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoChapter}>Dismiss Chapter error</Button>}
    </div>}
    {collaboration.demoScreenMove.error && !movingScreen && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoScreenMove.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoScreenMove}>Dismiss Screen move error</Button>}</div>}
    {collaboration.demoChapterMove.error && !movingChapter && !collaboration.historyUnavailable && <div role="alert" className="form-error"><p>{collaboration.demoChapterMove.error}</p>{!moving && <Button variant="neutral" onClick={collaboration.dismissDemoChapterMove}>Dismiss Chapter move error</Button>}</div>}
    {collaboration.demoGuideDestination.error && !guide && !collaboration.historyUnavailable && <p role="alert" className="form-error">{collaboration.demoGuideDestination.error}</p>}
    <DraftCaptureBatchHistoryStatus source={collaboration.captureBatchSource} inverse={collaboration.captureBatch}
        checkSource={collaboration.checkCaptureBatchSource} checkInverse={collaboration.checkCaptureBatch}
        dismissInverse={collaboration.dismissCaptureBatchError} unavailable={collaboration.historyUnavailable}
        direction={historyDirection} busy={moving} skip={() => collaboration.skipHistory(historyDirection)} />
    {cover.pending && active?.id !== "draft" && <div className="draft-editor-status" role="status"><p>Cover proposal · Not saved</p><Button variant="neutral" onClick={() => setSelected("draft")}>Review cover proposal</Button><Button variant="neutral" onClick={cover.discard}>Discard cover proposal</Button></div>}
    {thumbnailMove.error && !collaboration.demoScreenMove.error && <p className="form-error" role="alert">{thumbnailMove.error}</p>}
    {!draft ? <div className="workspace-card" aria-busy="true"><p>{collaboration.error ? "The shared Draft is not available yet." : "Connecting to the shared Draft…"}</p><div className="content-skeleton"><div /><div /><div /></div></div>
      : <div className="demo-editor-layout">
        <DemoScreenNavigator draft={draft} projectId={receipt.content.projectId} selectedScreenId={screen?.id}
          selectedChapterId={chapter?.id} actions={{
            onDetails: id => selectDetails(id, true),
            onDuplicate: id => { selectItem(id); collaboration.dismissDemoScreen(); setDuplicatingScreen(id); },
            onMoveScreen: id => { if (beginOrdering()) { selectItem(id); collaboration.dismissDemoScreenMove(); setMovingScreen(id); } },
            onDeleteScreen: id => { selectItem(id); collaboration.dismissDemoScreen(); setDeletingScreen(id); },
            onAddChapter: openChapterInsertion, onMoveChapter: openChapterMove, onDeleteChapter: openChapterDeletion,
          }}
          onSelect={selectItem} onMediaFailure={mediaFailure} disabled={orderingUnavailable || thumbnailMove.pending}
          insertionDisabled={insertionDisabled || capture.isOpen || thumbnailMove.pending} onInsert={openInsertionAt} scopeKey={inspectorScope} onGestureStart={beginOrdering} onMove={(id, snapshot, to) => thumbnailMove.move(id, snapshot, to)} />
        <div className="demo-editor-stage">
        {ctaSettings && screen && !('cardKind' in screen) ? <DemoCtaPlacementPanel rect={ctaSettings.rect} overlaps={overlappingDemoCtas(screen.overlays, ctaSettings.rect, ctaSettings.ctaId)} editingTitle={cta?.title??"CTA"} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==ctaSettings.screenId}
          onCancel={cancelCtaSettings} onReview={()=>setCtaSettingsReview(true)} /> : null}
          <div className={`demo-editor-screen-heading${screen && "cardKind" in screen ? " sr-only" : ""}`}><h2 id="demo-selected-heading" tabIndex={-1}>{screen?.title ?? (active?.id === chapter?.id ? chapter?.title : active?.title)}</h2>
</div>
          {screen && <p className="sr-only">Chapter {(draft.chapters.indexOf(chapter!) + 1)} · Screen {orderedScreens.findIndex(candidate => candidate.id === screen.id) + 1} of {orderedScreens.length} · {'cardKind' in screen ? `${screen.cardKind === 'welcome' ? 'Welcome' : 'Finish'} card · No image` : `Screenshot ${screen.width} × ${screen.height}`}</p>}
          {active?.id === chapter?.id && <p className="content-meta">Chapter {draft.chapters.indexOf(chapter!) + 1} of {draft.chapters.length} · {chapter!.screens.length ? `${chapter!.screens.length} Screens` : "No Screens"}</p>}
          {crop.view ? <DemoCropSurface controller={crop}
      stale={!!crop.view?.review && (!!collaboration.stale || JSON.stringify(crop.view.review.draft)!==JSON.stringify(draft))}
      disabled={operationPending || collaboration.stale || !collaboration.connected || !collaboration.synced || collaboration.pending>0 || publication.blocked || capture.isOpen}
      invoker={cropInvoker.current} onSaved={id=>{setSelected(id);setNotice("Crop saved. Original image preserved.");requestAnimationFrame(()=>{if(crop.isScopeCurrent(crop.scope))document.getElementById("demo-selected-heading")?.focus({preventScroll:true});});}}/> : screen ? <DemoScreenStage onDeleteGuide={insertionDisabled ? undefined : openGuideDeletion} onPlaceBubble={guideAppearance.place} cardEditor={cardEditor} editorCardAspect={cardStageAspect} editorZoom editorActions={stageTools} imageRetryKey={noteImageRetry} projectId={receipt.content.projectId} screen={screen} resetKey={`${receipt.content.generation}:${collaboration.stale}`} onFailure={mediaFailure} onReplace={openReplacement} replaceDisabled={insertionDisabled}
            position={guidePosition} guideSettingsDisabled={guideSettingsDisabled} appearance={{value:guideAppearance.values,proposed:guideAppearance.dirty}} selectedGuideId={overlay?.id ?? null} onSelectGuide={setSelected} onDismissGuide={() => { if (screen && !insertionDisabled && !guidePosition.dirty && !guideAppearance.dirty && !destinationDirty) selectItem(screen.id); }}
            guideActionSummary={guide ? describeDemoGuideDestination(draft, guide.id).target : undefined}
            guideEditor={!compactCanvas && !inspectorOpen && <DemoDraftLabelFields inlineGuide fields={guide ? active?.fields.filter(field => field.path.field === "title" || field.path.field === "body") ?? [] : []}
              proposals={proposals} errors={errors} collaboration={collaboration} disabled={moving || collaboration.stale || capture.isOpen || lifecycleOpen} onEdit={edit} />} onInspectGuide={inspectOverlay} onEditPosition={inspectOverlay} positionDisabled={moving || collaboration.stale || !!guidePosition.fields || destinationDirty || guideAppearance.dirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)}
            onMoveOverlay={rectangleSave.save} onOverlayGesture={setOverlayGesture}
            onReady={(id, ready) => setLoadedScreen(previous => ready ? id : previous === id ? null : previous)}
            textNotePlacement={notePlacement?.screenId===screen.id&&noteReview&&!collaboration.stale ? {
              rect:notePlacement.rect,onRect:rect=>setNotePlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setNoteReview(true);},
              onCancel:cancelNotePlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:noteSettings?.screenId===screen.id&&!collaboration.stale ? {
              editingNoteId:noteSettings.noteId,rect:noteSettings.rect,onRect:rect=>setNoteSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setNoteSettingsReview(true);},
              onCancel:cancelNoteSettings,disabled:moving||noteSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            highlightPlacement={highlightPlacement?.screenId===screen.id&&highlightReview&&!collaboration.stale?{
              controls:<><IconButton label="Cancel Highlight" variant="neutral" onClick={cancelHighlightPlacement}><X /></IconButton><IconButton label="Highlight settings" disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==screen.id} onClick={()=>setHighlightReview(true)}><Settings2 /></IconButton></>,
              rect:highlightPlacement.rect,onRect:rect=>setHighlightPlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setHighlightReview(true);},
              onCancel:cancelHighlightPlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:highlightSettings?.screenId===screen.id&&!collaboration.stale?{
              controls:<><IconButton label="Cancel Highlight changes" variant="neutral" onClick={cancelHighlightSettings}><X /></IconButton><IconButton label="Highlight settings" disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==screen.id} onClick={()=>setHighlightSettingsReview(true)}><Settings2 /></IconButton></>,
              editingHighlightId:highlightSettings.highlightId,rect:highlightSettings.rect,onRect:rect=>setHighlightSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setHighlightSettingsReview(true);},
              onCancel:cancelHighlightSettings,disabled:moving||highlightSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            ctaPlacement={ctaPlacement?.screenId===screen.id&&ctaReview&&!collaboration.stale ? {
              rect:ctaPlacement.rect,onRect:rect=>setCtaPlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setCtaReview(true);},
              onCancel:cancelCtaPlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:ctaSettings?.screenId===screen.id&&!collaboration.stale ? {
              editingCtaId:ctaSettings.ctaId,rect:ctaSettings.rect,onRect:rect=>setCtaSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setCtaSettingsReview(true);},
              onCancel:cancelCtaSettings,disabled:moving||ctaSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            rectanglePicking={pickingTool==='highlight'&&highlightPlacement?{kind:'Highlight',rect:highlightPlacement.rect,onRect:rect=>setHighlightPlacement(previous=>previous?{...previous,rect}:null),onReview:()=>setHighlightReview(true),onCancel:cancelHighlightPlacement}:pickingTool==='text'&&notePlacement?{kind:'Text note',rect:notePlacement.rect,onRect:rect=>setNotePlacement(previous=>previous?{...previous,rect}:null),onReview:()=>setNoteReview(true),onCancel:cancelNotePlacement}:pickingTool==='cta'&&ctaPlacement?{kind:'CTA',rect:ctaPlacement.rect,onRect:rect=>setCtaPlacement(previous=>previous?{...previous,rect}:null),onReview:()=>setCtaReview(true),onCancel:cancelCtaPlacement}:undefined}
            proposedGuide={guidePlacement?.screenId===screen.id && guideReview ? {point:guidePlacement.point,title:proposedGuideTitle} : undefined}
            placement={guideRepair.active ? { point: guideRepair.point, label: "Choose new Guide position", help: "Click a point on the screenshot to save the Guide position. Escape cancels.", onPoint: guideRepair.move, onReview: guideRepair.commit, onCancel: guideRepair.cancel } : guidePlacement?.screenId === screen.id && !guideReview && !collaboration.stale ? {
              point: guidePlacement.point, onPoint: point => setGuidePlacement(previous => previous ? { ...previous, point } : null),
              onReview: () => { if (!moving && collaboration.connected && collaboration.synced && loadedScreen === screen.id) setGuideReview(true); },
              onCancel: cancelGuidePlacement,
            } : null} />
            : <><div className="demo-editor-tools" role="group" aria-label="Demo editing tools">{stageTools}</div><div className="workspace-card demo-empty"><EmptyStateIllustration kind="demos" /><h3>{chapter?.screens.length ? "Choose a Screen to view its screenshot" : `Add the first Screen to ${chapter?.title ?? "this Chapter"}`}</h3>
              <p>Capture a workflow, choose a Project image, or create a Welcome or Finish card.</p><Button disabled={insertionDisabled} onClick={openInsertion}>Add Screen</Button></div></>}
          {compactCanvas && guide && !inspectorOpen && <div className="demo-guide-inline-mobile workspace-card" aria-label="Selected Guide instruction">
            <DemoDraftLabelFields inlineGuide fields={active?.fields.filter(field => field.path.field === "title" || field.path.field === "body") ?? []}
              proposals={proposals} errors={errors} collaboration={collaboration} disabled={moving || collaboration.stale || capture.isOpen || lifecycleOpen} onEdit={edit} />
          </div>}
        </div>
        {!notePlacement && !noteSettings && !highlightSettings && !highlightPlacement && !ctaSettings && !ctaPlacement && !guidePlacement && <DemoGuideDestinationOwner
          key={`${actorUserId}:${receipt.content.projectId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`}
          draft={draft} guide={guide} state={collaboration.demoGuideDestination} connected={collaboration.connected && collaboration.synced}
          disabled={capture.isOpen || cover.pending || moving || collaboration.stale || guidePosition.dirty || guideAppearance.dirty || collaboration.invalidLabels || Object.keys(proposals).length > 0}
          onReview={collaboration.reviewDemoGuideDestination} onApply={collaboration.changeDemoGuideDestination}
          onCheck={() => void collaboration.checkDemoGuideDestination()} onDismiss={collaboration.dismissDemoGuideDestination} onDirty={setDestinationDirty}>
          <DraftEditorInspector kind="demo" className={screen?.id === active?.id ? "demo-screen-details" : undefined} footer={guide ? <footer className="demo-guide-settings-footer"><IconButton label="Delete Guide" variant="danger" disabled={insertionDisabled} onClick={openGuideDeletion}><Trash2 /></IconButton></footer> : screen?.id === active?.id ? <footer className="demo-screen-details-footer"><IconButton label="Close Screen details" onClick={()=>setInspectorOpen(false)}><Check /></IconButton></footer> : undefined} onDemand showCloseAction={!guide} title={guide ? "Guide settings" : active?.id === 'draft' ? 'Demo details' : screen?.id === active?.id ? "Screen details" : active?.id === chapter?.id ? "Chapter details" : active?.title ?? "Demo details"}
            open={inspectorOpen} suspended={inspectorSuspended} keepMounted initialFocus={inspectorInitialFocus}
            interactionActive={!collaboration.stale && inspectorInteraction?.scope === inspectorScope && inspectorInteraction.id === active?.id && inspectorInteraction.busy}
            onOpenChange={open => { titleFocusScope.current = null; if (!open && active?.id === 'draft' && all.some(group => group.id === settingsSelection.current)) setSelected(settingsSelection.current!); setInspectorOpen(open); }} trigger={inspectorTrigger}
            connectionNotice={!collaboration.connected || collaboration.error ? status : undefined}>
          {cta && <p className="content-note">On click: {describeDemoGuideDestination(draft,cta.id).target}</p>}
          {(overlay?.type === "highlight" || overlay?.type === "text") && <DemoRetainedGuideReview draft={draft} guide={overlay} />}
          {textNote ? overlayContent : <DemoDraftLabelFields fields={active?.fields.filter(field => !(screen && "cardKind" in screen && active.id === screen.id) && (!guide || (inspectorOpen && field.path.field !== "accessibleText"))) ?? []}
            compact={active?.id === 'draft'} proposals={proposals} errors={errors} collaboration={collaboration} disabled={moving || collaboration.stale} onEdit={edit} />}
          {active?.id === "draft" && <DraftCoverEditor compact saved={collaboration.getCover()} cover={cover} projectId={receipt.content.projectId} disabled={coverBlocked || !collaboration.sourceReady} readiness={{ checking: collaboration.checkingAccess, otherBlocked: coverBlocked || !collaboration.connected || !collaboration.synced }} onFailure={mediaFailure} />}
          {guide && <div className="demo-guide-settings-fields"><DemoGuideDestinationFields /></div>}
          {guide && inspectorOpen && <div className="demo-guide-settings-accessible">
            <DemoDraftLabelFields fields={active?.fields.filter(field => field.path.field === "accessibleText") ?? []}
              proposals={proposals} errors={errors} collaboration={collaboration} disabled={moving || collaboration.stale} onEdit={edit} />
          </div>}
          {guide && <div className="demo-guide-settings-position">
          <Button id="demo-guide-point-repair" variant="neutral" disabled={guideSettingsDisabled || loadedScreen !== screen?.id} onClick={guideRepair.begin}>Choose new Guide position</Button>
          {guideRepair.error && <p role="alert" className="form-error">{guideRepair.error}</p>}
          {guide && <DemoGuideAppearanceFields appearance={guideAppearance} disabled={capture.isOpen || cover.pending || moving||collaboration.stale||guidePosition.dirty||destinationDirty||(!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)} connected={collaboration.connected&&collaboration.synced} />}
          </div>}
          {textNote && <Button id={`demo-edit-text-note-${textNote.id}`} ref={editNoteTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openNoteSettings}>Edit Text note position</Button>}
          {textNote && <Button variant="danger" disabled={insertionDisabled} onClick={openNoteDeletion}>Delete Text note</Button>}
          {highlight && <Button id={`demo-edit-highlight-${highlight.id}`} ref={editHighlightTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openHighlightSettings}>Edit Highlight</Button>}
          {highlight && <Button variant="danger" disabled={insertionDisabled} onClick={openHighlightDeletion}>Delete Highlight</Button>}
          {cta && screen && <Button ref={editCtaTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openCtaSettings}>{'cardKind' in screen?'Edit action':'Edit position & action'}</Button>}
          {cta && screen && !('cardKind' in screen) && <Button variant="danger" disabled={insertionDisabled} onClick={openCtaDeletion}>Delete CTA</Button>}
          {!guide && guidePosition.error && <p className="form-error" role="alert">{guidePosition.error}</p>}
          {active?.id === chapter?.id && chapter?.screens.length === 0 && <div className="demo-overlay-summary"><strong>No Screens in this Chapter</strong><p>Add a Project image or an authored card.</p></div>}
          {!guide && !cta && !textNote && !highlight && screen && active?.id !== screen.id && <Button className="demo-insert-narrow" disabled={insertionDisabled} onClick={openInsertion}>Add Screen</Button>}
          {!guide && !cta && !textNote && !highlight && active?.id !== screen?.id && <Button className="demo-insert-narrow" variant="neutral" disabled={insertionDisabled} onClick={openChapterInsertion}>Add Chapter</Button>}
        </DraftEditorInspector></DemoGuideDestinationOwner>}
      </div>}
    {noteReview&&notePlacement&&draft&&<DemoTextNoteInsertDialog returnTarget={addNoteTrigger.current} key={`${receipt.content.id}:${receipt.content.generation}:${notePlacement.screenId}`} draft={draft} screenId={notePlacement.screenId} rect={notePlacement.rect} state={collaboration.demoTextNote}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced} imageReady={loadedScreen===notePlacement.screenId}
      onRetryImage={()=>{setLoadedScreen(null);setNoteImageRetry(value=>value+1);}}
      onPrepare={collaboration.reviewDemoTextNoteInsertion}
      onCreate={async(input,anchor,revision)=>{const id=await collaboration.createDemoTextNote(input,anchor,revision);ownNotes.current.set(id,anchor.screenId);setSelected(id);focusInserted.current={id,type:"text-note"};setNotice("Text note added. Edit its name and rich body with autosave.");}}
      onCheck={()=>void collaboration.checkDemoTextNote()} onReview={collaboration.dismissDemoTextNote}
      onClose={saved=>{if(!saved){cancelNotePlacement();return;}collaboration.dismissDemoTextNote();setNoteReview(false);setNotePlacement(null);}} />}
    {noteSettingsReview&&noteSettings&&draft&&<DemoTextNoteSaveDialog key={`${receipt.content.id}:${receipt.content.generation}:${noteSettings.noteId}`} draft={draft} noteId={noteSettings.noteId} rect={noteSettings.rect} state={collaboration.demoTextNoteSave}
      generation={receipt.content.generation} imageReady={loadedScreen===noteSettings.screenId} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced}
      onRect={rect=>setNoteSettings(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoTextNoteSave}
      onSave={async(id,before,after,revision)=>{await collaboration.changeDemoTextNoteSave(id,before,after,revision);setSelected(id);setNotice("Text note position saved. Its name and rich body autosave separately.");}}
      onCheck={()=>void collaboration.checkDemoTextNoteSave()} onReview={collaboration.dismissDemoTextNoteSave}
      onReturnToPosition={()=>setNoteSettingsReview(false)}
      onDelete={()=>{const id=noteSettings.noteId;cancelNoteSettings();setDeletingNote(id);}}
      onClose={cancelNoteSettings}>{overlayContent}</DemoTextNoteSaveDialog>}
    {deletingNote&&draft&&<DemoTextNoteDeleteDialog key={`${receipt.content.id}:${receipt.content.generation}:${deletingNote}`} draft={draft} noteId={deletingNote} state={collaboration.demoTextNote}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced} onPrepare={collaboration.reviewDemoTextNoteDeletion}
      onDelete={async review=>{await collaboration.deleteDemoTextNote(review.note.id,review.placement,review.revision,review.note);ownNotes.current.set(review.note.id,review.placement.screenId);
        const current=collaboration.currentDraft();if(current?.kind==="demo")setSelected(current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft");
        focusDeleted.current=true;setNotice("Text note deleted. Its full name, rich body and rectangle remain in Undo and history.");}}
      onCheck={()=>void collaboration.checkDemoTextNote()} onReview={collaboration.dismissDemoTextNote}
      onClose={()=>{collaboration.dismissDemoTextNote();setDeletingNote(null);}} />}
    {highlightSettingsReview&&highlightSettings&&draft&&<DemoHighlightSaveDialog key={`${receipt.content.id}:${receipt.content.generation}:${highlightSettings.highlightId}`} draft={draft} highlightId={highlightSettings.highlightId} rect={highlightSettings.rect} state={collaboration.demoHighlightSave}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===highlightSettings.screenId}
      onDelete={()=>{const id=highlightSettings.highlightId;cancelHighlightSettings();setDeletingHighlight(id);}}
      onRect={rect=>setHighlightSettings(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoHighlightSave}
      onSave={async(id,before,after,revision)=>{await collaboration.changeDemoHighlightSave(id,before,after,revision);setSelected(id);if (!positionInvoker.current?.element?.closest('.demo-editor-tools,[data-demo-overlay-id]')) focusInserted.current={id,type:"highlight"};setNotice("Highlight settings saved.");}}
      onCheck={()=>void collaboration.checkDemoHighlightSave()} onReview={collaboration.dismissDemoHighlightSave}
      onClose={saved=>{if(!saved){cancelHighlightSettings();return;}collaboration.dismissDemoHighlightSave();setHighlightSettingsReview(false);setHighlightSettings(null);restorePositionInvoker(editHighlightTrigger.current);}} />}
    {deletingHighlight&&draft&&<DemoHighlightDeleteDialog key={`${receipt.content.id}:${receipt.content.generation}:${deletingHighlight}`} draft={draft} highlightId={deletingHighlight} state={collaboration.demoHighlight} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced}
      onPrepare={collaboration.reviewDemoHighlightDeletion} onDelete={async review=>{
        await collaboration.deleteDemoHighlight(review.highlight.id,review.placement,review.revision,review.highlight);
        ownHighlights.current.set(review.highlight.id,review.placement.screenId);
        const current=collaboration.currentDraft();if(current?.kind==="demo")setSelected(current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft");
        focusDeleted.current=true;setNotice("Highlight deleted. Its full settings remain in Undo and history.");
      }} onCheck={()=>void collaboration.checkDemoHighlight()} onReview={collaboration.dismissDemoHighlight} onClose={()=>{collaboration.dismissDemoHighlight();setDeletingHighlight(null);}} />}
    {highlightReview&&highlightPlacement&&draft&&<DemoHighlightInsertDialog key={`${receipt.content.id}:${receipt.content.generation}:${highlightPlacement.screenId}`} draft={draft} screenId={highlightPlacement.screenId} rect={highlightPlacement.rect} state={collaboration.demoHighlight} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===highlightPlacement.screenId}
      returnTarget={addHighlightTrigger.current} onRect={rect=>setHighlightPlacement(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoHighlightInsertion}
      onCreate={async(input,anchor,revision)=>{const id=await collaboration.createDemoHighlight(input,anchor,revision);ownHighlights.current.set(id,anchor.screenId);setSelected(id);focusInserted.current={id,type:"highlight"};setNotice("Highlight added at the reviewed rectangle and position.");}}
      onCheck={()=>void collaboration.checkDemoHighlight()} onReview={collaboration.dismissDemoHighlight}
      onClose={saved=>{if(!saved){cancelHighlightPlacement();return;}collaboration.dismissDemoHighlight();setHighlightReview(false);setHighlightPlacement(null);}} />}
    {ctaSettingsReview&&ctaSettings&&draft&&<DemoCtaSaveDialog draft={draft} ctaId={ctaSettings.ctaId} rect={ctaSettings.rect} state={collaboration.demoCtaSave}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===ctaSettings.screenId}
      onRect={rect=>setCtaSettings(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoCtaSave}
      onSave={async(id,before,after,revision)=>{
        await collaboration.changeDemoCtaSave(id,before,after,revision);
        setSelected(id);if (!positionInvoker.current?.element?.closest('.demo-editor-tools,[data-demo-overlay-id]')) focusInserted.current={id,type:"cta"};setNotice(screen && 'cardKind' in screen?'Card button style and action saved.':'CTA position, style and action saved.');
      }} onCheck={()=>void collaboration.checkDemoCtaSave()} onReview={collaboration.dismissDemoCtaSave}
      onClose={saved=>{
        if (!saved) { cancelCtaSettings(); return; }
        collaboration.dismissDemoCtaSave();setCtaSettingsReview(false);setCtaSettings(null);restorePositionInvoker(editCtaTrigger.current);
      }} onDelete={screen && !("cardKind" in screen) ? ()=>{const id=ctaSettings.ctaId;cancelCtaSettings();setDeletingCta(id);} : undefined}>{overlayContent}</DemoCtaSaveDialog>}
    {deletingCta&&draft&&<DemoCtaDeleteDialog draft={draft} ctaId={deletingCta} state={collaboration.demoCta} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced}
      onPrepare={collaboration.reviewDemoCtaDeletion} onDelete={async review=>{
        await collaboration.deleteDemoCta(review.cta.id,review.placement,review.revision,review.cta);
        ownCtas.current.set(review.cta.id,review.placement.screenId);
        const current=collaboration.currentDraft();
        if(current?.kind==="demo")setSelected(current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft");
        focusDeleted.current=true;setNotice("CTA removed from the Draft. Its full content remains in Undo and history.");
      }} onCheck={()=>void collaboration.checkDemoCta()} onReview={collaboration.dismissDemoCta} onClose={()=>{collaboration.dismissDemoCta();setDeletingCta(null);}} />}
    {ctaReview&&ctaPlacement&&draft&&<DemoCtaInsertDialog returnTarget={addCtaTrigger.current} draft={draft} screenId={ctaPlacement.screenId} rect={ctaPlacement.rect} state={collaboration.demoCta} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===ctaPlacement.screenId}
      onRect={rect=>setCtaPlacement(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoCtaInsertion} onCreate={async(input,anchor,revision)=>{
        const id=await collaboration.createDemoCta(input,anchor,revision);
        ownCtas.current.set(id,anchor.screenId);setSelected(id);focusInserted.current={id,type:"cta"};setNotice("CTA added at the reviewed rectangle and position.");
      }} onCheck={()=>void collaboration.checkDemoCta()} onReview={collaboration.dismissDemoCta} onClose={()=>{collaboration.dismissDemoCta();setCtaReview(false);setCtaPlacement(null);}} />}
    {deletingGuide && draft && <DemoGuideDeleteDialog draft={draft} guideId={deletingGuide}
      state={collaboration.demoGuide} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced}
      onPrepare={collaboration.reviewDemoGuideDeletion} onDelete={async review => {
        await collaboration.deleteDemoGuide(review.guide.id, review.placement, review.revision, review.guide);
        ownGuides.current.set(review.guide.id, review.placement.screenId);
        const current = collaboration.currentDraft();
        if (current?.kind === "demo") {
          const ownerVisible = current.chapters.some(chapter => chapter.screens.some(screen => screen.id === review.placement.screenId));
          setSelected(previous => previous === review.guide.id ? ownerVisible ? review.placement.screenId : "draft" : previous);
        }
        focusDeleted.current = true; setNotice("Guide removed from the Draft. Its full content remains in Undo and history.");
      }} onCheck={() => void collaboration.checkDemoGuide()} onReview={collaboration.dismissDemoGuide}
      onClose={() => { collaboration.dismissDemoGuide(); setDeletingGuide(null); }} />}
    {guideReview && guidePlacement && draft && <DemoGuideInsertDialog draft={draft} screenId={guidePlacement.screenId} point={guidePlacement.point}
      state={collaboration.demoGuide} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced && loadedScreen === guidePlacement.screenId}
      returnTarget={addGuideTrigger.current} onPreviewTitle={setProposedGuideTitle}
      onPrepare={collaboration.reviewDemoGuideInsertion} onCreate={async (input, anchor, revision) => {
        const id = await collaboration.createDemoGuide(input, anchor, revision);
        ownGuides.current.set(id, anchor.screenId); setSelected(id); focusInserted.current = { id, type: "guide" }; setNotice("");
      }} onCheck={() => void collaboration.checkDemoGuide()} onReview={collaboration.dismissDemoGuide}
      onClose={() => { collaboration.dismissDemoGuide(); setGuideReview(false); setGuidePlacement(null); }} />}
    {draft && <DemoScreenInsertionDialogs draft={draft} placement={placement} screenChoice={screenChoice} projectId={receipt.content.projectId}
      contentId={receipt.content.id} generation={receipt.content.generation} collaboration={collaboration} returnFocus={insertionReturnFocus}
      onFailure={mediaFailure} onChoose={choice => {
        if (draft && placement && choice !== "screenshot" && !explicitGap.current) {
          setPlacement(defaultDemoCardPlacement(draft, choice, placement));
        }
        setScreenChoice(choice);
      }} onCapture={() => { if (!placement || !capture.canOpen || !capture.open(placement, insertionReturnFocus)) return false; setPlacement(null); return true; }} captureDisabled={!capture.canOpen}
      onClose={() => setPlacement(null)} onCreated={id => { focusInserted.current = { id, type: "screen" }; setSelected(id); setNotice(""); }} />}
    {capture.dialog}
    {chapterPlacement && draft && <DemoChapterInsertDialog draft={draft} placement={chapterPlacement} state={collaboration.demoChapter} stale={collaboration.stale}
      onPrepare={collaboration.reviewDemoChapterInsertion} onCreate={async (input, anchor, revision) => {
        const id = await collaboration.createDemoChapter(input, anchor, revision); focusInserted.current = { id, type: "chapter" }; setSelected(id); setNotice("Chapter added at the reviewed position.");
      }} onCheck={() => void collaboration.checkDemoChapter()} onReview={collaboration.dismissDemoChapter} onClose={() => { collaboration.dismissDemoChapter(); setChapterPlacement(null); }} />}
    {movingScreen && draft && <DemoScreenMoveDialog draft={draft} screenId={movingScreen} state={collaboration.demoScreenMove} stale={collaboration.stale}
      disabled={orderingUnavailable} onGestureStart={beginOrdering} scopeKey={`${receipt.content.id}:${receipt.content.generation}`}
      onPrepare={collaboration.reviewDemoScreenMove} onMove={async (value, from, to, revision) => {
        const id = await collaboration.moveDemoScreen(value, from, to, revision); focusInserted.current = { id, type: "screen" }; setSelected(id); setNotice("Screen moved to the reviewed position.");
      }} onCheck={() => void collaboration.checkDemoScreenMove()} onReview={collaboration.dismissDemoScreenMove}
      onClose={() => { collaboration.dismissDemoScreenMove(); setMovingScreen(null); }} />}
    {movingChapter && draft && <DemoChapterMoveDialog draft={draft} chapterId={movingChapter} state={collaboration.demoChapterMove} stale={collaboration.stale}
      disabled={orderingUnavailable} onGestureStart={beginOrdering} scopeKey={`${receipt.content.id}:${receipt.content.generation}`}
      onPrepare={collaboration.reviewDemoChapterMove} onMove={async (value, from, to, revision) => {
        await collaboration.moveDemoChapter(value, from, to, revision); setNotice("Chapter moved to the reviewed position.");
      }} onCheck={() => void collaboration.checkDemoChapterMove()} onReview={collaboration.dismissDemoChapterMove}
      onClose={() => { collaboration.dismissDemoChapterMove(); setMovingChapter(null); }} />}
    {replacingScreen && draft && <DemoScreenReplaceDialog projectId={receipt.content.projectId} draft={draft} screenId={replacingScreen}
      state={collaboration.demoScreenReplacement} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced}
      onPrepare={collaboration.reviewDemoScreenReplacement} onReplace={async (id, source, replacement, revision, dimensions) => {
        await collaboration.replaceDemoScreenImage(id, source, replacement, revision, dimensions);
        const current = collaboration.currentDraft();
        if (current?.kind === "demo") {
          const visible = new Set(current.chapters.flatMap(chapter => chapter.screens.flatMap(screen => [screen.id, ...screen.overlays.map(guide => guide.id)])));
          setSelected(previous => visible.has(previous) ? previous : id);
        }
        focusDeleted.current = true;
        setNotice(replacement.keepGuides ? "Screenshot replaced. Overlay positions are retained; review them against the new image." : "Screenshot replaced and overlays removed. Their full content remains in Undo and history.");
      }} onFailure={mediaFailure} onCheck={() => void collaboration.checkDemoScreenReplacement()} onReview={collaboration.dismissDemoScreenReplacement}
      onClose={() => { collaboration.dismissDemoScreenReplacement(); setReplacingScreen(null); }} />}
    {duplicatingScreen && draft && <DemoScreenDuplicateDialog projectId={receipt.content.projectId} draft={draft} screenId={duplicatingScreen}
      state={collaboration.demoScreen} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced}
      onPrepare={collaboration.reviewDemoScreenDuplication} onDuplicate={async review => {
        const id = await collaboration.duplicateDemoScreen(review.screen.id, review.placement, review.revision, review.screen);
        focusInserted.current = { id, type: "screen" }; setSelected(id);
        setNotice("Screen duplicated at the reviewed position. The independent copy is selected; its source and original image remain available.");
      }} onFailure={mediaFailure} onCheck={() => void collaboration.checkDemoScreen()} onReview={collaboration.dismissDemoScreen}
      onClose={() => { collaboration.dismissDemoScreen(); setDuplicatingScreen(null); }} />}
    {deletingScreen && draft && <DemoScreenDeleteDialog projectId={receipt.content.projectId} draft={draft} screenId={deletingScreen} state={collaboration.demoScreen} stale={collaboration.stale}
      onPrepare={collaboration.reviewDemoScreenDeletion} onDelete={async review => {
        await collaboration.deleteDemoScreen(review.screen.id, review.placement, review.revision, review.screen);
        const current = collaboration.currentDraft();
        if (current?.kind === "demo") setSelected(previous => demoDeletionSelection(current, review.screen, review.placement, previous));
        focusDeleted.current = true; setNotice("Screen removed from the Draft. Its screenshot and overlays remain in Undo and history.");
      }} onFailure={mediaFailure} onCheck={() => void collaboration.checkDemoScreen()} onReview={collaboration.dismissDemoScreen}
      onClose={() => { collaboration.dismissDemoScreen(); setDeletingScreen(null); }} />}
    {deletingChapter && draft && <DemoChapterDeleteDialog projectId={receipt.content.projectId} draft={draft} chapterId={deletingChapter} state={collaboration.demoChapter} stale={collaboration.stale}
      onPrepare={collaboration.reviewDemoChapterDeletion} onDelete={async review => {
        await collaboration.deleteDemoChapter(review.chapter.id, review.placement, review.revision, review.chapter);
        const current = collaboration.currentDraft();
        if (current?.kind === "demo") setSelected(previous => demoChapterDeletionSelection(current, review.chapter, review.placement, previous));
        focusDeleted.current = true; setNotice("Chapter removed from the Draft. Its Screens and overlays remain in Undo and history.");
      }} onFailure={mediaFailure} onCheck={() => void collaboration.checkDemoChapter()} onReview={collaboration.dismissDemoChapter}
      onClose={() => { collaboration.dismissDemoChapter(); setDeletingChapter(null); }} />}
    {collaboration.demoScreenCrop.error && !crop.view && <div className="draft-action-error" role="alert"><p>{collaboration.demoScreenCrop.error}</p><Button variant="neutral" disabled={collaboration.demoScreenCrop.pending||collaboration.demoScreenCrop.unknown} onClick={collaboration.dismissDemoScreenCrop}>Dismiss Crop error</Button></div>}

    <Dialog open={discard} onOpenChange={setDiscard}><DialogContent className="document-option-dialog"><header className="document-option-header"><DialogTitle>Discard local proposals?</DialogTitle></header><div className="document-option-body"><DialogDescription>This discards the old proposals retained in this page and reopens the current saved Draft. It does not overwrite the newer Draft.</DialogDescription></div>
      <footer className="document-option-footer"><IconButton label="Keep local proposals" variant="neutral" onClick={() => setDiscard(false)}><ArrowLeft /></IconButton><IconButton label="Discard and reopen" variant="danger" disabled={moving || publication.blocked} onClick={() => { if (moving || publication.blocked) return; if(crop.owner.snapshot()&&!crop.owner.discard(crop.owner.snapshot()!.owner))return; cover.discard(); guarded.current = false; onBack(); }}><Trash2 /></IconButton></footer>
    </DialogContent></Dialog>
    {publication.dialog}
    {publication.reader}
  </section>;
}
