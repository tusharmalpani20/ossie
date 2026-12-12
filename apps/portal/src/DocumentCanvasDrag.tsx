import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft } from '@ossie/shared';

type Options = {
  draft: DocumentDraft | null;
  disabled: boolean;
  scopeKey: string;
  onGestureStart: () => boolean;
  onChoose: (blockId: string, snapshot: DocumentDraft, destination: DocumentBlockPlacement) => void;
};
type Gesture = {
  id: string; pointer: number; x: number; y: number; pointerX: number; pointerY: number; active: boolean;
  handle: HTMLButtonElement; canvas: HTMLElement; snapshot: DocumentDraft;
  order: string; scope: string; target: DocumentBlockPlacement | null;
};
const orderKey = (draft: DocumentDraft | null) => JSON.stringify(draft?.sections.map(section => [section.id, section.blocks.map(block => block.id)]) ?? []);
const same = (a: DocumentBlockPlacement, b: DocumentBlockPlacement) => a.sectionId === b.sectionId
  && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Gap markers describe the unchanged canvas; proposals describe the source-excluded order. */
function targetAt(gesture: Gesture, x: number, y: number): DocumentBlockPlacement | null {
  const canvas = gesture.canvas.getBoundingClientRect();
  if (x < Math.max(0, canvas.left) || x > Math.min(innerWidth, canvas.right)
    || y < Math.max(0, canvas.top) || y > Math.min(innerHeight, canvas.bottom)) return null;
  let nearest: { distance: number; placement: DocumentBlockPlacement } | null = null;
  for (const element of gesture.canvas.querySelectorAll<HTMLElement>('[data-canvas-gap-section][data-canvas-gap-after]')) {
    const rect = element.getBoundingClientRect();
    if (!element.checkVisibility() || rect.width <= 0 || rect.bottom < 0 || rect.top > innerHeight) continue;
    // Scroll-clipped gaps must not masquerade as visible destinations.
    let visible = true;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), bounds = parent.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY) && (rect.bottom < bounds.top || rect.top > bounds.bottom)) { visible = false; break; }
    }
    if (!visible) continue;
    const section = gesture.snapshot.sections.find(section => section.id === element.dataset.canvasGapSection);
    if (!section) continue;
    const after = element.dataset.canvasGapAfter || null;
    const originalIndex = after === null ? -1 : section.blocks.findIndex(block => block.id === after);
    if (after !== null && originalIndex < 0) continue;
    const beforeGap = section.blocks.slice(0, originalIndex + 1).filter(block => block.id !== gesture.id);
    const filtered = section.blocks.filter(block => block.id !== gesture.id);
    const placement = { sectionId: section.id, previousBlockId: beforeGap.at(-1)?.id ?? null,
      nextBlockId: filtered[beforeGap.length]?.id ?? null };
    const distance = Math.abs(y - (rect.top + rect.bottom) / 2);
    if (!nearest || distance < nearest.distance) nearest = { distance, placement };
  }
  return nearest?.placement ?? null;
}

/** Pointer dragging chooses an exact destination; the caller owns guarded Draft writes. */
export function useDocumentCanvasDrag(options: Options) {
  const latest = useRef(options); latest.current = options;
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const animation = useRef<number | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DocumentBlockPlacement | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const order = orderKey(options.draft);
  function finish(message = '') {
    const previous = gesture.current; gesture.current = null;
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    if (previous?.handle.hasPointerCapture(previous.pointer)) previous.handle.releasePointerCapture(previous.pointer);
    setDraggingId(null); setDropTarget(null); setAnnouncement(message);
  }
  function current(value: Gesture) {
    return !latest.current.disabled && value.scope === latest.current.scopeKey
      && value.order === orderKey(latest.current.draft) && value.handle.isConnected;
  }
  useEffect(() => { if (gesture.current && !current(gesture.current)) finish('Move cancelled.'); }, [options.disabled, options.scopeKey, order]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && gesture.current) { event.preventDefault(); event.stopPropagation(); finish('Move cancelled.'); }
    };
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      const previous = gesture.current; gesture.current = null;
      if (animation.current !== null) cancelAnimationFrame(animation.current);
      animation.current = null;
      if (previous?.handle.hasPointerCapture(previous.pointer)) previous.handle.releasePointerCapture(previous.pointer);
    };
  }, []);
  function updateTarget(value: Gesture) {
    const target = targetAt(value, value.pointerX, value.pointerY);
    if (target === null ? value.target !== null : value.target === null || !same(target, value.target)) setDropTarget(target);
    value.target = target;
  }
  function scroll() {
    animation.current = null;
    const value = gesture.current;
    if (!value?.active) return;
    if (!current(value)) { finish('Move cancelled.'); return; }
    const bounds = value.canvas.getBoundingClientRect(), page = document.scrollingElement;
    if (page && value.pointerX >= Math.max(0, bounds.left) && value.pointerX <= Math.min(innerWidth, bounds.right)
      && value.pointerY >= 0 && value.pointerY <= innerHeight) {
      const edge = 48;
      const delta = value.pointerY < edge ? -Math.ceil(10 * (1 - value.pointerY / edge))
        : value.pointerY > innerHeight - edge ? Math.ceil(10 * (1 - (innerHeight - value.pointerY) / edge)) : 0;
      // Stay within the canvas and document. The page, rather than the block or
      // insertion menu, owns scrolling in this editor.
      const movement = delta < 0 ? -Math.min(-delta, Math.max(0, -bounds.top), page.scrollTop)
        : Math.min(delta, Math.max(0, bounds.bottom - innerHeight), Math.max(0, page.scrollHeight - innerHeight - page.scrollTop));
      if (movement) window.scrollBy({ top: movement, behavior: 'instant' });
    }
    updateTarget(value);
    if (gesture.current === value) animation.current = requestAnimationFrame(scroll);
  }
  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const value = gesture.current;
    if (!value || event.pointerId !== value.pointer) return;
    if (!current(value)) { finish('Move cancelled.'); return; }
    value.pointerX = event.clientX; value.pointerY = event.clientY;
    if (!value.active) {
      if (Math.hypot(event.clientX - value.x, event.clientY - value.y) < 6) return;
      suppressClick.current = true;
      if (!latest.current.onGestureStart() || !current(value)) { finish(); return; }
      value.active = true; animation.current = requestAnimationFrame(scroll); setDraggingId(value.id); setAnnouncement('Choose a position. Release to move.');
    }
    event.preventDefault();
    updateTarget(value);
  }
  return {
    draggingId, dropTarget, announcement,
    handleProps(blockId: string) {
      return {
        style: { touchAction: 'none' } as const,
        onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
          if (latest.current.disabled || !latest.current.draft || gesture.current || !event.isPrimary || event.button !== 0) return;
          const canvas = event.currentTarget.closest<HTMLElement>('[data-canvas-root], .document-editor-canvas');
          if (!canvas || !latest.current.draft.sections.some(section => section.blocks.some(block => block.id === blockId))) return;
          suppressClick.current = false;
          const snapshot = freeze(structuredClone(latest.current.draft));
          gesture.current = { id: blockId, pointer: event.pointerId, x: event.clientX, y: event.clientY, pointerX: event.clientX, pointerY: event.clientY,
            active: false, handle: event.currentTarget, canvas, snapshot, order: orderKey(snapshot), scope: latest.current.scopeKey, target: null };
          event.currentTarget.setPointerCapture(event.pointerId);
        },
        onPointerMove: move,
        onClickCapture(event: ReactMouseEvent<HTMLButtonElement>) {
          if (suppressClick.current && event.detail > 0) {
            suppressClick.current = false; event.preventDefault(); event.stopPropagation();
          }
        },
        onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
          const value = gesture.current;
          if (!value || value.pointer !== event.pointerId) return;
          const target = value.active && current(value) ? targetAt(value, event.clientX, event.clientY) : null;
          const choose = target && !same(documentBlockPlacement(value.snapshot, value.id), target);
          finish(choose ? 'Position selected.' : value.active ? 'Move cancelled.' : '');
          if (choose && target) latest.current.onChoose(value.id, value.snapshot, target);
        },
        onPointerCancel(event: ReactPointerEvent<HTMLButtonElement>) { if (gesture.current?.pointer === event.pointerId) finish('Move cancelled.'); },
        onLostPointerCapture(event: ReactPointerEvent<HTMLButtonElement>) { if (gesture.current?.pointer === event.pointerId) finish('Move cancelled.'); },
      };
    },
  };
}
