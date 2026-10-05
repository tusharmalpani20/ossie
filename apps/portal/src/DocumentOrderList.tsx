import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { documentOrderDropTarget, type DocumentOrderDropTarget, type DocumentOrderViewport } from './document-order-drop-target';
import './DocumentOrderList.css';

export type DocumentOrderRow = { id: string; label: string };
export type DocumentOrderListProps = {
  rows: DocumentOrderRow[];
  movingId: string;
  disabled: boolean;
  contextKey: string;
  onChoose(gapIndex: number): void;
  onGestureStart?(): boolean;
};
type Gesture = {
  pointerId: number; handle: HTMLButtonElement; rows: DocumentOrderRow[];
  key: string; startX: number; startY: number; x: number; y: number;
  dragging: boolean; target: VisibleDropTarget | null;
};
type VisibleDropTarget = DocumentOrderDropTarget & { markerTop: number };

/** A local exact-gap preview. Saving and keyboard move alternatives belong to the enclosing dialog. */
export function DocumentOrderList(props: DocumentOrderListProps) {
  const { rows, movingId, disabled, contextKey } = props;
  const key = JSON.stringify([contextKey, movingId, rows.map(row => row.id)]);
  const latest = useRef({ ...props, key }); latest.current = { ...props, key };
  const root = useRef<HTMLDivElement>(null), handle = useRef<HTMLButtonElement>(null);
  const rowElements = useRef(new Map<string, HTMLDivElement>());
  const gesture = useRef<Gesture | null>(null), animation = useRef<number | null>(null), focusFrame = useRef<number | null>(null);
  const [preview, setPreview] = useState<{ rows: DocumentOrderRow[]; target: VisibleDropTarget | null } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const help = useId();
  const valid = new Set(rows.map(row => row.id)).size === rows.length && rows.filter(row => row.id === movingId).length === 1;

  function stop(cancelled = true) {
    const active = gesture.current; gesture.current = null;
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    if (active?.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId);
    setPreview(null);
    if (cancelled && active?.dragging) setAnnouncement('Drag cancelled. The chosen position is unchanged.');
  }
  function eligible(active: Gesture) { return active.handle.isConnected && !latest.current.disabled && active.key === latest.current.key; }
  function visibleBounds(viewport: HTMLElement): DocumentOrderViewport {
    const rect = viewport.getBoundingClientRect();
    const bounds = { left: Math.max(0, rect.left), right: Math.min(window.innerWidth, rect.right),
      top: Math.max(0, rect.top), bottom: Math.min(window.innerHeight, rect.bottom) };
    // The review body and shared Dialog may clip a list before its own scroll
    // viewport ends. Captured pointers must not choose gaps under the footer.
    for (let ancestor = viewport.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor), clip = ancestor.getBoundingClientRect();
      if (/^(auto|scroll|hidden|clip)$/.test(style.overflowX)) {
        bounds.left = Math.max(bounds.left, clip.left); bounds.right = Math.min(bounds.right, clip.right);
      }
      if (/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) {
        bounds.top = Math.max(bounds.top, clip.top); bounds.bottom = Math.min(bounds.bottom, clip.bottom);
      }
      // The Dialog is fixed; ancestors outside it do not clip its contents.
      if (ancestor.dataset.slot === 'dialog-content') break;
    }
    return bounds;
  }
  function targetAt(active: Gesture): VisibleDropTarget | null {
    const viewport = root.current?.querySelector<HTMLElement>('[role="list"]');
    if (!viewport) return null;
    const bounds = visibleBounds(viewport);
    const rectangles = active.rows.flatMap(row => {
      const element = rowElements.current.get(row.id), rect = element?.getBoundingClientRect();
      return rect ? [{ id: row.id, top: rect.top, bottom: rect.bottom }] : [];
    });
    const target = documentOrderDropTarget(active.rows.map(row => row.id), movingId, rectangles, bounds, active.x, active.y);
    if (!target) return null;
    const element = rowElements.current.get(target.rowId), rect = element?.getBoundingClientRect();
    const wrapper = element?.parentElement?.getBoundingClientRect();
    if (!rect || !wrapper) return null;
    // Keep the named marker inside the viewport when its target row is clipped.
    const edgeY = target.edge === 'before' ? rect.top - 12 : rect.bottom - 12;
    const markerY = Math.max(bounds.top, Math.min(edgeY, bounds.bottom - 24));
    return { ...target, markerTop: markerY - wrapper.top };
  }
  function describe(active: Gesture, gap: number) {
    const others = active.rows.filter(row => row.id !== movingId);
    return `Position ${gap + 1} of ${active.rows.length}: ${gap === 0 ? 'at the start' : `after ${others[gap - 1]!.label}`}${gap < others.length ? `, before ${others[gap]!.label}` : ', at the end'}.`;
  }
  function update(active: Gesture) {
    if (!eligible(active)) { stop(); return; }
    const target = targetAt(active);
    if (target?.gap !== active.target?.gap || target?.rowId !== active.target?.rowId || target?.edge !== active.target?.edge || target?.markerTop !== active.target?.markerTop) {
      active.target = target;
      setPreview({ rows: active.rows, target });
      setAnnouncement(target === null ? 'Outside an available drop position.' : describe(active, target.gap));
    }
  }
  function scroll() {
    animation.current = null;
    const active = gesture.current;
    if (!active?.dragging) return;
    if (!eligible(active)) { stop(); return; }
    const viewport = root.current?.querySelector<HTMLElement>('[role="list"]');
    if (viewport) {
      const bounds = visibleBounds(viewport);
      if (active.x >= bounds.left && active.x <= bounds.right && active.y >= bounds.top && active.y <= bounds.bottom) {
        const edge = 48;
        const delta = active.y < bounds.top + edge ? -Math.ceil(12 * (1 - (active.y - bounds.top) / edge))
          : active.y > bounds.bottom - edge ? Math.ceil(12 * (1 - (bounds.bottom - active.y) / edge)) : 0;
        viewport.scrollTop += delta;
      }
    }
    update(active);
    if (gesture.current === active) animation.current = requestAnimationFrame(scroll);
  }
  function start(event: ReactPointerEvent<HTMLButtonElement>) {
    if (disabled || !valid || gesture.current || !event.isPrimary || event.button !== 0) return;
    if (latest.current.onGestureStart?.() === false || latest.current.disabled || latest.current.key !== key || !event.currentTarget.isConnected) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true }); // VirtualList retains this focused row during scrolling.
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointerId: event.pointerId, handle: event.currentTarget, rows: rows.map(row => ({ ...row })), key,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false, target: null };
  }
  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.x = event.clientX; active.y = event.clientY;
    if (!eligible(active)) { stop(); return; }
    if (!active.dragging && Math.hypot(active.x - active.startX, active.y - active.startY) < 6) return;
    if (!active.dragging) {
      active.dragging = true; setPreview({ rows: active.rows, target: null });
      animation.current = requestAnimationFrame(scroll);
    }
    update(active);
  }
  function finish(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.x = event.clientX; active.y = event.clientY;
    const gap = active.dragging && eligible(active) ? targetAt(active)?.gap ?? null : null;
    const changed = gap !== null && gap !== active.rows.findIndex(row => row.id === movingId);
    stop(false);
    if (changed) {
      setAnnouncement(`Chosen ${describe(active, gap)} Confirm the move to save it.`);
      latest.current.onChoose(gap);
    } else setAnnouncement('The chosen position is unchanged.');
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => { focusFrame.current = null; if (latest.current.key === active.key) handle.current?.focus({ preventScroll: true }); });
  }
  useLayoutEffect(() => { if (gesture.current && (disabled || !valid || gesture.current.key !== key)) stop(); }, [key, disabled, valid]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape' && gesture.current) { event.preventDefault(); event.stopPropagation(); stop(); } };
    window.addEventListener('keydown', cancel, true);
    return () => {
      window.removeEventListener('keydown', cancel, true);
      const active = gesture.current; gesture.current = null;
      if (animation.current !== null) cancelAnimationFrame(animation.current);
      if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
      if (active?.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId);
    };
  }, []);
  const displayed = preview?.rows ?? rows;
  const target = preview?.target;
  const gap = target?.gap;
  // Anchor to the intersecting target row even when its exact neighbor is
  // offscreen; preview never inserts/reorders items or resets the viewport.
  const beforeId = target?.edge === 'before' ? target.rowId : undefined;
  const afterId = target?.edge === 'after' ? target.rowId : undefined;
  const marker = (edge: 'before' | 'after') => gap != null ? <p className={`document-order-gap document-order-gap-${edge}`} style={{ top: target?.markerTop, bottom: 'auto' }}>Drop here · position {gap + 1} of {displayed.length}</p> : null;
  return <div ref={root} className="document-order-list">
    <p id={help} className="content-note">Drag the handle or use the move controls.<span className="sr-only"> Release to choose a named gap; confirm the move to save. Escape cancels. Use the move controls for keyboard positioning.</span></p>
    <VirtualList items={displayed} getKey={row => row.id} resetKey={contextKey} label="Reviewed order" total={displayed.length}
      renderItem={(row, index) => <div className="document-order-row-wrap">
        {row.id === beforeId && marker('before')}
        <div ref={element => { if (element) rowElements.current.set(row.id, element); else rowElements.current.delete(row.id); }}
          className={`document-order-row${row.id === movingId ? ' document-order-selected' : ''}`}>
          {row.id === movingId ? <Button ref={handle} type="button" variant="neutral" className="document-order-handle"
            disabled={disabled || !valid} data-ordering-handle={row.id} aria-label={`Drag ${row.label} to choose its position`} aria-describedby={help}
            onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={event => { if (gesture.current?.pointerId === event.pointerId) stop(); }} onLostPointerCapture={() => { if (gesture.current) stop(); }}
            onBlur={() => { if (gesture.current) stop(); }}>
            <GripVertical size={20} aria-hidden="true" />
          </Button> : <span className="document-order-handle-space" aria-hidden="true" />}
          <span className="document-order-number" aria-hidden="true">{index + 1}</span>
          <span className="document-order-label">{row.label}{row.id === movingId && <small>Selected item</small>}</span>
        </div>
        {row.id === afterId && marker('after')}
      </div>} />
    <p className="sr-only" role="status" aria-live="polite">{announcement || 'Drag chooses a position without saving.'}</p>
  </div>;
}
