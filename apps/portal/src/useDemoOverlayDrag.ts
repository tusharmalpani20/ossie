import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import type { DemoCtaRect } from '@ossie/shared';
import { DemoCtaRectGesture } from './demo-cta-rectangle';
import type { ImageBounds } from './demo-guide-position';

export type DemoOverlayDragHandlers = Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture' | 'onKeyDown' | 'onClickCapture'>;
type Proposal = { id: string; before: DemoCtaRect; rect: DemoCtaRect };
type Options = {
  resetKey: string; disabled: boolean; bounds(): ImageBounds | null;
  select(id: string): void;
  save?: (id: string, before: DemoCtaRect, after: DemoCtaRect) => Promise<void>;
  onGesture?: (active: boolean) => void;
};
const sameRect = (a: DemoCtaRect, b: DemoCtaRect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
/** Only a completed source-space gesture enters persistence. Clicks and cancelled
 * gestures never save, and a released drag cannot also activate its target. */
export function useDemoOverlayDrag(options: Options) {
  const current = useRef(options); current.current = options;
  const [preview, setPreview] = useState<Proposal | null>(null);
  const [error, setError] = useState('');
  const active = useRef<{ proposal: Proposal; gesture: DemoCtaRectGesture; pointer: number; element: HTMLElement; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false), alive = useRef(true), saving = useRef(false);
  function cancel() {
    const drag = active.current; active.current = null;
    if (drag?.element.hasPointerCapture(drag.pointer)) drag.element.releasePointerCapture(drag.pointer);
    if (drag) current.current.onGesture?.(false);
    if (!saving.current) setPreview(null);
  }
  useEffect(() => { cancel(); }, [options.resetKey, options.disabled]);
  useEffect(() => {
    alive.current = true;
    const changed = () => cancel();
    window.addEventListener('resize', changed); window.addEventListener('scroll', changed, true);
    return () => { alive.current = false; cancel(); window.removeEventListener('resize', changed); window.removeEventListener('scroll', changed, true); };
  }, []);
  async function commit(id: string, before: DemoCtaRect, rect: DemoCtaRect) {
    if (saving.current || !current.current.save || sameRect(before, rect)) { setPreview(null); return; }
    saving.current = true; setError(''); setPreview({ id, before, rect });
    try { await current.current.save(id, before, rect); }
    catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : 'The position could not be saved. Try again.'); }
    finally { saving.current = false; if (alive.current) setPreview(null); }
  }
  function handlers(id: string, rect: DemoCtaRect): DemoOverlayDragHandlers | undefined {
    if (!options.save) return undefined;
    return {
      onPointerDown(event) {
        if (current.current.disabled || saving.current || active.current || event.button !== 0) return;
        const bounds = current.current.bounds(); if (!bounds) return;
        const proposal = { id, before: { ...rect }, rect: { ...rect } };
        active.current = { proposal, gesture: new DemoCtaRectGesture(rect, 'move', bounds, { x: event.clientX, y: event.clientY }), pointer: event.pointerId, element: event.currentTarget, x: event.clientX, y: event.clientY, moved: false };
        suppressClick.current = false;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
        current.current.select(id); current.current.onGesture?.(true);
      },
      onPointerMove(event) {
        const drag = active.current; if (!drag || drag.pointer !== event.pointerId) return;
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 3 && !drag.moved) return;
        drag.moved = true; drag.proposal.rect = drag.gesture.update({ x: event.clientX, y: event.clientY });
        setPreview({ ...drag.proposal }); event.preventDefault(); event.stopPropagation();
      },
      onPointerUp(event) {
        const drag = active.current; if (!drag || drag.pointer !== event.pointerId) return;
        active.current = null; suppressClick.current = drag.moved;
        if (drag.element.hasPointerCapture(event.pointerId)) drag.element.releasePointerCapture(event.pointerId);
        current.current.onGesture?.(false);
        if (drag.moved) { event.preventDefault(); event.stopPropagation(); void commit(id, drag.proposal.before, drag.gesture.update({ x: event.clientX, y: event.clientY })); }
      },
      onPointerCancel() { cancel(); }, onLostPointerCapture() { cancel(); },
      onKeyDown(event) { if (event.key === 'Escape' && active.current) { event.preventDefault(); event.stopPropagation(); cancel(); } },
      onClickCapture(event) { if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation(); } },
    };
  }
  return { preview, error, handlers, cancel, commit,
    propose(id: string, before: DemoCtaRect, rect: DemoCtaRect) { setPreview({ id, before, rect }); },
  };
}
