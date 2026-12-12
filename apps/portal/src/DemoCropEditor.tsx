import { useLayoutEffect, useRef, useState, type KeyboardEvent, type CSSProperties } from 'react';
import { demoCropAffectedOverlays, type DemoScreenshotScreen, type DocumentCrop } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Maximize2, RotateCcw, Redo2, Save, Trash2, Undo2, X } from 'lucide-react';
import { CropStage } from './CropStage';
import { DemoCropOverlays } from './DemoCropOverlays';
import { AnnotationHistory } from './annotation-history';
import './demo-crop-editor.css';

type Props = {
  screen: DemoScreenshotScreen;
  src: string;
  initialCandidate: DocumentCrop | null;
  disabled: boolean;
  stale: boolean;
  reviewRequired: boolean;
  dismissDisabled: boolean;
  error: string;
  onSave: (candidate: DocumentCrop | null, removeOverlayIds?: string[]) => void;
  onClose: () => void;
  onReviewCurrent: (candidate: DocumentCrop | null) => void;
  onFailed: (currentAttempt: () => boolean) => void;
};

/** A private crop on the full source; only explicit Save reaches the owner. */
export function DemoCropEditor(props: Props) {
  const [history] = useState(() => new AnnotationHistory(props.initialCandidate));
  const [, render] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false);
  const [gesturing, setGesturing] = useState(false);
  const [confirmation, setConfirmation] = useState<{crop:DocumentCrop;ids:string[]}|null>(null);
  const cancelRemoval = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const live = useRef(true), imageAttempt = useRef(attempt);
  imageAttempt.current = attempt;
  useLayoutEffect(() => {
    live.current = true;
    heading.current?.focus({ preventScroll: true });
    return () => { live.current = false; };
  }, []);
  const currentAttempt = () => live.current && imageAttempt.current === attempt;
  const freshReview = props.stale || props.reviewRequired;
  const blocked = props.disabled || freshReview || !loaded || failed;
  const locked = blocked || !!confirmation;
  const value = history.value;
  const changed = JSON.stringify(value) !== JSON.stringify(props.screen.crop ?? null);
  const affected = demoCropAffectedOverlays(props.screen,value);
  function save() {
    if (blocked || gesturing || !changed) return;
    if (value && affected.length) setConfirmation({crop:structuredClone(value),ids:affected.map(overlay=>overlay.id)});
    else props.onSave(value);
  }
  function paint() { render(count => count + 1); }
  function historyKey(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); event.stopPropagation();
      if (!locked && !gesturing) { history[event.shiftKey ? 'redo' : 'undo'](); paint(); }
    }
    if (event.key === 'Escape' && !event.defaultPrevented && !gesturing && !props.dismissDisabled) {
      event.preventDefault(); event.stopPropagation(); props.onClose();
    }
  }
  return <section className="demo-crop-editor" aria-label="Crop Screen" onKeyDown={historyKey}>
    <header className="demo-crop-editor-toolbar">
      <div><h3 ref={heading} tabIndex={-1}>Crop Screen</h3><p>Drag to select an area. Drag the area to move it, or its corners to resize.</p></div>
      <div className="demo-crop-editor-actions" role="group" aria-label="Crop actions">
        <IconButton label="Remove crop" variant="neutral" disabled={locked || !value || gesturing} onClick={() => { history.change(null); history.commit(); paint(); }}><Maximize2 /></IconButton>
        <IconButton label="Undo crop adjustment" variant="neutral" disabled={locked || !history.undoCount || gesturing} onClick={() => { history.undo(); paint(); }}><Undo2 /></IconButton>
        <IconButton label="Redo crop adjustment" variant="neutral" disabled={locked || !history.redoCount || gesturing} onClick={() => { history.redo(); paint(); }}><Redo2 /></IconButton>
        <span className="demo-crop-action-divider" />
        <IconButton label="Cancel crop" variant="neutral" disabled={props.dismissDisabled} onClick={props.onClose}><X /></IconButton>
        <IconButton label="Save crop" disabled={locked || !changed || gesturing} onClick={save}><Save /></IconButton>
      </div>
    </header>
    {props.error && <p role="alert" className="form-error">{props.error}</p>}
    {freshReview && <div className="demo-crop-editor-warning" role="status"><p>The Screen changed or the previous save was not confirmed. Review the current Screen before saving this crop.</p><Button variant="neutral" disabled={props.disabled} onClick={() => props.onReviewCurrent(value)}>Review current Screen</Button></div>}
    <div className="demo-crop-editor-canvas" style={{'--crop-source-aspect':props.screen.width / props.screen.height} as CSSProperties}>
      <CropStage key={attempt} src={`${props.src}&cropImageRetry=${attempt}`} altText={props.screen.altText} annotations={[]} crop={value} source={props.screen} disabled={locked}
        regionName="Demo crop" onBegin={() => { history.begin(); setGesturing(true); }}
        onChange={candidate => { if (!locked) { history.change(candidate); paint(); } }}
        onCommit={() => { history.commit(); setGesturing(false); paint(); }}
        onCancel={() => { history.cancel(); setGesturing(false); paint(); }}
        onLoaded={() => { if (currentAttempt()) setLoaded(true); }}
        onFailed={() => { if (currentAttempt()) { setFailed(true); setLoaded(false); props.onFailed(currentAttempt); } }} />
      {loaded && !failed && <DemoCropOverlays screen={props.screen} />}
      {(!loaded || failed) && <div className="demo-crop-editor-image-status" role="status">
        {failed ? <>The original screenshot could not load.
          <IconButton label="Retry crop image" variant="neutral" disabled={props.disabled} onClick={event => {
            // Retry unmounts immediately. Keep Escape and Tab in Crop without moving focus on load.
            if (document.activeElement === event.currentTarget) heading.current?.focus({ preventScroll: true });
            setLoaded(false); setFailed(false); imageAttempt.current++; setAttempt(imageAttempt.current);
          }}><RotateCcw /></IconButton>
        </> : 'Loading the original screenshot…'}
      </div>}
    </div>
    <p className="demo-crop-editor-help">{value ? `${Math.round(value.width * props.screen.width)} × ${Math.round(value.height * props.screen.height)} px` : 'Full screenshot'} · Original image and overlays are preserved.</p>
    <p className="sr-only">Arrow keys move the selected area one pixel. Shift moves ten pixels. Alt and arrow keys resize. Escape cancels the current drag, or exits crop mode.</p>
    {!gesturing && affected.length > 0 && <p className="demo-crop-editor-warning" role="status">This crop cuts off {affected.length} {affected.length===1?'item':'items'}. Saving will ask you to remove {affected.length===1?'it':'them'}.</p>}
    <Dialog open={!!confirmation} onOpenChange={open=>{if(!open&&!props.dismissDisabled)props.onClose();}}>
      <DialogContent className="demo-crop-confirmation" initialFocus={cancelRemoval} showCloseButton={false}>
        <div className="demo-crop-confirmation-body">
          <DialogTitle>Remove items cut off by this crop?</DialogTitle>
          <DialogDescription>Remove these items and save the crop, or cancel to keep everything unchanged.</DialogDescription>
          <ul>{confirmation&&demoCropAffectedOverlays(props.screen,confirmation.crop).map(overlay=><li key={overlay.id}><strong>{overlay.type==='guide'?'Guide':overlay.type==='highlight'?'Highlight':overlay.type==='text'?'Text note':'CTA button'}:</strong> {overlay.title}</li>)}</ul>
          {freshReview&&<p role="status">The Screen changed. Cancel and review it before continuing.</p>}
        </div>
        <footer className="demo-crop-confirmation-actions">
          <IconButton ref={cancelRemoval} label="No, cancel crop" variant="neutral" disabled={props.dismissDisabled} onClick={props.onClose}><X /></IconButton>
          <IconButton label="Yes, remove items and save crop" variant="danger" disabled={blocked||!confirmation} onClick={()=>{if(!blocked&&confirmation){const reviewed=confirmation;setConfirmation(null);props.onSave(reviewed.crop,reviewed.ids);}}}><Trash2 /></IconButton>
        </footer>
      </DialogContent>
    </Dialog>
  </section>;
}
