import "./demo-dialog-anatomy.css";
import { stepImageEvents } from "./document-clipboard";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, Eye, Image, ListChecks, Plus, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { validateDemoScreenInput, type DemoDraft, type DemoScreenInput, type DemoScreenPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { ProjectImageSourcePicker } from "./ProjectImageSourcePicker";
import { beforeNavigateEvent } from "./navigation";
import type { MediaAsset } from "./media-types";
import type { StructureView } from "./draft-structure-controller";

function snapshot(draft: DemoDraft, chapterId: string) {
  const chapter = draft.chapters.find(chapter => chapter.id === chapterId);
  return chapter ? { id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => ({ id: screen.id, title: screen.title })) } : null;
}

/** The chosen Library record and named gap stay frozen until an explicit review. */
export function DemoScreenInsertDialog({ draft, projectId, uploadScopeKey, placement, state, stale, onPrepare, onCreate, onCheck, onReview, onClose, onFailure, returnFocus }: {
  draft: DemoDraft;
  projectId: string;
  uploadScopeKey: string;
  placement: DemoScreenPlacement;
  state: StructureView;
  stale: boolean;
  onPrepare: (placement: DemoScreenPlacement) => Promise<{ draft: DemoDraft; revision: number; placement: DemoScreenPlacement }>;
  onCreate: (input: DemoScreenInput, placement: DemoScreenPlacement, revision: number, dimensions: { width: number; height: number }) => Promise<string>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
  onFailure: (reason: unknown) => Promise<boolean>;
  returnFocus?: () => HTMLElement | null;
}) {
  const [chapter, setChapter] = useState(() => snapshot(draft, placement.chapterId));
  const [reviewed, setReviewed] = useState(() => ({ ...placement }));
  const [revision, setRevision] = useState<number | null>(null);
  const [selected, setSelected] = useState<MediaAsset | null>(null);
  // A null queue preserves single-click insertion. Queued assets are only proposals
  // until each Screen has its own confirmed position, title and description.
  const [queue, setQueue] = useState<MediaAsset[] | null>(null);
  const [added, setAdded] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [working, setWorking] = useState(false);
  const [pasted, setPasted] = useState<File>();
  const [uploading, setUploading] = useState(false);
  const uploadOpen = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const original = useRef({ title: "", alt: "" });
  const [discard, setDiscard] = useState<"close" | "replace" | "single" | null>(null);
  const [screenTitle, setScreenTitle] = useState("");
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({ title: "", alt: "" });
  const [preview, setPreview] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  const alive = useRef(true), confirmed = useRef(false), busy = useRef(false);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const popup = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const titleInput = useRef<HTMLInputElement>(null), altInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = snapshot(draft, reviewed.chapterId);
  const changed = JSON.stringify(chapter?.screens.map(screen => screen.id)) !== JSON.stringify(current?.screens.map(screen => screen.id));
  const anchorMissing = !current || (reviewed.previousScreenId !== null && !current.screens.some(screen => screen.id === reviewed.previousScreenId));
  const dirty = screenTitle !== original.current.title || alt !== original.current.alt;
  const unfinished = dirty || !!queue?.length;
  function leave(action: "close" | "replace" | "single", approved = false) {
    if (locked || busy.current || uploadOpen.current) return;
    if ((action === "replace" ? dirty : unfinished) && !approved) { setDiscard(action); return; }
    setDiscard(null);
    if (action === "close") onClose();
    else {
      setScreenTitle(original.current.title);
      setAlt(original.current.alt);
      if (queue) setSelected(null);
      if (action === "single") setQueue(null);
      setReviewing(false);
    }
  }
  const locked = state.pending || state.unknown || working || uploading;
  useEffect(() => {
    const guard = (event: Event) => {
      if (!uploadOpen.current && !unfinished && !locked) return;
      event.preventDefault();
      setError(uploadOpen.current ? "Finish or cancel the upload first." : "Save or discard your edits before leaving.");
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!uploadOpen.current && !unfinished && !locked) return;
      event.preventDefault(); event.returnValue = "";
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [unfinished, locked]);
  useEffect(() => {
    if (uploadOpen.current) return;
    const focused = document.activeElement;
    if (!popup.current?.contains(focused) || (focused instanceof HTMLButtonElement && focused.disabled)) heading.current?.focus();
  }, [locked, reviewing]);
  const previous = chapter?.screens.find(screen => screen.id === reviewed.previousScreenId);
  const next = chapter?.screens.find(screen => screen.id === reviewed.nextScreenId);
  const currentIndex = reviewed.previousScreenId === null ? 0 : (current?.screens.findIndex(screen => screen.id === reviewed.previousScreenId) ?? -1) + 1;
  const currentPrevious = current?.screens[currentIndex - 1], currentNext = current?.screens[currentIndex];
  async function reviewPosition(candidate: DemoScreenPlacement) {
    const result = await onPrepare(candidate);
    if (!alive.current) return;
    setChapter(snapshot(result.draft, result.placement.chapterId)); setReviewed({ ...result.placement }); setRevision(result.revision);
    setReviewing(true); onReview();
  }
  async function prepare(refresh: boolean, image = queue ? queue[0] : selected) {
    if (!image || stale || uploadOpen.current || busy.current || state.pending || state.unknown || anchorMissing || !current) return;
    if (queue && !selected) loadImage(image);
    busy.current = true; setWorking(true); setPreparing(true); setError("");
    const candidate = refresh ? { chapterId: current.id, previousScreenId: currentPrevious?.id ?? null, nextScreenId: currentNext?.id ?? null } : { ...reviewed };
    try {
      await reviewPosition(candidate);
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The current insertion position could not be reviewed."); }
    finally { busy.current = false; if (alive.current) { setWorking(false); setPreparing(false); } }
  }
  function choose(asset: MediaAsset) {
    if (stale || uploadOpen.current || state.pending || state.unknown || busy.current) return;
    if (asset.projectId !== projectId || !asset.mimeType.startsWith("image/") || !Number.isSafeInteger(asset.width) || !Number.isSafeInteger(asset.height) || asset.width < 1 || asset.height < 1) {
      setError("Choose an existing image from this Project."); return;
    }
    if (queue) {
      setQueue(previous => previous?.some(item => item.id === asset.id)
        ? previous.filter(item => item.id !== asset.id)
        : [...(previous ?? []), { ...asset }]);
      setSelected(null); setError("");
      return;
    }
    loadImage(asset);
    if (!changed && !anchorMissing && !state.conflict) void prepare(false, asset);
  }
  function loadImage(asset: MediaAsset) {
    // Do not let later Library refreshes alter the chosen geometry or suggested labels.
    const name = asset.title === asset.filename
      ? asset.title.replace(/\.(png|jpe?g|webp|gif)$/i, "").replace(/[_-]+/g, " ").trim()
      : asset.title;
    if (selected?.id !== asset.id) {
      original.current = { title: name || asset.title, alt: asset.altText };
      setScreenTitle(original.current.title);
      setAlt(asset.altText);
    }
    setSelected({ ...asset }); setPreview("loading"); setRetry(value => value + 1);
    setRevision(null); setFieldErrors({ title: "", alt: "" }); setError("");
  }
  function submit() {
    if (!selected || stale || uploadOpen.current || locked || busy.current || changed || state.conflict || anchorMissing || preview !== "ready" || revision === null) return;
    const errors = { title: screenTitle.trim() ? "" : "Give this Screen a title.", alt: alt.trim() ? "" : "Describe the information shown in the screenshot." };
    let input: DemoScreenInput;
    try { input = validateDemoScreenInput({ assetId: selected.id, title: screenTitle, altText: alt }); }
    catch {
      if (!errors.title && !errors.alt) {
        const message = "Use up to 1,000 characters without unsupported characters.";
        try { validateDemoScreenInput({ assetId: selected.id, title: screenTitle, altText: "Test" }); errors.alt = message; }
        catch { errors.title = message; }
      }
      setFieldErrors(errors); (errors.title ? titleInput : altInput).current?.focus(); return;
    }
    busy.current = true; setWorking(true); setError(""); setFieldErrors({ title: "", alt: "" });
    void onCreate(input, { ...reviewed }, revision, { width: selected.width, height: selected.height }).then(async id => {
      if (!alive.current) return;
      if (queue && queue.length > 1) {
        // Advance only on a confirmed create. Review the new exact gap against the
        // saved revision. A peer insertion must interrupt, never reorder, the batch.
        const gap = { ...reviewed, previousScreenId: id };
        setAdded(value => value + 1);
        setQueue(queue.slice(1));
        loadImage(queue[1]!);
        setReviewed(gap);
        setPreparing(true);
        heading.current?.focus();
        try { await reviewPosition(gap); }
        catch (reason) {
          if (alive.current) setError(reason instanceof Error ? reason.message : "Review the next screen position before continuing.");
        } finally { if (alive.current) setPreparing(false); }
        return;
      }
      confirmed.current = true; onClose();
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Screen could not be added."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  return <Dialog open onOpenChange={open => { if (!open) leave("close"); }}>
    <DialogContent ref={popup} {...(!reviewing && !locked && !stale && stepImageEvents(file => {
        if (file) { setPasted(file); setError(""); }
        else setError("Use one PNG, JPEG, WebP or GIF image.");
      }))} className="demo-dialog-anatomy demo-screen-insert-dialog" data-details={reviewing || undefined} initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : returnFocus ? returnFocus() : trigger.current?.isConnected && trigger.current.getClientRects().length
        ? trigger.current : document.getElementById("demo-selected-heading")}>
      <header className="demo-dialog-header"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Screen insertion not confirmed" : preparing ? "Review Screen position" : reviewing ? "Add Screen from Library" : queue ? "Choose Project images" : "Choose a Project image"}</DialogTitle>
      <DialogDescription>{state.unknown ? "Check this exact attempt before adding another Screen."
        : queue && reviewing ? `Image ${added + 1} of ${added + queue.length} · ${added} added. Check the description before adding this screen.`
        : queue ? "Choose images in order. Select one again to remove it."
        : reviewing ? "Check the title and describe what the screenshot shows." : "Choose an image, paste it or drop it here."}</DialogDescription></header>
      <div className="demo-dialog-body">
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before closing this review and reopening the current Draft.</p>}
      {!reviewing && !state.pending && !state.unknown && !working ? <>
        <ProjectImageSourcePicker key={`${projectId}:${uploadScopeKey}:${placement.chapterId}`} projectId={projectId} currentAssetId={null} selected={selected} onChoose={choose} onFailure={onFailure} targetName="Screen" disabled={stale || uploading}
          selectionOrder={queue ? new Map(queue.map((asset, i) => [asset.id, i + 1])) : undefined}
          pastedImage={pasted} onUploadedImage={choose}
          onUploadOpenChange={open => { if (!open) setPasted(undefined); uploadOpen.current = open; setUploading(open); }} />
        {(changed || anchorMissing || state.conflict) && <div className="form-error" role="alert">
          <p>{anchorMissing ? "The reviewed position is unavailable. Cancel and choose a new position." : "The Chapter order changed. Your chosen image is retained; explicitly review its current position."}</p>
          <div className="demo-insertion-review"><div className="demo-reviewed-gap"><strong>Reviewed position · {chapter?.title}</strong>
            <p>{previous ? `After “${previous.title}”` : "At the start"}</p><p>{next ? `Before “${next.title}”` : "At the end"}</p></div>
            {!anchorMissing && <div className="demo-reviewed-gap"><strong>Current position for review · {current?.title}</strong>
              <p>{currentPrevious ? `After “${currentPrevious.title}”` : "At the start"}</p><p>{currentNext ? `Before “${currentNext.title}”` : "At the end"}</p></div>}</div>
          {!anchorMissing && <Button variant="neutral" disabled={stale || locked || !(queue ? queue.length : selected)} onClick={() => void prepare(true)}>Review current position</Button>}
        </div>}

      </> : <>
        <div className="demo-insertion-review">
          {selected && <figure className="demo-candidate-preview" aria-busy={preview === "loading"}>
            {preview === "failed" ? <div role="alert"><p>The image preview could not be loaded.</p><Button variant="neutral" disabled={locked} onClick={() => { setPreview("loading"); setRetry(value => value + 1); }}>Retry image preview</Button></div>
              : <img key={`${selected.id}:${retry}`} src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(selected.id)}/thumbnail?v=${retry}`} alt="Selected Screen preview"
                onLoad={() => setPreview("ready")} onError={() => { setPreview("failed"); void onFailure(new Error("The Screen preview could not be loaded.")).catch(() => {}); }} />}
            <figcaption>{selected.filename} · {selected.width} × {selected.height}</figcaption>
            {preview === "loading" && <p role="status">Loading image preview…</p>}
          </figure>}
          <small role="status">{chapter?.title} · {previous ? `After “${previous.title}”` : next ? `Before “${next.title}”` : "First screen"}</small>
        </div>
        {!locked && (changed || anchorMissing || state.conflict || revision === null) && <div className="form-error" role="alert"><p>{anchorMissing ? "The reviewed position is unavailable. Cancel and choose a new position." : "The Draft changed. Your reviewed position and chosen image are retained."}</p>
          {!anchorMissing && <div className="demo-reviewed-gap"><strong>Current position for review · {current?.title}</strong>
            <p>{currentPrevious ? `After “${currentPrevious.title}”` : "At the start"}</p><p>{currentNext ? `Before “${currentNext.title}”` : "At the end"}</p></div>}
          {!anchorMissing && <Button variant="neutral" disabled={stale || locked} onClick={() => void prepare(true)}>Review current position</Button>}</div>}
        {state.unknown ? <><div className="demo-reviewed-gap"><strong>Retained Screen title</strong><p>{screenTitle}</p></div>
          <div className="demo-reviewed-gap"><strong>Reviewed screenshot description</strong><p>{alt}</p></div>
          <div className="content-note" role="status"><strong>Editing is paused</strong><p>Check the outcome before adding another copy.</p></div></> : <><Field id="demo-new-title" label="Screen title (required)" error={fieldErrors.title}>
          <Input id="demo-new-title" ref={titleInput} disabled={stale || locked} value={screenTitle} maxLength={1000} required aria-invalid={!!fieldErrors.title} aria-describedby={fieldErrors.title ? "demo-new-title-error" : undefined}
            onChange={event => { setScreenTitle(event.target.value); setFieldErrors(previous => ({ ...previous, title: "" })); }} />
        </Field>
        <Field id="demo-new-alt" label="Screen alt text (required)" error={fieldErrors.alt} help="Describe the important details for someone who cannot see the image.">
          <Textarea id="demo-new-alt" ref={altInput} disabled={stale || locked} value={alt} maxLength={1000} required aria-invalid={!!fieldErrors.alt} aria-describedby={`demo-new-alt-help${fieldErrors.alt ? " demo-new-alt-error" : ""}`}
            onChange={event => { setAlt(event.target.value); setFieldErrors(previous => ({ ...previous, alt: "" })); }} />
        </Field></>}


      </>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <footer className="demo-dialog-actions">
        {!reviewing && !state.unknown && !working && !state.pending && (queue
          ? <IconButton label="Switch to single selection" variant="neutral" disabled={stale || locked} onClick={() => leave("single")}><ListChecks /></IconButton>
          : <Button variant="neutral" disabled={stale || locked} onClick={() => { setQueue(selected ? [selected] : []); setSelected(null); }}>
            <ListChecks aria-hidden="true" />Select multiple
          </Button>)}
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={() => leave("close")}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check Screen outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : !reviewing && !state.pending && !working ? queue
            ? <Button disabled={stale || locked || !queue.length || changed || anchorMissing || state.conflict} onClick={() => void prepare(false)}>Review ({queue.length})</Button>
            : selected && <IconButton label="Review selected image" disabled={stale || locked || changed || anchorMissing || state.conflict} onClick={() => void prepare(false)}><Eye /></IconButton>
          : <>
            <IconButton label={queue ? "Change remaining images" : "Choose another image"} variant="neutral" disabled={stale || locked} onClick={() => leave("replace")}><Image /></IconButton>
            {queue ? <Button disabled={stale || locked || changed || state.conflict || anchorMissing || preview !== "ready" || revision === null} onClick={submit}>
              {preparing ? "Reviewing…" : working ? "Adding…" : queue.length > 1 ? "Add and continue" : "Add Screen"}
            </Button> : <IconButton label={preparing ? "Reviewing position…" : state.pending || working ? "Adding Screen…" : "Add Screen"} disabled={stale || locked || changed || state.conflict || anchorMissing || preview !== "ready" || revision === null} onClick={submit}><Plus /></IconButton>}
          </>}
      </footer>
      {discard && <Dialog open onOpenChange={open => { if (!open) setDiscard(null); }}>
        <DialogContent>
          <DialogTitle>{discard !== "replace" && queue?.length ? "Discard remaining images?" : "Discard screenshot edits?"}</DialogTitle>
          <DialogDescription>{discard !== "replace" && queue?.length
            ? `Your remaining selection and any edits will be lost.${added ? " Screens already added will stay in your draft." : ""}`
            : "Your title and image description have unsaved changes."}</DialogDescription>
          <div className="demo-dialog-actions">
            <Button variant="neutral" onClick={() => setDiscard(null)}>Keep editing</Button>
            <Button disabled={locked} onClick={() => leave(discard, true)}>Discard changes</Button>
          </div>
        </DialogContent>
      </Dialog>}
    </DialogContent>
  </Dialog>;
}
