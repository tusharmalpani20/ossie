import './document-option-dialog.css';
import { ArrowLeft, Plus, RefreshCw, ImagePlus, Eye, FolderOpen } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { useEffect, useRef, useState } from "react";
import { createId, initialDocumentGif, type DocumentDraft, type DocumentBlockPlacement, type DocumentGifInput } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Textarea } from "@ossie/ui/components/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { ProjectMediaPicker } from "./ProjectMediaPicker";
import { documentBlockName } from "./document-block-name";
import type { MediaAsset } from "./media-types";
import type { StructureView } from "./draft-structure-controller";
import "./document-gif-create.css";

function snapshot(draft: DocumentDraft, sectionId: string) {
  const section = draft.sections.find(section => section.id === sectionId);
  return section ? {
    id: section.id, title: section.title,
    blocks: section.blocks.map(block => ({ id: block.id, title: documentBlockName(block) }))
  } : null;
}
const purposes = [{ value: "informative", label: "Informative GIF" }, { value: "decorative", label: "Decorative GIF" }];

/** A static candidate preview and a frozen, explicitly reviewed insertion gap. */
export function DocumentGifCreateDialog({ draft, projectId, placement, state, onCreate, onCheck, onReview, onClose, onFailure, onLibrary }: {
  draft: DocumentDraft;
  projectId: string;
  placement: DocumentBlockPlacement;
  state: StructureView;
  onCreate: (gif: DocumentGifInput, placement: DocumentBlockPlacement) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
  onFailure: (reason: unknown) => Promise<boolean>;
  onLibrary: () => void;
}) {
  const [section, setSection] = useState(() => snapshot(draft, placement.sectionId));
  const [reviewed, setReviewed] = useState(() => ({ ...placement }));
  const [selected, setSelected] = useState<MediaAsset | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [alt, setAlt] = useState("");
  const [decorative, setDecorative] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [preview, setPreview] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  const confirmed = useRef(false), alive = useRef(true);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const popup = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null), altInput = useRef<HTMLTextAreaElement>(null);
  const proposal = useRef({ alt, decorative });
  proposal.current = { alt, decorative };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = snapshot(draft, reviewed.sectionId);
  const changed = JSON.stringify(section?.blocks.map(block => block.id)) !== JSON.stringify(current?.blocks.map(block => block.id));
  const anchorMissing = !current || (placement.previousBlockId !== null && !current.blocks.some(block => block.id === placement.previousBlockId));
  const locked = state.pending || state.unknown;
  useEffect(() => {
    const focused = document.activeElement;
    if (!popup.current?.contains(focused) || !focused?.isConnected ||
      (focused instanceof HTMLButtonElement && focused.disabled)) title.current?.focus();
  }, [state.pending, state.unknown, reviewing]);
  const previous = section?.blocks.find(block => block.id === reviewed.previousBlockId);
  const next = section?.blocks.find(block => block.id === reviewed.nextBlockId);
  function reviewPosition() {
    if (!current || locked || anchorMissing) return;
    const index = placement.previousBlockId === null ? 0 : current.blocks.findIndex(block => block.id === placement.previousBlockId) + 1;
    setSection(current);
    setReviewed({ sectionId: current.id, previousBlockId: current.blocks[index - 1]?.id ?? null, nextBlockId: current.blocks[index]?.id ?? null });
    setError(""); onReview();
  }
  function choose(asset: MediaAsset) {
    if (locked) return;
    if (asset.projectId !== projectId || asset.mimeType !== "image/gif") { setError("Choose an existing GIF from this Project."); return; }
    setSelected(asset); setAlt(asset.altText); setDecorative(false); setPreview("loading");
    setFieldError(""); setError("");
  }
  function submit() {
    if (!selected || locked || changed || state.conflict || anchorMissing || preview !== "ready") return;
    const live = proposal.current;
    if (!live.decorative && !live.alt.trim()) {
      setFieldError("Describe the information conveyed by this informative GIF.");
      altInput.current?.focus(); return;
    }
    const gif: DocumentGifInput = { assetId: selected.id, altText: live.alt, ...(live.decorative ? { decorative: true } : {}) };
    try { initialDocumentGif(createId(), gif); }
    catch {
      setFieldError("Use a description of up to 1,000 characters without unsupported characters.");
      altInput.current?.focus(); return;
    }
    setFieldError(""); setError("");
    void onCreate(gif, reviewed).then(() => {
      if (!alive.current) return;
      confirmed.current = true; onClose();
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The GIF could not be added."); });
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent ref={popup} className="document-gif-create-dialog document-option-dialog" initialFocus={title}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected ? trigger.current : null}
      showCloseButton={!locked}>
      <header className="document-option-header"><DialogTitle ref={title} tabIndex={-1}>{state.unknown ? "GIF insertion not confirmed" : reviewing ? "Add GIF at this position" : "Choose a Project GIF"}</DialogTitle>
      <DialogDescription>{state.unknown ? "Check this exact attempt before adding another GIF." : "Choose an existing Project GIF. Its description and purpose stay fixed after insertion."}</DialogDescription></header>
      <div className="document-option-body">
      {!reviewing && !locked ? <>
        <ProjectMediaPicker projectId={projectId} mode="gif" currentAssetId={null} selected={selected} onChoose={choose} onFailure={onFailure} />

      </> : <>
        {selected && <>
          <h3>{selected.title}</h3>
          <p className="content-meta">{selected.width} × {selected.height} · GIF</p>
          {!locked && (preview === "failed" ? <div role="alert">
            <p>The GIF preview could not be loaded. Retry before adding this GIF.</p>
            <Button variant="neutral" onClick={() => { setPreview("loading"); setRetry(value => value + 1); }}>Retry GIF preview</Button>
          </div> : <div className="gif-candidate-preview" aria-busy={preview === "loading"}>
            <img key={`${selected.id}:${retry}`} src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(selected.id)}/thumbnail?v=${retry}`}
              alt="Selected GIF preview" onLoad={() => setPreview("ready")} onError={() => { setPreview("failed"); void onFailure(new Error("The GIF preview could not be loaded.")).catch(() => { }); }} />
            {preview === "loading" && <p role="status">Loading static preview…</p>}
          </div>)}
        </>}
        <p className="content-note" role="status">Proposed GIF in “{section?.title || "the reviewed Section"}”, {previous ? `after “${previous.title}”` : "at the start"}{next ? ` and before “${next.title}”` : ", at the end"}.</p>
        {(changed || anchorMissing) && <p className="form-error" role="alert">{anchorMissing ? "The reviewed position is unavailable. Cancel and choose a new position." : "The block order changed. Your reviewed position is retained."}</p>}
        {(changed || state.conflict) && <Button variant="neutral" disabled={locked || anchorMissing} onClick={reviewPosition}>Review current position</Button>}
        {locked ? <p>{decorative ? "Decorative GIF" : `Informative alt: ${alt}`}</p> : <>
          <Field id="gif-purpose" label="GIF purpose" help="Choose Decorative only when the GIF conveys no instruction or information.">
            <Select items={purposes} value={decorative ? "decorative" : "informative"} onValueChange={value => { setDecorative(value === "decorative"); setFieldError(""); }}>
              <SelectTrigger id="gif-purpose" aria-describedby="gif-purpose-help"><SelectValue /></SelectTrigger>
              <SelectContent>{purposes.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id="gif-alt" label={`GIF alt text${decorative ? "" : " (required)"}`} error={fieldError} help="Describe the information conveyed by the GIF.">
            <Textarea id="gif-alt" ref={altInput} value={alt} required={!decorative} aria-invalid={!!fieldError} aria-describedby={`gif-alt-help${fieldError ? " gif-alt-error" : ""}`} maxLength={1000}
              onChange={event => { setAlt(event.target.value); setFieldError(""); }} />
          </Field>
          <p className="content-meta">Description and purpose stay fixed after insertion.</p>
        </>}
        {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
        {state.unknown && <Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check GIF status</Button>}

      </>}
      {!reviewing && error && <p className="form-error" role="alert">{error}</p>}
    </div>
      {!reviewing && !locked ? (<div className="document-dialog-actions document-option-footer">
          <IconButton variant="neutral" onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton variant="neutral" onClick={() => { onClose(); onLibrary(); }} label={"Open Project Media Library"}><FolderOpen aria-hidden="true" /></IconButton>
          <IconButton disabled={!selected} onClick={() => setReviewing(true)} label={"Review selected GIF"}><Eye aria-hidden="true" /></IconButton>
        </div>) : (<div className="document-dialog-actions document-option-footer">
          <IconButton variant="neutral" disabled={locked} onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton variant="neutral" disabled={locked} onClick={() => setReviewing(false)} label={"Choose another GIF"}><ImagePlus aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || changed || state.conflict || anchorMissing || preview !== "ready" || !!fieldError} onClick={submit} label={state.pending ? "Adding GIF…" : "Add GIF"}><Plus aria-hidden="true" /></IconButton>
        </div>)}
      </DialogContent>
  </Dialog>;
}
