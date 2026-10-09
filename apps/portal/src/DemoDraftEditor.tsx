import { DraftEditorHeader } from "./DraftEditorHeader";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { DemoOutline } from "./DemoOutline";
import { DemoEditorTools } from "./DemoEditorTools";
import { DraftEditorInspector } from "./DraftEditorInspector";
import { useDraftTitleFocus } from "./useDraftTitleFocus";
import { DraftCaptureBatchHistoryStatus } from "./DraftCaptureBatchHistoryStatus";
import { DraftCoverEditor } from "./DraftCoverEditor";
import { useDraftCover } from "./useDraftCover";
import { useDraftMediaFailure } from "./useDraftMediaFailure";
import { DemoTextNoteSaveDialog } from "./DemoTextNoteSaveDialog";
import { DemoTextNoteInsertDialog } from "./DemoTextNoteInsertDialog";
import { DemoTextNoteDeleteDialog } from "./DemoTextNoteDeleteDialog";
import { DemoTextNoteBodyEditor } from "./DemoTextNoteBodyEditor";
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
import { DemoGuidePlacementPanel } from "./DemoGuidePlacementPanel";
import type { GuidePoint } from "./demo-guide-position";
import { DemoGuideDestinationFields } from "./DemoGuideDestinationFields";
import { DemoGuideDestinationOwner } from "./DemoGuideDestinationOwner";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import { demoNavigation } from "@ossie/shared";
import type { DemoCtaRect, DemoChapterPlacement, DemoScreenPlacement, DemoPublicationReviewIssue } from "@ossie/shared";
import { demoPublicationRepairTarget } from "./demo-publication-repair-focus";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { DemoGuideBody } from "./DemoGuideBody";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import type { ContentReceipt } from "./content-types";
import { groups, type Field } from "./draft-editor-fields";
import { labelKey, useDraftCollaboration } from "./useDraftCollaboration";
import { beforeNavigateEvent, useBrowserLocation, type NavigationRequest } from "./navigation";
import { DemoScreenStage } from "./DemoScreenStage";
import { useDemoGuideAppearance } from "./useDemoGuideAppearance";
import { DemoGuideAppearanceFields } from "./DemoGuideAppearanceFields";
import { useDemoGuidePosition } from "./useDemoGuidePosition";
import { DemoGuidePositionFields } from "./DemoGuidePositionFields";
import { DemoScreenMoveDialog } from "./DemoScreenMoveDialog";
import { DemoScreenDuplicateDialog } from "./DemoScreenDuplicateDialog";
import { DemoScreenDeleteDialog } from "./DemoScreenDeleteDialog";
import { DemoChapterDeleteDialog } from "./DemoChapterDeleteDialog";
import { demoChapterDeletionSelection } from "./demo-chapter-deletion-selection";
import { demoDeletionSelection } from "./demo-deletion-selection";
import { DemoChapterMoveDialog } from "./DemoChapterMoveDialog";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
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
  const collaboration = useDraftCollaboration(receipt, onAccessLost, actorUserId);
  const mediaFailure = useDraftMediaFailure({ actorUserId, content: receipt.content, onAccessLost });
  const cover = useDraftCover(collaboration, { scopeKey: `${actorUserId}:${receipt.content.projectId}` });
  const acceptedRoute = useBrowserLocation();
  const acceptedRouteRef = useRef(acceptedRoute);
  acceptedRouteRef.current = acceptedRoute;
  const lifecycleOpenRef = useRef(lifecycleOpen);
  lifecycleOpenRef.current = lifecycleOpen;
  const [previewGenerationChanged, setPreviewGenerationChanged] = useState(false);
  const [guidePlacement, setGuidePlacement] = useState<{ screenId: string; point: GuidePoint } | null>(null);
  const [guideReview, setGuideReview] = useState(false);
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
  const [destinationDirty, setDestinationDirty] = useState(false);
  const [selected, setSelected] = useState(() => receipt.draft.kind === "demo"
    ? receipt.draft.chapters[0]?.screens[0]?.id ?? receipt.draft.chapters[0]?.id ?? "draft" : "draft");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const outlineTrigger = useRef<HTMLButtonElement>(null);
  const insertionInvoker = useRef<{ scope: string; element: HTMLElement | null; picker: boolean } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorInteraction, setInspectorInteraction] = useState<{ scope: string; id: string | undefined; busy: boolean } | null>(null);
  const inspectorTrigger = useRef<HTMLButtonElement>(null);
  const titleFocusScope = useRef<string | null>(null);
  const repairFocus = useRef<{ scope: string; issue: DemoPublicationReviewIssue } | null>(null);
  const [proposals, setProposals] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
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
  const moving = lifecycleOpen || collaboration.captureBatch.pending || collaboration.captureBatch.unknown || collaboration.demoTextNoteSave.pending || collaboration.demoTextNoteSave.unknown || collaboration.demoTextNote.pending || collaboration.demoTextNote.unknown || collaboration.demoHighlight.pending || collaboration.demoHighlight.unknown || collaboration.demoHighlightSave.pending || collaboration.demoHighlightSave.unknown || collaboration.demoCtaSave.pending || collaboration.demoCtaSave.unknown || collaboration.demoCta.pending || collaboration.demoCta.unknown || collaboration.demoScreenReplacement.pending || collaboration.demoScreenReplacement.unknown || collaboration.demoGuide.pending || collaboration.demoGuide.unknown || collaboration.demoGuideDestination.pending || collaboration.demoGuideDestination.unknown || collaboration.demoScreen.pending || collaboration.demoScreen.unknown || collaboration.demoChapter.pending || collaboration.demoChapter.unknown || collaboration.demoScreenMove.pending || collaboration.demoScreenMove.unknown || collaboration.demoChapterMove.pending || collaboration.demoChapterMove.unknown || collaboration.historyBusy;
  const unresolved = cover.pending || moving || collaboration.stale || collaboration.pending > 0 || collaboration.invalidLabels || Object.keys(proposals).length > 0;
  const guarded = useRef(unresolved);
  guarded.current = unresolved;
  useEffect(() => {
    heading.current?.focus();
    const guard = (event: Event) => {
      if (lifecycleOpenRef.current) return;
      collaboration.boundary();
      if (!cover.hasProposals() && isDemoPreviewTransition(acceptedRouteRef.current, (event as NavigationRequest).detail.destination, receipt.content.id)) return;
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
  const chapter = draft?.chapters.find(chapter => chapter.id === active?.id || chapter.screens.some(screen => screen.id === active?.id || screen.overlays.some(guide => guide.id === active?.id))) ?? draft?.chapters[0];
  const screen = chapter?.screens.find(screen => screen.id === active?.id || screen.overlays.some(guide => guide.id === active?.id));
  const overlay = screen?.overlays.find(overlay => overlay.id === active?.id) ?? null;
  const guide = overlay?.type === "guide" ? overlay : null;
  const cta = overlay?.type === "cta" ? overlay : null;
  const highlight = overlay?.type === "highlight" ? overlay : null;
  const textNote = overlay?.type === "text" ? overlay : null;
  const textNoteBody = textNote ? collaboration.bodyBinding(textNote.id) : null;
  const cardBody = screen && 'cardKind' in screen ? collaboration.bodyBinding(screen.id) : null;
  const guidePosition = useDemoGuidePosition({ guideId: guide?.id ?? null, generation: receipt.content.generation,
    disabled: moving || collaboration.stale || destinationDirty || appearanceDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings), review: collaboration.getGuidePointReview, apply: collaboration.applyGuidePoint, select: setSelected });
  const guideAppearance = useDemoGuideAppearance({ guideId:guide?.id??null,generation:receipt.content.generation,connected:collaboration.connected&&collaboration.synced,disabled:moving||collaboration.stale||guidePosition.dirty||destinationDirty||(!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings),savedAppearance:guide?.appearance??{placement:"auto",pointerVisible:true},review:collaboration.getGuideAppearanceReview,apply:collaboration.applyGuideAppearance });
  useEffect(()=>setAppearanceDirty(guideAppearance.dirty),[guideAppearance.dirty]);
  guarded.current = unresolved || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings);
  useEffect(() => {
    if (guidePlacement && !guideReview && (active?.id !== guidePlacement.screenId || collaboration.stale)) setGuidePlacement(null);
    if (collaboration.stale && !collaboration.demoGuide.unknown && !collaboration.demoGuide.pending) { setGuidePlacement(null); setGuideReview(false); }
  }, [active?.id, collaboration.stale, collaboration.demoGuide.unknown, collaboration.demoGuide.pending, guidePlacement, guideReview]);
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
  const navigation = draft ? demoNavigation(draft) : null;
  const orderedScreens = draft?.chapters.flatMap(chapter => chapter.screens) ?? [];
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
  const insertionDisabled = (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings) || unresolved || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !collaboration.connected || !collaboration.synced;
  const inspectorScope = `${actorUserId}:${receipt.content.projectId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`;
  const preview = useDemoPreview({ receipt, eligible: !insertionDisabled && !collaboration.error,
    canEnter: () => !cover.hasProposals() && !guarded.current && !collaboration.hasUnconfirmedChanges(),
    onDenied: onAccessLost, onGenerationChanged: () => { setPreviewGenerationChanged(true); collaboration.retry(); }, boundary: collaboration.boundary });
  const publication = useDemoPublicationFlow({ actorUserId, contentId: receipt.content.id, projectId: receipt.content.projectId,
    generation: receipt.content.generation, draft, connected: collaboration.connected && collaboration.synced,
    // Publication's own pending/unknown state must not invalidate its frozen source.
    savedSafe: () => !cover.hasProposals() && !guarded.current && !collaboration.hasUnconfirmedChanges() && collaboration.synced && !collaboration.error,
    currentDraft: collaboration.currentDraft, onAccessLost, onSelect: setSelected,
    onRepairFocus: issue => {
      if (!window.matchMedia("(max-width: 700px)").matches || issue.location.field === "image" || issue.location.field === "crop") return false;
      repairFocus.current = { scope: inspectorScope, issue }; return true;
    },
    boundary: collaboration.boundary, onNotice: setNotice });
  // The owning Add Screen chooser is permitted; every other proposal still fences preparation.
  const capture = useDemoCaptureHandoff({ scope: { origin: window.location.origin, projectId: receipt.content.projectId, contentId: receipt.content.id, generation: receipt.content.generation }, scopeKey: inspectorScope, draft,
    allowed: collaboration.sourceReady && !publication.blocked && !publication.overlayOpen && !preview.requested && !previewGenerationChanged && !insertionDisabled && !collaboration.error && !cover.hasProposals() && !lifecycleOpen && !outlineOpen && !discard && !guideReview && !chapterPlacement && !movingScreen && !movingChapter && !replacingScreen && !duplicatingScreen && !deletingScreen && !deletingChapter && !deletingGuide && !ctaReview && !ctaSettingsReview && !deletingCta && !highlightReview && !highlightSettingsReview && !deletingHighlight && !noteReview && !noteSettingsReview && !deletingNote,
    canPrepare: () => collaboration.sourceReady && !cover.hasProposals() && !collaboration.hasUnconfirmedChanges() && collaboration.connected && collaboration.synced,
    boundary: collaboration.boundary, onAccessLost });
  guarded.current = guarded.current || capture.isOpen;
  const stagedDialogOpen = capture.isOpen || outlineOpen || discard || guideReview || !!placement || !!chapterPlacement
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
  const deleteDisabled = !draft || insertionDisabled || guideBodyPreparing() || !!collaboration.error || publication.blocked
    || publication.overlayOpen || preview.requested || previewGenerationChanged || stagedDialogOpen;
  const historyDisabled = capture.isOpen || unresolved || publication.blocked || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings;
  const duplicateDisabled = deleteDisabled || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings);
  const renameDisabled = !draft || moving || collaboration.stale || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings;
  const positionFocusScope = useRef<string|null>(inspectorScope);
  positionFocusScope.current = inspectorScope;
  useLayoutEffect(() => {
    positionFocusScope.current = inspectorScope;
    return () => { positionFocusScope.current = null; };
  }, [inspectorScope]);
  const onInspectorInteraction = useCallback((busy: boolean) => {
    setInspectorInteraction({ scope: inspectorScope, id: active?.id, busy });
  }, [inspectorScope, active?.id]);
  const focusTitle = useDraftTitleFocus(inspectorScope,
    "demo-label-draft--title", renameDisabled || stagedDialogOpen || publication.overlayOpen || lifecycleOpen);
  const inspectorSuspended = stagedDialogOpen || publication.overlayOpen || lifecycleOpen || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings || preview.requested;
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
    if (repairFocus.current?.scope === inspectorScope) { setInspectorOpen(true); return; }
    if (!focusInserted.current || active?.id !== focusInserted.current.id) return;
    // A closed retained sheet contains hidden fields. Open it first and consume
    // creation focus only at the mounted Dialog boundary.
    if (window.matchMedia("(max-width: 700px)").matches) { setInspectorOpen(true); return; }
    const field = createdDetailsField();
    if (field) { field.focus(); focusInserted.current = null; }
  }, [draft, active?.id, inspectorSuspended, inspectorScope]);
  function selectDetails(id: string) {
    collaboration.boundary(); setSelected(id); setOutlineOpen(false);
    titleFocusScope.current = null;
    setInspectorOpen(window.matchMedia("(max-width: 700px)").matches);
  }
  function inspectorInitialFocus() {
    const repair = repairFocus.current; repairFocus.current = null;
    if (repair?.scope === inspectorScope && !inspectorSuspended) return demoPublicationRepairTarget(repair.issue);
    const created = createdDetailsField();
    if (created && !inspectorSuspended) { focusInserted.current = null; return created; }
    const requested = titleFocusScope.current; titleFocusScope.current = null;
    if (requested !== inspectorScope || renameDisabled || inspectorSuspended) return null;
    const input = document.getElementById("demo-label-draft--title");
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
    setGuidePlacement(null);
    requestAnimationFrame(() => {
      const target = addGuideTrigger.current;
      if (target?.isConnected && !target.disabled) target.focus();
      else document.getElementById("demo-selected-heading")?.focus();
    });
  }
  function openGuidePlacement() {
    if (!screen || 'cardKind' in screen || insertionDisabled || loadedScreen !== screen.id) return;
    collaboration.boundary(); collaboration.dismissDemoGuide(); setNotice("");
    setSelected(screen.id); setGuidePlacement({ screenId: screen.id, point: screen.crop ? { x: screen.crop.x + screen.crop.width / 2, y: screen.crop.y + screen.crop.height / 2 } : { x: 0.5, y: 0.5 } });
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
  function openCtaPlacement() {
    if(!screen||'cardKind' in screen||insertionDisabled||loadedScreen!==screen.id)return;
    collaboration.boundary();collaboration.dismissDemoCta();setNotice("");
    setSelected(screen.id);setCtaPlacement({screenId:screen.id,rect:{x:.4,y:.6,width:.25,height:.12}});
  }
  function cancelCtaSettings() {
    if (collaboration.demoCtaSave.pending || collaboration.demoCtaSave.unknown) return;
    setCtaSettings(null); setCtaSettingsReview(false); collaboration.dismissDemoCtaSave();
    restorePositionInvoker(editCtaTrigger.current);
  }
  function openCtaSettings() {
    if (!cta || !screen || insertionDisabled || loadedScreen !== screen.id) return;
    if (!('cardKind' in screen)) { openRectanglePosition(cta.id); return; }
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
  function openHighlightPlacement() {
    if(!screen||'cardKind' in screen||insertionDisabled||loadedScreen!==screen.id)return;
    collaboration.boundary();collaboration.dismissDemoHighlight();setNotice("");setSelected(screen.id);
    setHighlightPlacement({screenId:screen.id,rect:{x:.3,y:.3,width:.3,height:.2}});
  }
  function cancelHighlightSettings() {
    if(collaboration.demoHighlightSave.pending||collaboration.demoHighlightSave.unknown)return;
    setHighlightSettings(null);setHighlightSettingsReview(false);collaboration.dismissDemoHighlightSave();
    restorePositionInvoker(editHighlightTrigger.current);
  }
  function openHighlightSettings() { if (highlight) openRectanglePosition(highlight.id); }
  function openHighlightDeletion() {
    if(!highlight||insertionDisabled)return;
    collaboration.boundary();collaboration.dismissDemoHighlight();setNotice("");setDeletingHighlight(highlight.id);
  }
  function cancelNotePlacement() {
    if (collaboration.demoTextNote.pending || collaboration.demoTextNote.unknown) return;
    setNotePlacement(null); setNoteReview(false); collaboration.dismissDemoTextNote();
    requestAnimationFrame(() => { const target = addNoteTrigger.current; if (target?.isConnected && !target.disabled) target.focus(); else document.getElementById("demo-selected-heading")?.focus(); });
  }
  function openNotePlacement() {
    if (!screen || 'cardKind' in screen || insertionDisabled || loadedScreen !== screen.id) return;
    collaboration.boundary(); collaboration.dismissDemoTextNote(); setNotice(""); setSelected(screen.id);
    setNotePlacement({screenId:screen.id,rect:{x:.3,y:.3,width:.4,height:.3}});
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
  function openRectanglePosition(id: string) {
    if (!screen || 'cardKind' in screen || insertionDisabled || loadedScreen !== screen.id) return;
    const target = screen.overlays.find(item => item.id === id);
    if (!target || target.type === 'guide') return;
    positionInvoker.current = {scope:inspectorScope,element:document.activeElement instanceof HTMLElement ? document.activeElement : null};
    collaboration.boundary(); setNotice(""); setSelected(target.id);
    if (target.type === 'cta') { collaboration.dismissDemoCtaSave(); setCtaSettings({ctaId:id,screenId:screen.id,rect:{...target.rect}}); }
    else if (target.type === 'highlight') { collaboration.dismissDemoHighlightSave(); setHighlightSettings({highlightId:id,screenId:screen.id,rect:{...target.rect}}); }
    else { collaboration.dismissDemoTextNoteSave(); setNoteSettings({noteId:id,screenId:screen.id,rect:{...target.rect}}); }
  }
  function openNoteSettings() { if (textNote) openRectanglePosition(textNote.id); }
  function openNoteDeletion() {
    if (!textNote || insertionDisabled) return;
    collaboration.boundary(); collaboration.dismissDemoTextNote(); setNotice(""); setDeletingNote(textNote.id);
  }
  async function runHistory(direction: "undo" | "redo") {
    if (cover.hasProposals()) return;
    if (lifecycleOpen || noteSettings || notePlacement) return;
    const before = collaboration.currentDraft();
    await collaboration.runHistory(direction);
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
  function openInsertion() {
    if (!chapter || insertionDisabled) return;
    const index = screen ? chapter.screens.findIndex(candidate => candidate.id === screen.id) + 1 : 0;
    openInsertionAt({ chapterId: chapter.id, previousScreenId: chapter.screens[index - 1]?.id ?? null, nextScreenId: chapter.screens[index]?.id ?? null });
  }
  function openInsertionAt(gap: DemoScreenPlacement) {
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
    insertionDisabled={insertionDisabled || capture.isOpen} onSelect={selectDetails} onMediaFailure={mediaFailure} onInsert={openInsertionAt} />;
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
  const stageTools = <DemoEditorTools screenshot={!!screen && !('cardKind' in screen)} insertionDisabled={insertionDisabled || capture.isOpen || !chapter}
    mediaReady={!!screen && loadedScreen === screen.id} activePlacement={activeTool} context={toolContext}
    positionKind={overlay && overlay.type !== 'guide' ? overlay.type === 'text' ? 'Text note' : overlay.type === 'cta' ? 'CTA' : 'Highlight' : null}
    onEditPosition={() => { if (overlay) openRectanglePosition(overlay.id); }}
    addGuideRef={addGuideTrigger} addHighlightRef={addHighlightTrigger} addTextNoteRef={addNoteTrigger} addCtaRef={addCtaTrigger}
    onAddScreen={openInsertion} onAddGuide={openGuidePlacement} onAddHighlight={openHighlightPlacement} onAddTextNote={openNotePlacement} onAddCta={openCtaPlacement}>
          {active?.id !== "draft" && <DemoStageActionsMenu
            key={`${inspectorScope}:${active?.id}:${screen?.id}:${chapter?.id}`}
            screen={screen ?? null} chapter={chapter ?? null} screenshot={!!screen && !('cardKind' in screen)}
            unavailable={inspectorSuspended || moving || collaboration.stale}
            insertionDisabled={insertionDisabled || capture.isOpen} orderingDisabled={orderingUnavailable}
            onReplace={openReplacement} onDuplicate={openDuplication} onMoveScreen={openMove}
            onDeleteScreen={openScreenDeletion} onMoveChapter={openChapterMove} onDeleteChapter={openChapterDeletion} />}
          <Button ref={outlineTrigger} className="demo-outline-toggle" variant="neutral" disabled={destinationDirty || guideAppearance.dirty || moving || !!notePlacement || !!noteSettings} onClick={() => setOutlineOpen(true)}>Choose Chapter &amp; Screen</Button>
  </DemoEditorTools>;
  const status = lifecycleOpen ? "Saved Demo review open · Editing paused" : collaboration.stale ? "Draft generation changed · Local proposals retained"
    : collaboration.demoTextNoteSave.unknown ? "Text note position unverified · Check outcome"
    : collaboration.demoTextNote.unknown ? "Text note action unverified · Check outcome"
    : collaboration.demoHighlightSave.unknown ? "Highlight settings unverified · Check outcome"
    : collaboration.demoHighlight.unknown ? "Highlight action unverified · Check outcome"
    : collaboration.demoCtaSave.unknown ? "CTA settings unverified · Check outcome"
    : collaboration.demoCta.unknown ? "CTA action unverified · Check outcome"
    : collaboration.demoScreenReplacement.unknown ? "Screenshot replacement unverified · Check outcome"
    : collaboration.demoGuide.unknown ? "Guide action unverified · Check outcome"
    : collaboration.demoGuideDestination.unknown ? "Guide destination unverified · Check outcome"
    : collaboration.demoChapterMove.unknown ? "Chapter order unverified · Check move outcome"
    : collaboration.demoScreenMove.unknown ? "Screen order unverified · Check move outcome"
    : moving ? "Draft action awaiting confirmation · Editing paused"
    : collaboration.demoTextNoteSave.error || collaboration.demoTextNote.error || collaboration.demoHighlight.error || collaboration.demoHighlightSave.error || collaboration.historyUnavailable || collaboration.demoCtaSave.error || collaboration.demoCta.error || collaboration.demoScreenReplacement.error || collaboration.demoGuide.error || collaboration.demoScreen.error || collaboration.demoChapter.error || collaboration.demoScreenMove.error || collaboration.demoChapterMove.error || collaboration.demoGuideDestination.error ? "Draft action not applied · Review before retrying"
    : cover.pending ? "Unapplied cover · Not saved"
    : Object.keys(proposals).length || collaboration.invalidLabels ? "Text needs correction · Not saved"
    : destinationDirty ? "Destination proposal · Not applied"
    : noteSettings ? "Text note position proposal · Caption autosaves separately"
    : notePlacement ? "Text note placement · Not added"
    : highlightSettings ? "Highlight settings proposal · Not saved"
    : highlightPlacement ? "Highlight placement · Not added"
    : ctaSettings ? "CTA settings proposal · Not saved"
    : ctaPlacement ? "CTA placement · Not added"
    : guidePlacement ? "Guide placement · Not added"
    : guidePosition.dirty ? "Position proposal · Not applied"
    : guideAppearance.dirty ? "Appearance proposal · Not applied"
    : collaboration.error ? "Sync unconfirmed · Check connection"
    : !collaboration.connected ? draft ? "Disconnected · Sync unconfirmed" : "Connecting…"
    : !collaboration.synced ? "Syncing Draft…" : collaboration.pending ? "Saving…" : "All changes saved";
  if (preview.requested) return <DemoPrivatePreview state={preview.state} verified={!insertionDisabled && !collaboration.error}
    outdated={preview.state.status === "ready" && !!draft && JSON.stringify(preview.state.receipt.draft) !== JSON.stringify(draft)}
    onClose={preview.close} onReload={() => void preview.reload()} onFailure={mediaFailure} />;
  if (previewGenerationChanged) return <section className="collection-state"><h1>The Draft was replaced</h1><p>Reopen the current saved Draft before editing or previewing it.</p><Button onClick={onBack}>Reopen saved Draft</Button></section>;
  return <section className="draft-editor demo-draft-editor">
    <DraftEditorHeader kind="demo" title={draft?.title ?? receipt.draft.title} heading={heading} summary={status}
      status={<div className="draft-editor-status" role="status"><strong>{status}</strong>
      {(!collaboration.connected || collaboration.error) && !collaboration.stale && <Button variant="neutral" onClick={collaboration.retry}>Reconnect &amp; check</Button>}
      {collaboration.demoGuideDestination.unknown && !guide && <Button variant="neutral" disabled={collaboration.demoGuideDestination.pending} onClick={() => void collaboration.checkDemoGuideDestination()}>Check destination outcome</Button>}
      {collaboration.demoGuide.unknown && !guideReview && !deletingGuide && <Button variant="neutral" disabled={collaboration.demoGuide.pending} onClick={() => void collaboration.checkDemoGuide()}>Check Guide outcome</Button>}
      {collaboration.demoTextNoteSave.unknown && !noteSettingsReview && <Button variant="neutral" disabled={collaboration.demoTextNoteSave.pending} onClick={()=>void collaboration.checkDemoTextNoteSave()}>Check Text note position outcome</Button>}
      {collaboration.demoTextNote.unknown && !noteReview && !deletingNote && <Button variant="neutral" disabled={collaboration.demoTextNote.pending} onClick={()=>void collaboration.checkDemoTextNote()}>Check Text note outcome</Button>}
      {collaboration.demoHighlight.unknown && !highlightReview && !deletingHighlight && <Button variant="neutral" disabled={collaboration.demoHighlight.pending} onClick={()=>void collaboration.checkDemoHighlight()}>Check Highlight outcome</Button>}
      {collaboration.demoHighlightSave.unknown && !highlightSettingsReview && <Button variant="neutral" disabled={collaboration.demoHighlightSave.pending} onClick={()=>void collaboration.checkDemoHighlightSave()}>Check Highlight settings outcome</Button>}
      {collaboration.demoCta.unknown && !ctaReview && !deletingCta && <Button variant="neutral" disabled={collaboration.demoCta.pending} onClick={() => void collaboration.checkDemoCta()}>Check CTA outcome</Button>}
      {collaboration.demoCtaSave.unknown && !ctaSettingsReview && <Button variant="neutral" disabled={collaboration.demoCtaSave.pending} onClick={() => void collaboration.checkDemoCtaSave()}>Check CTA settings outcome</Button>}
      {collaboration.demoScreenReplacement.unknown && !replacingScreen && <Button variant="neutral" disabled={collaboration.demoScreenReplacement.pending} onClick={() => void collaboration.checkDemoScreenReplacement()}>Check replacement outcome</Button>}
      {collaboration.demoScreen.unknown && <Button variant="neutral" disabled={collaboration.demoScreen.pending} onClick={() => void collaboration.checkDemoScreen()}>Check Screen outcome</Button>}
      {collaboration.demoScreenMove.unknown && <Button variant="neutral" disabled={collaboration.demoScreenMove.pending} onClick={() => void collaboration.checkDemoScreenMove()}>Check Screen move outcome</Button>}
      {collaboration.demoChapterMove.unknown && <Button variant="neutral" disabled={collaboration.demoChapterMove.pending} onClick={() => void collaboration.checkDemoChapterMove()}>Check Chapter move outcome</Button>}
      {collaboration.demoChapter.unknown && <Button variant="neutral" disabled={collaboration.demoChapter.pending} onClick={() => void collaboration.checkDemoChapter()}>Check Chapter outcome</Button>}
    </div>}
      presence={<div className="draft-editor-presence"><span>{collaboration.presence.length ? collaboration.presence.map(person => `${person.name} · ${person.field ? "editing a label" : "here"}`).join("; ")
      : collaboration.connected && collaboration.synced ? "No other editors connected" : "Presence unavailable until connected"}</span>
      <div>{(["undo", "redo"] as const).map(direction => <Button key={direction} variant="neutral"
        disabled={capture.isOpen || cover.pending || moving || !draft || collaboration.stale || !collaboration[direction] || Object.keys(proposals).length > 0 || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)}
        onClick={() => { setNotice(""); setHistoryDirection(direction); void runHistory(direction); }}>{direction === "undo" ? "Undo" : "Redo"}</Button>)}</div>
      <small>Your Undo: {collaboration.undo}/100 grouped actions. Only your edits; held in this browser’s memory.</small>
    </div>}
      help={onHistory && <p id={historyHelpId} className="draft-editor-header-help">Opening saved history ends this editor’s in-memory Undo session. Saved changes remain available in history.</p>}>
      <Button variant="neutral" disabled={capture.isOpen || publication.blocked || unresolved || guidePosition.dirty || guideAppearance.dirty || destinationDirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)} onClick={onBack}>Back to saved Draft</Button>
      <DraftActionsMenu kind="demo" key={`${actorUserId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`}
        renameDisabled={renameDisabled} onRename={() => {
          if (renameDisabled || inspectorSuspended) return false;
          if (window.matchMedia("(max-width: 700px)").matches) {
            titleFocusScope.current = inspectorScope;
            setSelected("draft"); setInspectorOpen(true); return true;
          }
          if (!focusTitle()) return false;
          setSelected("draft"); return true;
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
      <Button disabled={publication.blocked || insertionDisabled || !!collaboration.error || !orderedScreens.length} onClick={preview.open}>Preview Demo</Button>
      {publication.toolbar}
    </DraftEditorHeader>
    {collaboration.stale && <Button className="draft-editor-reopen" variant="neutral" disabled={moving || publication.blocked} onClick={() => setDiscard(true)}>Discard old proposals and reopen current Draft</Button>}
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
    {!draft ? <div className="workspace-card" aria-busy="true"><p>Waiting for the authorized shared Draft…</p><div className="content-skeleton"><div /><div /><div /></div></div>
      : <div className="demo-editor-layout">
        <aside className="workspace-card demo-outline"><h2>Chapters &amp; Screens</h2>{outline}
          <Button disabled={insertionDisabled} onClick={openFinalInsertion}>Add Screen at Demo end</Button>
          <Button variant="neutral" disabled={insertionDisabled} onClick={openChapterInsertion}>Add Chapter</Button>
          <small>Original images remain in this Project’s Media Library.</small>
        </aside>
        <div className="demo-editor-stage">
          <h2 id="demo-selected-heading" tabIndex={-1}>{screen?.title ?? (active?.id === chapter?.id ? chapter?.title : active?.title)}</h2>
          <Button ref={inspectorTrigger} className="demo-inspector-toggle" variant="neutral" aria-haspopup="dialog"
            disabled={inspectorSuspended} onClick={() => { titleFocusScope.current = null; setInspectorOpen(true); }}>Edit details</Button>
          {screen && <p className="content-meta">Chapter {(draft.chapters.indexOf(chapter!) + 1)} · Screen {orderedScreens.findIndex(candidate => candidate.id === screen.id) + 1} of {orderedScreens.length} · {'cardKind' in screen ? `${screen.cardKind === 'welcome' ? 'Welcome' : 'Finish'} card · No image` : `Screenshot ${screen.width} × ${screen.height}`}</p>}
          {active?.id === chapter?.id && <p className="content-meta">Chapter {draft.chapters.indexOf(chapter!) + 1} of {draft.chapters.length} · {chapter!.screens.length ? `${chapter!.screens.length} Screens` : "No Screens"}</p>}
          {screen ? <DemoScreenStage editorZoom editorActions={stageTools} imageRetryKey={noteImageRetry} projectId={receipt.content.projectId} screen={screen} resetKey={`${receipt.content.generation}:${collaboration.stale}`} onFailure={mediaFailure} onReplace={openReplacement} replaceDisabled={insertionDisabled}
            position={guidePosition} appearance={{value:guideAppearance.values,proposed:guideAppearance.dirty}} selectedGuideId={overlay?.id ?? null} onSelectGuide={setSelected} onInspectGuide={selectDetails} onEditPosition={openRectanglePosition} positionDisabled={moving || collaboration.stale || destinationDirty || guideAppearance.dirty || (!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)}
            onReady={(id, ready) => setLoadedScreen(previous => ready ? id : previous === id ? null : previous)}
            textNotePlacement={notePlacement?.screenId===screen.id&&!noteReview&&!collaboration.stale ? {
              rect:notePlacement.rect,onRect:rect=>setNotePlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setNoteReview(true);},
              onCancel:cancelNotePlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:noteSettings?.screenId===screen.id&&!collaboration.stale ? {
              editingNoteId:noteSettings.noteId,rect:noteSettings.rect,onRect:rect=>setNoteSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setNoteSettingsReview(true);},
              onCancel:cancelNoteSettings,disabled:moving||noteSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            highlightPlacement={highlightPlacement?.screenId===screen.id&&!highlightReview&&!collaboration.stale?{
              rect:highlightPlacement.rect,onRect:rect=>setHighlightPlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setHighlightReview(true);},
              onCancel:cancelHighlightPlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:highlightSettings?.screenId===screen.id&&!collaboration.stale?{
              editingHighlightId:highlightSettings.highlightId,rect:highlightSettings.rect,onRect:rect=>setHighlightSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setHighlightSettingsReview(true);},
              onCancel:cancelHighlightSettings,disabled:moving||highlightSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            ctaPlacement={ctaPlacement?.screenId===screen.id&&!ctaReview&&!collaboration.stale ? {
              rect:ctaPlacement.rect,onRect:rect=>setCtaPlacement(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setCtaReview(true);},
              onCancel:cancelCtaPlacement,disabled:moving||!collaboration.connected||!collaboration.synced,
            }:ctaSettings?.screenId===screen.id&&!collaboration.stale ? {
              editingCtaId:ctaSettings.ctaId,rect:ctaSettings.rect,onRect:rect=>setCtaSettings(previous=>previous?{...previous,rect}:null),
              onReview:()=>{if(!moving&&collaboration.connected&&collaboration.synced&&loadedScreen===screen.id)setCtaSettingsReview(true);},
              onCancel:cancelCtaSettings,disabled:moving||ctaSettingsReview||!collaboration.connected||!collaboration.synced,
            }:null}
            placement={guidePlacement?.screenId === screen.id && !guideReview && !collaboration.stale ? {
              point: guidePlacement.point, onPoint: point => setGuidePlacement(previous => previous ? { ...previous, point } : null),
              onReview: () => { if (!moving && collaboration.connected && collaboration.synced && loadedScreen === screen.id) setGuideReview(true); },
              onCancel: cancelGuidePlacement,
            } : null} />
            : <><div className="demo-editor-tools" role="group" aria-label="Demo editing tools">{stageTools}</div><div className="workspace-card demo-empty"><EmptyStateIllustration kind="demos" /><h3>{chapter?.screens.length ? "Choose a Screen to view its screenshot" : `Add the first Screen to ${chapter?.title ?? "this Chapter"}`}</h3>
              <p>Capture a workflow, choose a Project image, or create a Welcome or Finish card.</p><Button disabled={insertionDisabled} onClick={openInsertion}>Add Screen</Button></div></>}
        </div>
        {/* Position controls stay reachable while the narrow details sheet is suspended.
            Desktop keeps the embedded controls and its existing rich-body view. */}
        {noteSettings && textNote && <div className="demo-note-position-narrow">
          <DemoCtaPlacementPanel kind="Text note" rect={noteSettings.rect} editingTitle={textNote.title} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==noteSettings.screenId}
            onCancel={cancelNoteSettings} onReview={()=>setNoteSettingsReview(true)} />
        </div>}
        {notePlacement ? <DemoCtaPlacementPanel kind="Text note" rect={notePlacement.rect} disabled={moving||collaboration.stale||!collaboration.connected||!collaboration.synced||loadedScreen!==notePlacement.screenId}
          onCancel={cancelNotePlacement} onReview={()=>setNoteReview(true)} /> : highlightSettings ? <DemoCtaPlacementPanel kind="Highlight" rect={highlightSettings.rect} editingTitle={highlight?.title??"Highlight"} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==highlightSettings.screenId}
          onCancel={cancelHighlightSettings} onReview={()=>setHighlightSettingsReview(true)} /> : highlightPlacement ? <DemoCtaPlacementPanel kind="Highlight" rect={highlightPlacement.rect} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==highlightPlacement.screenId}
          onCancel={cancelHighlightPlacement} onReview={()=>setHighlightReview(true)} /> : ctaSettings && screen && !('cardKind' in screen) ? <DemoCtaPlacementPanel rect={ctaSettings.rect} editingTitle={cta?.title??"CTA"} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==ctaSettings.screenId}
          onCancel={cancelCtaSettings} onReview={()=>setCtaSettingsReview(true)} /> : ctaPlacement ? <DemoCtaPlacementPanel rect={ctaPlacement.rect} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==ctaPlacement.screenId}
          onCancel={cancelCtaPlacement} onReview={()=>setCtaReview(true)} /> : guidePlacement ? <DemoGuidePlacementPanel point={guidePlacement.point} disabled={moving || !collaboration.connected || !collaboration.synced || loadedScreen !== guidePlacement.screenId}
          onCancel={cancelGuidePlacement} onReview={() => setGuideReview(true)} /> : <DemoGuideDestinationOwner
          key={`${actorUserId}:${receipt.content.projectId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`}
          draft={draft} guide={guide} state={collaboration.demoGuideDestination} connected={collaboration.connected && collaboration.synced}
          disabled={capture.isOpen || cover.pending || moving || collaboration.stale || guidePosition.dirty || guideAppearance.dirty || collaboration.invalidLabels || Object.keys(proposals).length > 0}
          onReview={collaboration.reviewDemoGuideDestination} onApply={collaboration.changeDemoGuideDestination}
          onCheck={() => void collaboration.checkDemoGuideDestination()} onDismiss={collaboration.dismissDemoGuideDestination} onDirty={setDestinationDirty}>
          <DraftEditorInspector kind="demo" title={screen?.id === active?.id ? "Screen details" : active?.id === chapter?.id ? "Chapter details" : active?.title ?? "Demo details"}
            open={inspectorOpen} suspended={inspectorSuspended} keepMounted initialFocus={inspectorInitialFocus}
            interactionActive={!collaboration.stale && inspectorInteraction?.scope === inspectorScope && inspectorInteraction.id === active?.id && inspectorInteraction.busy}
            onOpenChange={open => { titleFocusScope.current = null; setInspectorOpen(open); }} trigger={inspectorTrigger}
            connectionNotice={!collaboration.connected || collaboration.error ? status : undefined}>
          {active?.id === "draft" && <DraftCoverEditor saved={collaboration.getCover()} cover={cover} projectId={receipt.content.projectId} disabled={moving || collaboration.stale || collaboration.invalidLabels || collaboration.pending > 0 || Object.keys(proposals).length > 0 || guidePosition.dirty || guideAppearance.dirty || destinationDirty || !!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings || !collaboration.sourceReady || !!collaboration.error || publication.blocked || publication.overlayOpen || stagedDialogOpen} onFailure={mediaFailure} />}
          {cta && <div className="content-note"><strong>CTA · {cta.title}</strong><p>{cta.accessibleText}</p>{screen && !('cardKind' in screen) && <p>Source rectangle: X {cta.rect.x*100}% · Y {cta.rect.y*100}% · Width {cta.rect.width*100}% · Height {cta.rect.height*100}%</p>}<p>Style: {cta.style} · {describeDemoGuideDestination(draft,cta.id).choice} · {describeDemoGuideDestination(draft,cta.id).target}</p><p>Button text and accessible name save automatically. Preview follows this button’s saved action.</p></div>}
          {(overlay?.type === "highlight" || overlay?.type === "text") && <DemoRetainedGuideReview draft={draft} guide={overlay} />}
          {active?.fields.map(field => {
            const key = labelKey(field.path), id = `demo-label-${key.replaceAll(":", "-")}`;
            const nativeValue = collaboration.getLabelValue(field.path);
            const preparingBody = field.path.type === "guide" && field.path.field === "body" && nativeValue === null;
            const value = proposals[key] ?? nativeValue ?? field.value;
            const noteName = field.path.type === "text-note";
            const attributes = { id, value, maxLength: noteName ? field.maximum * 2 : field.maximum, disabled: moving || collaboration.stale || preparingBody,
              "aria-invalid": !!errors[key] || (!field.optional && !value.trim()), "aria-describedby": `${id}-help${errors[key] ? ` ${id}-error` : ""}`,
              onFocus: () => collaboration.focus(field.path), onBlur: () => collaboration.focus(null),
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => edit(field, event.target.value) };
            return <div className="draft-label-field" key={key}><label htmlFor={id}>{field.label}{field.optional ? " (optional)" : ""}</label>
              {field.path.field === "title" ? <Input {...attributes} /> : <Textarea {...attributes} />}
              <small id={`${id}-help`}>{preparingBody ? "Waiting for the body editor to connect…" : `${(noteName ? Array.from(value).length : value.length).toLocaleString("en")}/${field.maximum.toLocaleString("en")} characters. ${errors[key] ? "Local text; not saved. Your text is retained for correction." : !collaboration.connected || !collaboration.synced ? "Local text; save not confirmed. Keep this editor open while reconnecting." : "Changes save automatically."}`}
                {field.path.type === "guide" && field.path.field === "body" && " Keep instructions short. Plain text; line breaks are retained."}</small>
              {errors[key] && <p className="form-error" role="alert" id={`${id}-error`}>{errors[key]}</p>}</div>;
          })}
          {screen && 'cardKind' in screen && active?.id === screen.id && (cardBody ? <DemoCardBodyEditor
            key={`${receipt.content.generation}:${screen.id}`} body={cardBody} screenId={screen.id}
            connected={collaboration.connected && collaboration.synced} stale={collaboration.stale} disabled={moving}
            onViewInteractionChange={onInspectorInteraction}
            onBoundary={collaboration.boundary} onFocus={focused=>collaboration.focusBody(focused?screen.id:null)}
            onUndo={()=>{if(!Object.keys(proposals).length){setHistoryDirection("undo");void runHistory("undo");}}}
            onRedo={()=>{if(!Object.keys(proposals).length){setHistoryDirection("redo");void runHistory("redo");}}} />
            : <p className="content-note" role="status">Waiting for the card body editor to connect…</p>)}
          {textNote && (textNoteBody ? <DemoTextNoteBodyEditor
            key={`${receipt.content.generation}:${textNote.id}`} body={textNoteBody} noteId={textNote.id}
            connected={collaboration.connected && collaboration.synced} stale={collaboration.stale} disabled={moving}
            onViewInteractionChange={onInspectorInteraction}
            onBoundary={collaboration.boundary} onFocus={focused => collaboration.focusBody(focused ? textNote.id : null)}
            onUndo={() => { if (!Object.keys(proposals).length) { setHistoryDirection("undo"); void runHistory("undo"); } }}
            onRedo={() => { if (!Object.keys(proposals).length) { setHistoryDirection("redo"); void runHistory("redo"); } }} />
            : <p role="status">Waiting for the Text note body editor to connect…</p>)}
          {guide && <DemoGuidePositionFields guide={guide} position={guidePosition} disabled={capture.isOpen || cover.pending || moving || collaboration.stale || destinationDirty || guideAppearance.dirty} />}
          {guide && <DemoGuideDestinationFields />}
          {guide && <DemoGuideAppearanceFields appearance={guideAppearance} disabled={capture.isOpen || cover.pending || moving||collaboration.stale||guidePosition.dirty||destinationDirty||(!!guidePlacement || !!ctaPlacement || !!ctaSettings || !!highlightPlacement || !!highlightSettings || !!notePlacement || !!noteSettings)} connected={collaboration.connected&&collaboration.synced} />}
          {guide && <Button variant="danger" disabled={insertionDisabled} onClick={openGuideDeletion}>Delete Guide</Button>}
          {noteSettings && textNote && <div className="demo-note-position-proposal">
            <DemoCtaPlacementPanel embedded kind="Text note" rect={noteSettings.rect} editingTitle={textNote.title} disabled={moving||!collaboration.connected||!collaboration.synced||loadedScreen!==noteSettings.screenId}
              onCancel={cancelNoteSettings} onReview={()=>setNoteSettingsReview(true)} />
          </div>}
          {textNote && <Button id={`demo-edit-text-note-${textNote.id}`} ref={editNoteTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openNoteSettings}>Edit Text note position</Button>}
          {textNote && <Button variant="danger" disabled={insertionDisabled} onClick={openNoteDeletion}>Delete Text note</Button>}
          {highlight && <Button id={`demo-edit-highlight-${highlight.id}`} ref={editHighlightTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openHighlightSettings}>Edit Highlight</Button>}
          {highlight && <Button variant="danger" disabled={insertionDisabled} onClick={openHighlightDeletion}>Delete Highlight</Button>}
          {cta && screen && <Button ref={editCtaTrigger} variant="neutral" disabled={insertionDisabled||loadedScreen!==screen?.id} onClick={openCtaSettings}>{'cardKind' in screen?'Edit action':'Edit position & action'}</Button>}
          {cta && screen && !('cardKind' in screen) && <Button variant="danger" disabled={insertionDisabled} onClick={openCtaDeletion}>Delete CTA</Button>}
          {!guide && guidePosition.error && <p className="form-error" role="alert">{guidePosition.error}</p>}
          {navigation && <DemoNavigationIssues draft={draft} issues={navigation.issues} />}
          {screen && <div className="demo-overlay-summary">{screen.overlays.length ? <><strong>Overlays</strong>
            <ol>{screen.overlays.map(guide => <li key={guide.id}>{guide.type === "highlight" || guide.type === "text" ? <DemoRetainedGuideReview draft={draft} guide={guide} /> : <>{guide.title} · {describeDemoGuideDestination(draft, guide.id).choice} · {describeDemoGuideDestination(draft, guide.id).target}{guide.type === "guide" ? <DemoGuideBody body={guide.body} /> : <span> · CTA · {guide.style}</span>}</>}</li>)}</ol>
            <p>Select an overlay in Contents to inspect it. Overlay controls also open from the screenshot.</p></> : <><strong>No Overlays on this Screen</strong><p>New Library Screens start with the screenshot only.</p></>}</div>}
          {active?.id === chapter?.id && chapter?.screens.length === 0 && <div className="demo-overlay-summary"><strong>No Screens in this Chapter</strong><p>Add a Project image or an authored card.</p></div>}
          {screen && <Button className="demo-insert-narrow" disabled={insertionDisabled} onClick={openInsertion}>Add Screen</Button>}
          <Button className="demo-insert-narrow" variant="neutral" disabled={insertionDisabled} onClick={openChapterInsertion}>Add Chapter</Button>
        </DraftEditorInspector></DemoGuideDestinationOwner>}
      </div>}
    <Dialog open={outlineOpen} onOpenChange={setOutlineOpen}><DialogContent><DialogTitle>Chapters &amp; Screens</DialogTitle><DialogDescription>Choose Draft details, a Chapter, a Screen or an overlay.</DialogDescription>{outline}<Button disabled={insertionDisabled} onClick={openFinalInsertion}>Add Screen at Demo end</Button></DialogContent></Dialog>
    {noteReview&&notePlacement&&draft&&<DemoTextNoteInsertDialog key={`${receipt.content.id}:${receipt.content.generation}:${notePlacement.screenId}`} draft={draft} screenId={notePlacement.screenId} rect={notePlacement.rect} state={collaboration.demoTextNote}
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
      onClose={cancelNoteSettings} />}
    {deletingNote&&draft&&<DemoTextNoteDeleteDialog key={`${receipt.content.id}:${receipt.content.generation}:${deletingNote}`} draft={draft} noteId={deletingNote} state={collaboration.demoTextNote}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced} onPrepare={collaboration.reviewDemoTextNoteDeletion}
      onDelete={async review=>{await collaboration.deleteDemoTextNote(review.note.id,review.placement,review.revision,review.note);ownNotes.current.set(review.note.id,review.placement.screenId);
        const current=collaboration.currentDraft();if(current?.kind==="demo")setSelected(previous=>previous===review.note.id?current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft":previous);
        focusDeleted.current=true;setNotice("Text note deleted. Its full name, rich body and rectangle remain in Undo and history.");}}
      onCheck={()=>void collaboration.checkDemoTextNote()} onReview={collaboration.dismissDemoTextNote}
      onClose={()=>{collaboration.dismissDemoTextNote();setDeletingNote(null);}} />}
    {highlightSettingsReview&&highlightSettings&&draft&&<DemoHighlightSaveDialog key={`${receipt.content.id}:${receipt.content.generation}:${highlightSettings.highlightId}`} draft={draft} highlightId={highlightSettings.highlightId} rect={highlightSettings.rect} state={collaboration.demoHighlightSave}
      stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===highlightSettings.screenId}
      onRect={rect=>setHighlightSettings(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoHighlightSave}
      onSave={async(id,before,after,revision)=>{await collaboration.changeDemoHighlightSave(id,before,after,revision);setSelected(id);if (!positionInvoker.current?.element?.closest('.demo-editor-tools,[data-demo-overlay-id]')) focusInserted.current={id,type:"highlight"};setNotice("Highlight settings saved.");}}
      onCheck={()=>void collaboration.checkDemoHighlightSave()} onReview={collaboration.dismissDemoHighlightSave}
      onClose={saved=>{if(!saved){cancelHighlightSettings();return;}collaboration.dismissDemoHighlightSave();setHighlightSettingsReview(false);setHighlightSettings(null);restorePositionInvoker(editHighlightTrigger.current);}} />}
    {deletingHighlight&&draft&&<DemoHighlightDeleteDialog key={`${receipt.content.id}:${receipt.content.generation}:${deletingHighlight}`} draft={draft} highlightId={deletingHighlight} state={collaboration.demoHighlight} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced}
      onPrepare={collaboration.reviewDemoHighlightDeletion} onDelete={async review=>{
        await collaboration.deleteDemoHighlight(review.highlight.id,review.placement,review.revision,review.highlight);
        ownHighlights.current.set(review.highlight.id,review.placement.screenId);
        const current=collaboration.currentDraft();if(current?.kind==="demo")setSelected(previous=>previous===review.highlight.id?current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft":previous);
        focusDeleted.current=true;setNotice("Highlight deleted. Its full settings remain in Undo and history.");
      }} onCheck={()=>void collaboration.checkDemoHighlight()} onReview={collaboration.dismissDemoHighlight} onClose={()=>{collaboration.dismissDemoHighlight();setDeletingHighlight(null);}} />}
    {highlightReview&&highlightPlacement&&draft&&<DemoHighlightInsertDialog key={`${receipt.content.id}:${receipt.content.generation}:${highlightPlacement.screenId}`} draft={draft} screenId={highlightPlacement.screenId} rect={highlightPlacement.rect} state={collaboration.demoHighlight} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===highlightPlacement.screenId}
      onRect={rect=>setHighlightPlacement(previous=>previous?{...previous,rect}:null)} onPrepare={collaboration.reviewDemoHighlightInsertion}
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
      }} />}
    {deletingCta&&draft&&<DemoCtaDeleteDialog draft={draft} ctaId={deletingCta} state={collaboration.demoCta} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced}
      onPrepare={collaboration.reviewDemoCtaDeletion} onDelete={async review=>{
        await collaboration.deleteDemoCta(review.cta.id,review.placement,review.revision,review.cta);
        ownCtas.current.set(review.cta.id,review.placement.screenId);
        const current=collaboration.currentDraft();
        if(current?.kind==="demo")setSelected(previous=>previous===review.cta.id?current.chapters.some(chapter=>chapter.screens.some(screen=>screen.id===review.placement.screenId))?review.placement.screenId:"draft":previous);
        focusDeleted.current=true;setNotice("CTA removed from the Draft. Its full content remains in Undo and history.");
      }} onCheck={()=>void collaboration.checkDemoCta()} onReview={collaboration.dismissDemoCta} onClose={()=>{collaboration.dismissDemoCta();setDeletingCta(null);}} />}
    {ctaReview&&ctaPlacement&&draft&&<DemoCtaInsertDialog draft={draft} screenId={ctaPlacement.screenId} rect={ctaPlacement.rect} state={collaboration.demoCta} stale={collaboration.stale} connected={collaboration.connected&&collaboration.synced&&loadedScreen===ctaPlacement.screenId}
      onPrepare={collaboration.reviewDemoCtaInsertion} onCreate={async(input,anchor,revision)=>{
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
      onPrepare={collaboration.reviewDemoGuideInsertion} onCreate={async (input, anchor, revision) => {
        const id = await collaboration.createDemoGuide(input, anchor, revision);
        ownGuides.current.set(id, anchor.screenId); setSelected(id); focusInserted.current = { id, type: "guide" }; setNotice("Guide added at the reviewed point and position.");
      }} onCheck={() => void collaboration.checkDemoGuide()} onReview={collaboration.dismissDemoGuide}
      onClose={() => { collaboration.dismissDemoGuide(); setGuideReview(false); setGuidePlacement(null); }} />}
    {draft && <DemoScreenInsertionDialogs draft={draft} placement={placement} screenChoice={screenChoice} projectId={receipt.content.projectId}
      contentId={receipt.content.id} generation={receipt.content.generation} collaboration={collaboration} returnFocus={insertionReturnFocus}
      onFailure={mediaFailure} onChoose={setScreenChoice} onCapture={() => { if (!placement || !capture.canOpen || !capture.open(placement, insertionReturnFocus)) return false; setPlacement(null); return true; }} captureDisabled={!capture.canOpen}
      onClose={() => setPlacement(null)} onCreated={(id, message) => { focusInserted.current = { id, type: "screen" }; setSelected(id); setNotice(message); }} />}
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
    <Dialog open={discard} onOpenChange={setDiscard}><DialogContent><DialogTitle>Discard local proposals?</DialogTitle><DialogDescription>This discards the old proposals retained in this page and reopens the current saved Draft. It does not overwrite the newer Draft.</DialogDescription>
      <Button variant="neutral" onClick={() => setDiscard(false)}>Keep local proposals</Button><Button variant="danger" disabled={moving || publication.blocked} onClick={() => { if (moving || publication.blocked) return; cover.discard(); guarded.current = false; onBack(); }}>Discard and reopen</Button>
    </DialogContent></Dialog>
    {publication.dialog}
    {publication.reader}
  </section>;
}
