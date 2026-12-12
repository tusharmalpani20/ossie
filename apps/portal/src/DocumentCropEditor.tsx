import { useEffect, useId, useRef, useState } from "react";
import { Check, Expand, Redo2, Scan, Undo2, X } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { AnnotationHistory } from "./annotation-history";
import { annotationIntersectsCrop } from "./annotation-geometry";
import { CropStage } from "./CropStage";
import { cropProjection } from "./document-crop";
import "./document-crop.css";

export function DocumentCropEditor({
  crop, src, altText, annotations, source, disabled, direct, canSave, paused,
  onLoaded, onFailed, onChange, onCancel, onApply,
}: {
  crop?: DocumentCrop;
  src: string;
  altText: string;
  annotations: readonly DocumentAnnotation[];
  source: { width: number; height: number };
  disabled: boolean;
  direct: boolean;
  canSave: boolean;
  paused: boolean;
  onLoaded: () => void;
  onFailed: () => void;
  onChange: (crop: DocumentCrop | null) => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  // Each gesture is undoable here. The surrounding annotation history tracks
  // all completed gestures as a single unfinished edit until Apply or Cancel.
  const [original] = useState(crop ?? null);
  const [history] = useState(() => new AnnotationHistory<DocumentCrop | null>(original));
  const [, render] = useState(0);
  const [dragging, setDragging] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const instructions = useId();
  const value = history.value;
  const changed = JSON.stringify(value) !== JSON.stringify(original);
  const invalid = !!value && !cropProjection(source, value);
  const hidden = value ? annotations.filter(mark => !annotationIntersectsCrop(mark, value)).length : 0;
  const locked = disabled || paused || dragging;
  function focusStage() {
    viewport.current?.querySelector<HTMLElement>(".crop-stage")?.focus({ preventScroll: true });
  }
  useEffect(focusStage, []);
  function update() {
    onChange(history.value);
    render(count => count + 1);
  }
  function action(next: DocumentCrop | null) {
    if (locked) return;
    history.change(next);
    history.commit();
    update();
    focusStage();
  }
  function center() {
    action({ x: .1, y: .1, width: .8, height: .8 });
  }
  function travel(direction: "undo" | "redo") {
    if (locked) return;
    history[direction]();
    update();
  }
  return (
    <div className="document-crop-editor" role="group" aria-label="Crop screenshot" aria-describedby={instructions}
      onKeyDown={event => {
        if (event.key === "Escape" && !dragging && !paused) {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
          event.preventDefault();
          event.stopPropagation();
          travel(event.shiftKey ? "redo" : "undo");
        } else if (event.key === "Enter" && !value && event.target instanceof HTMLElement && event.target.matches(".crop-stage")) {
          event.preventDefault();
          event.stopPropagation();
          center();
        }
      }}>
      <div className="document-inline-annotation-toolbar">
        <div className="document-inline-annotation-tools">
          <IconButton label="Choose central crop" variant="neutral" disabled={locked} onClick={center}><Scan aria-hidden="true" /></IconButton>
          <IconButton label="Remove crop" variant="neutral" disabled={locked || !value} onClick={() => action(null)}><Expand aria-hidden="true" /></IconButton>
          <IconButton label="Undo crop adjustment" variant="neutral" disabled={locked || !history.undoCount} onClick={() => travel("undo")}><Undo2 aria-hidden="true" /></IconButton>
          <IconButton label="Redo crop adjustment" variant="neutral" disabled={locked || !history.redoCount} onClick={() => travel("redo")}><Redo2 aria-hidden="true" /></IconButton>
        </div>
        <div className="document-inline-annotation-tools">
          <IconButton label="Cancel crop" variant="neutral" disabled={dragging || paused} onClick={onCancel}><X aria-hidden="true" /></IconButton>
          <IconButton label={direct ? "Save crop" : "Apply crop"} disabled={locked || !changed || invalid || (direct && !canSave)} onClick={onApply}>
            <Check aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      <div ref={viewport} className="document-crop-viewport-editor" style={{ maxInlineSize: source.width }}>
        <CropStage src={src} altText={altText} annotations={annotations} crop={value} source={source}
          disabled={disabled || paused} onLoaded={onLoaded} onFailed={onFailed}
          onBegin={() => { setDragging(true); history.begin(); }}
          onChange={next => { history.change(next); render(count => count + 1); }}
          onCommit={() => { setDragging(false); history.commit(); update(); }}
          onCancel={() => { setDragging(false); history.cancel(); render(count => count + 1); }}
        />
      </div>
      <p id={instructions} className="content-meta">
        Drag to crop this step. The original stays unchanged.
        <span className="sr-only"> Press Enter on the image to start. Arrow keys move the selection. Alt and arrows resize. Hold Shift for ten pixels. Escape cancels.</span>
      </p>
      {invalid && <p role="alert">Enlarge this crop to preview it.</p>}
      {!dragging && hidden > 0 && <p role="status" className="content-meta">
        {hidden} {hidden === 1 ? "annotation is" : "annotations are"} outside the crop.
      </p>}
    </div>
  );
}
