import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { documentCropProjection, type DemoScreenshotScreen, type DocumentCrop } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { DemoCropConsequences } from "./DemoCropConsequences";
import { DemoCropOverlays } from "./DemoCropOverlays";
import { CropStage } from "./CropStage";
import { AnnotationHistory } from "./annotation-history";
import { demoCropFields, demoCropFromFields, type DemoCropFields } from "./demo-crop-candidate";
import "./demo-crop-dialog.css";

export type DemoCropDialogProps = {
  screen: DemoScreenshotScreen;
  src: string;
  disabled: boolean;
  initialCandidate?: DocumentCrop | null;
  initialFields?:DemoCropFields;
  finalFocus?: () => HTMLElement | null;
  stale?: boolean;
  currentScreen?: DemoScreenshotScreen;
  onFailed: (currentAttempt:()=>boolean) => void;
  error?: string;
  reviewRequired?: boolean;
  onRetry: () => void;
  onReviewCurrent: (candidate:DocumentCrop|null,fields:DemoCropFields) => void;
  onClose: () => void;
  onApply: (candidate: DocumentCrop | null) => void;
};
const labels: Record<keyof DemoCropFields, string> = { x: "Left (%)", y: "Top (%)", width: "Width (%)", height: "Height (%)" };
const coordinates = Object.keys(labels) as (keyof DemoCropFields)[];

/** Private candidate history; opening a fresh review requires a fresh component instance. */
export function DemoCropDialog(props: DemoCropDialogProps) {
  const [reviewed] = useState(() => ({ screen: structuredClone(props.screen), src: props.src }));
  const source = reviewed.screen;
  const [history] = useState(() => new AnnotationHistory<DocumentCrop | null>(props.initialCandidate === undefined ? source.crop ?? null : props.initialCandidate));
  const [, render] = useState(0);
  const [fields, setFields] = useState(() => props.initialFields?{...props.initialFields}:demoCropFields(history.value));
  const [invalid, setInvalid] = useState<Partial<Record<keyof DemoCropFields, string>>>({});
  const [attempt, setAttempt] = useState(0);
  const imageAttempt=useRef(0), live=useRef(true);
  useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  const currentImage=()=>live.current&&imageAttempt.current===attempt;
  const [loaded, setLoaded] = useState({ source: false, result: false });
  const [failed, setFailed] = useState(false);
  const [gestureWarning, setGestureWarning] = useState<{crop: DocumentCrop | null} | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const failureReported = useRef(false);
  // A changed prop never silently replaces the source or rebases a private candidate.
  const stale = props.stale || props.src !== reviewed.src || JSON.stringify(props.screen) !== JSON.stringify(source);
  const value = history.value;
  const projection = value ? documentCropProjection(source, value) : null;
  const freshReviewRequired = stale || !!props.reviewRequired;
  const locked = props.disabled || freshReviewRequired || failed || !loaded.source || !loaded.result;
  const numericDirty = JSON.stringify(fields) !== JSON.stringify(demoCropFields(value));
  const changed = JSON.stringify(value) !== JSON.stringify(source.crop ?? null);
  // A changing warning would move the source under the pointer and cancel an
  // otherwise valid frozen-bounds gesture. Refresh consequences after commit.
  const warningCrop = gestureWarning ? gestureWarning.crop : value;
  const excluded = warningCrop ? source.overlays.filter(overlay => overlay.type === "guide" &&
    (overlay.point.x < warningCrop.x || overlay.point.y < warningCrop.y || overlay.point.x > warningCrop.x + warningCrop.width || overlay.point.y > warningCrop.y + warningCrop.height)) : [];

  function paint() {
    setFields(demoCropFields(history.value));
    setInvalid({});
    render(count => count + 1);
  }
  function change(candidate: DocumentCrop | null) {
    if (locked) return;
    history.change(candidate);
    paint();
  }
  function action(candidate: DocumentCrop | null) {
    if (locked) return;
    history.change(candidate);
    history.commit();
    paint();
  }
  function failure() {
    if(!currentImage())return;
    setFailed(true);
    if (!failureReported.current) {
      failureReported.current = true;
      props.onFailed(currentImage);
    }
  }
  function retry() {
    if (props.disabled) return;
    failureReported.current = false;
    setFailed(false);
    setLoaded({ source: false, result: false });
    imageAttempt.current++;
    setAttempt(imageAttempt.current);
    props.onRetry();
  }
  function historyKey(event: KeyboardEvent) {
    // Keep ordinary text-field Undo native; image/control Undo belongs to this dialog.
    if ((event.target as HTMLElement).tagName === "INPUT") {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") event.stopPropagation();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      event.stopPropagation();
      if (!locked) {
        history[event.shiftKey ? "redo" : "undo"]();
        paint();
      }
    }
  }
  function applyFields() {
    if (locked) return;
    const result = demoCropFromFields(fields, source, value);
    setInvalid(result.invalid);
    const first = coordinates.find(key => result.invalid[key]);
    if (first) {
      document.getElementById(`demo-crop-${first}`)?.focus();
      return;
    }
    action(result.crop);
  }
  const aspect = source.width / source.height;
  const cropAspect = projection?.aspectRatio ?? aspect;
  const sourceStyle = { "--demo-crop-aspect": aspect } as CSSProperties;
  const fit = { "--demo-crop-aspect": cropAspect, aspectRatio: cropAspect } as CSSProperties;

  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent className="demo-crop-dialog" initialFocus={heading} onKeyDown={historyKey} showCloseButton={false} finalFocus={props.finalFocus}>
      <header className="demo-crop-heading">
        <DialogTitle ref={heading} tabIndex={-1}>{stale ? "Screen changed during review" : props.reviewRequired ? "Review the current Screen" : failed ? "Screenshot could not load" : "Preview this Screen crop"}</DialogTitle>
        <DialogDescription>{source.title} · {freshReviewRequired || failed ? "your candidate is retained; nothing was applied." : "compare the source with your candidate."}</DialogDescription>
      </header>
      <div className="demo-crop-scroll">
        {props.error&&<p role="alert">{props.error}</p>}
        {stale && <div className="demo-crop-warning" role="status"><strong>Review the current Screen before applying</strong><p>This Screen changed during review. The previous source and candidate remain below. Review fresh values explicitly; nothing is overwritten.</p></div>}
        {!stale && props.reviewRequired && <div className="demo-crop-warning" role="status"><strong>Review the current Screen before applying</strong><p>The previous operation did not confirm this candidate. Read fresh values explicitly before another crop; nothing is retried automatically.</p></div>}
        {stale && <div className="demo-crop-summaries">
          <section><h3>Previous candidate</h3><p>{value ? coordinates.map(key => `${labels[key]} ${demoCropFields(value)[key]}`).join(" · ") : "Full screenshot · no crop"}</p><p>Reviewed: {source.title}</p></section>
          <section><h3>Current saved Screen</h3>{props.currentScreen ? <><p>{props.currentScreen.title}</p><p>{props.currentScreen.crop ? coordinates.map(key => `${labels[key]} ${demoCropFields(props.currentScreen!.crop!)[key]}`).join(" · ") : "Full screenshot · no saved crop"}</p></> : <p>Review the current Screen to read fresh values.</p>}</section>
        </div>}
        {!stale && excluded.length > 0 && <div className="demo-crop-warning" role="status"><strong>{excluded.length === 1 ? "A Guide is outside this crop" : `${excluded.length} Guides are outside this crop`}</strong><ul>{excluded.map(overlay => <li key={overlay.id}>{overlay.type === "guide" && <>“{overlay.title}” keeps its original point at X {overlay.point.x * 100}%, Y {overlay.point.y * 100}%.</>}</li>)}</ul><p>Correct the Guide or revise this crop before Publish.</p></div>}
        <div className="demo-crop-comparison">
          <section><h3>{stale ? "Previously reviewed source" : "Full source"} · {source.width} × {source.height}</h3>
            <div className="demo-crop-source-frame"><div className={`demo-crop-source${failed ? " demo-crop-source-failed" : ""}`} style={sourceStyle}>
              <CropStage key={attempt} src={reviewed.src} altText={source.altText} annotations={[]} crop={value} source={source} disabled={locked}
                onBegin={() => { history.begin(); setGestureWarning({crop: structuredClone(history.value)}); }} onChange={change} onCommit={() => { history.commit(); setGestureWarning(null); paint(); }} onCancel={() => { history.cancel(); setGestureWarning(null); paint(); }}
                onFailed={failure} onLoaded={() => {if(currentImage())setLoaded(old => ({ ...old, source: true }));}} regionName="Demo crop" />
              {!failed && loaded.source && <DemoCropOverlays screen={source}/>}
            </div>
            {/* Recovery controls use the full frame, not the aspect-constrained gesture canvas. */}
            {failed && <div className="demo-crop-image-status"><strong>Could not load the original</strong><Button variant="neutral" disabled={props.disabled} onClick={retry}>Retry image</Button></div>}
            {!failed && !loaded.source && <div className="demo-crop-image-status" role="status">Loading the original…</div>}
            </div>
            <p>{stale ? "Previous review, not current authority. Review the current Screen to resume." : failed ? "The original is unavailable. Retry before adjusting the retained crop." : "Drag the crop or handles. Arrows move one pixel; Shift moves ten; Alt + arrows resize."}</p>
          </section>
          <section><h3>{stale ? "Retained candidate screenshot" : "Candidate screenshot view"}</h3>
            <div className="demo-crop-result">
              {!failed && <div className="demo-crop-result-fit" style={fit}><div className="demo-crop-original-plane" style={projection ? { width:projection.width,height:projection.height,left:projection.left,top:projection.top } : {width:"100%",height:"100%",left:0,top:0}}><img key={attempt} src={reviewed.src} alt={source.altText} draggable={false}
                onError={failure} onLoad={event => {
                  if(!currentImage())return;
                  const image = event.currentTarget;
                  if (image.naturalWidth !== source.width || image.naturalHeight !== source.height) failure();
                  else setLoaded(old => ({ ...old, result: true }));
                }} />{loaded.result && <DemoCropOverlays screen={source} crop={value}/>}</div></div>}
              {(failed || !loaded.result) && <div className="demo-crop-image-status" role="status"><strong>{failed ? "Candidate preview unavailable" : "Loading candidate preview…"}</strong>{failed && <p>Waiting for the original. No substitute preview is shown.</p>}</div>}
            </div>
            <p>Retained Overlays keep their original source positions. This viewport clips their visible parts.</p>
          </section>
        </div>
        {failed && <div className="demo-crop-warning" role="status"><strong>Apply is unavailable</strong><p>The original must load before reviewing this crop. Your saved crop has not changed.</p></div>}
        <div className="demo-crop-local-actions">
          <Button variant="neutral" disabled={locked} onClick={() => action({ x: .1, y: .1, width: .8, height: .8 })}>Choose central crop</Button>
          <Button variant="neutral" disabled={locked || !value} onClick={() => action(null)}>Remove crop</Button>
          <Button variant="neutral" disabled={locked || !history.undoCount} onClick={() => { history.undo(); paint(); }}>Undo ({history.undoCount})</Button>
          <Button variant="neutral" disabled={locked || !history.redoCount} onClick={() => { history.redo(); paint(); }}>Redo ({history.redoCount})</Button>
        </div>
        <section className="demo-crop-precise"><h3>Precise position</h3><div className="demo-crop-fields">{coordinates.map(key => {
          const id = `demo-crop-${key}`;
          return <Field key={key} id={id} label={labels[key]} error={invalid[key]}><Input id={id} inputMode="decimal" value={fields[key]} disabled={locked} aria-invalid={!!invalid[key]} aria-describedby={fieldDescription(id, undefined, invalid[key])} onChange={event => { setFields(old => ({ ...old, [key]: event.target.value })); setInvalid({}); }} /></Field>;
        })}</div><Button variant="neutral" disabled={locked || !numericDirty} onClick={applyFields}>Update candidate</Button></section>
        <DemoCropConsequences screen={source} crop={value}/>
      </div>
      <footer className="demo-crop-footer"><p>{freshReviewRequired ? "Review fresh values explicitly. No automatic retry." : "Apply stages a local candidate. Save crop commits the reviewed change."}</p><div><Button variant="neutral" onClick={props.onClose}>Cancel</Button>{freshReviewRequired ? <Button disabled={props.disabled} onClick={()=>props.onReviewCurrent(structuredClone(value),{...fields})}>Review current Screen</Button> : <Button disabled={locked || !changed || numericDirty || Object.keys(invalid).length > 0 || (!!value && !projection)} onClick={() => props.onApply(structuredClone(value))}>{value ? "Apply crop" : "Apply full screenshot"}</Button>}</div></footer>
    </DialogContent>
  </Dialog>;
}
