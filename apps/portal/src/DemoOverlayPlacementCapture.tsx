import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@ossie/ui/components/button';
import type { DemoCtaRect } from '@ossie/shared';
import { pointFromPointer, type GuidePoint, type ImageBounds, type SourceViewport } from './demo-guide-position';
import { nudgeDemoCtaRect } from './demo-cta-rectangle';

export type DemoRectanglePicking = {
  kind: 'Highlight' | 'Text note' | 'CTA';
  rect: DemoCtaRect;
  onRect: (rect: DemoCtaRect) => void;
  onReview: () => void;
  onCancel: () => void;
};
const fullSource: SourceViewport = { x: 0, y: 0, width: 1, height: 1 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The click fallback and keyboard proposal stay inside the visible source crop. */
export function fitPlacementRectangle(rect: DemoCtaRect, point: GuidePoint, crop: SourceViewport): DemoCtaRect {
  const width = Math.min(rect.width, crop.width), height = Math.min(rect.height, crop.height);
  return { x: clamp(point.x, crop.x, crop.x + crop.width - width), y: clamp(point.y, crop.y, crop.y + crop.height - height), width, height };
}
export function drawPlacementRectangle(start: GuidePoint, end: GuidePoint, crop: SourceViewport): DemoCtaRect {
  const width = Math.max(Math.min(.01, crop.width), Math.abs(end.x - start.x));
  const height = Math.max(Math.min(.01, crop.height), Math.abs(end.y - start.y));
  return fitPlacementRectangle({ x: 0, y: 0, width, height }, { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y) }, crop);
}

/** Only a finished gesture hands a rectangle to the parent; tool switches discard it. */
export function DemoOverlayPlacementCapture({ picking, bounds, crop = fullSource, resetKey }: {
  picking: DemoRectanglePicking;
  bounds: () => ImageBounds | null;
  crop?: SourceViewport;
  resetKey: string;
}) {
  const picker = useRef<HTMLButtonElement>(null);
  const help = useId(), current = useRef({ picking, bounds, crop, resetKey }), alive = useRef(true);
  current.current = { picking, bounds, crop, resetKey };
  const [preview, setPreview] = useState<DemoCtaRect | null>(null);
  const [keyboardRect, setKeyboardRect] = useState(() => fitPlacementRectangle(picking.rect, picking.rect, crop));
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const outline = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointerId: number; target: HTMLButtonElement; bounds: ImageBounds; crop: SourceViewport;
    start: GuidePoint; client: GuidePoint; rect: DemoCtaRect; kind: string; resetKey: string } | null>(null);
  function cancelGesture(render = true) {
    const active = gesture.current;
    gesture.current = null;
    if (active?.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    if (render && alive.current) setPreview(null);
  }
  useLayoutEffect(() => {
    cancelGesture();
    setKeyboardRect(fitPlacementRectangle(picking.rect, picking.rect, crop));
    picker.current?.focus({preventScroll:true});
    setKeyboardVisible(!!picker.current?.matches(':focus-visible'));
  }, [resetKey, picking.kind]);
  useLayoutEffect(() => {
    if (keyboardVisible) outline.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [keyboardVisible, keyboardRect]);
  useEffect(() => {
    alive.current = true;
    const cancel = () => cancelGesture();
    window.addEventListener('resize', cancel); window.addEventListener('scroll', cancel, true); window.addEventListener('blur', cancel);
    return () => {
      alive.current = false; cancelGesture(false);
      window.removeEventListener('resize', cancel); window.removeEventListener('scroll', cancel, true); window.removeEventListener('blur', cancel);
    };
  }, []);
  function point(active: NonNullable<typeof gesture.current>, x: number, y: number) {
    const value = pointFromPointer(active.bounds, x, y);
    return { x: clamp(value.x, active.crop.x, active.crop.x + active.crop.width), y: clamp(value.y, active.crop.y, active.crop.y + active.crop.height) };
  }
  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (!alive.current || event.button !== 0 || !event.isPrimary || gesture.current) return;
    const value = current.current, image = value.bounds();
    if (!image) return;
    const active = { pointerId: event.pointerId, target: event.currentTarget, bounds: { ...image }, crop: { ...value.crop },
      start: { x: 0, y: 0 }, client: { x: event.clientX, y: event.clientY }, rect: { ...value.picking.rect }, kind: value.picking.kind, resetKey: value.resetKey };
    try { active.start = point(active, event.clientX, event.clientY); }
    catch { return; }
    event.preventDefault(); event.stopPropagation();
    gesture.current = active; setPreview(null); setKeyboardVisible(false);
    event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
  }
  function update(event: PointerEvent<HTMLButtonElement>, finish = false) {
    const active = gesture.current, value = current.current;
    if (!alive.current || !active || active.pointerId !== event.pointerId || active.target !== event.currentTarget) return;
    event.preventDefault(); event.stopPropagation();
    if (active.kind !== value.picking.kind || active.resetKey !== value.resetKey) { cancelGesture(); return; }
    let end: GuidePoint;
    try { end = point(active, event.clientX, event.clientY); }
    catch { cancelGesture(); return; }
    const dragged = Math.hypot(event.clientX - active.client.x, event.clientY - active.client.y) >= 4;
    const rect = dragged ? drawPlacementRectangle(active.start, end, active.crop) : fitPlacementRectangle(active.rect, active.start, active.crop);
    if (!finish) { setPreview(dragged ? rect : null); return; }
    cancelGesture();
    value.picking.onRect(rect); value.picking.onReview();
  }
  function keyboardPlace() {
    if (!alive.current || gesture.current) return;
    current.current.picking.onRect(keyboardRect); current.current.picking.onReview();
  }
  const displayed = keyboardVisible ? keyboardRect : preview;
  return <div style={{position:'absolute',inset:0,zIndex:20,pointerEvents:'none'}}>
    <Button ref={picker} autoFocus variant="noShadow" aria-label={`Place ${picking.kind}`} aria-describedby={help}
      style={{position:'absolute',inset:0,width:'100%',height:'100%',minWidth:0,minHeight:0,padding:0,border:0,borderRadius:0,background:'transparent',boxShadow:'none',transform:'none',translate:'none',cursor:'crosshair',touchAction:'none',pointerEvents:'auto'}}
      onPointerDown={begin} onPointerMove={event=>update(event)} onPointerUp={event=>update(event,true)}
      onPointerCancel={()=>cancelGesture()} onLostPointerCapture={()=>{if(gesture.current)cancelGesture();}}
      onFocus={event => setKeyboardVisible(!gesture.current && event.currentTarget.matches(':focus-visible'))}
      onBlur={() => setKeyboardVisible(false)}
      onClick={event=>{event.stopPropagation();if(event.detail===0)keyboardPlace();}}
      onKeyDown={event=>{
        const next = nudgeDemoCtaRect(keyboardRect,'move',event.key,event.shiftKey);
        if (next) {
          event.preventDefault(); event.stopPropagation();
          if (!gesture.current) { setKeyboardRect(fitPlacementRectangle(next,next,crop)); setKeyboardVisible(true); }
        }
        else if(event.key==='Enter') { event.preventDefault(); event.stopPropagation(); keyboardPlace(); }
        else if(event.key==='Escape') { event.preventDefault(); event.stopPropagation(); cancelGesture(); current.current.picking.onCancel(); }
      }} />
    {displayed && <div ref={outline} className="demo-cta-placement-outline" aria-hidden="true" style={{
      left: `${(displayed.x-crop.x)/crop.width*100}%`, top: `${(displayed.y-crop.y)/crop.height*100}%`,
      width: `${displayed.width/crop.width*100}%`, height: `${displayed.height/crop.height*100}%`,
    }} />}
    <span id={help} className="sr-only">Drag to draw {picking.kind}, or click to place its default size. Arrow keys move the keyboard rectangle 1%; Shift plus Arrow moves 0.1%. Enter opens settings. Escape cancels placement.</span>
  </div>;
}
