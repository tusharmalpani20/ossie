import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { documentOrderGapForRow } from './document-order-gap';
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
  dragging: boolean; gap: number | null;
};

/** A local exact-gap preview. Saving and keyboard move alternatives belong to the enclosing dialog. */
export function DocumentOrderList(props: DocumentOrderListProps) {
  const { rows, movingId, disabled, contextKey } = props;
  const key = JSON.stringify([contextKey, movingId, rows.map(row => row.id)]);
  const latest = useRef({ ...props, key }); latest.current = { ...props, key };
  const root = useRef<HTMLDivElement>(null), handle = useRef<HTMLButtonElement>(null);
  const rowElements = useRef(new Map<string, HTMLDivElement>());
  const gesture = useRef<Gesture | null>(null), animation = useRef<number | null>(null), focusFrame = useRef<number | null>(null);
  const [preview, setPreview] = useState<{ rows: DocumentOrderRow[]; gap: number | null } | null>(null);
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
  function eligible(active: Gesture) { return !latest.current.disabled && active.key === latest.current.key; }
  function gapAt(active: Gesture): number | null {
    const viewport = root.current?.querySelector<HTMLElement>('[role="list"]');
    if (!viewport) return null;
    const bounds = viewport.getBoundingClientRect();
    if (active.x < bounds.left || active.x > bounds.right || active.y < bounds.top || active.y > bounds.bottom) return null;
    const visible = active.rows.flatMap(row => {
      const element = rowElements.current.get(row.id), rect = element?.getBoundingClientRect();
      return rect && rect.bottom > bounds.top && rect.top < bounds.bottom ? [{ row, rect }] : [];
    });
    const target = visible.find(({ rect }) => active.y >= rect.top - 6 && active.y <= rect.bottom + 6);
    if (!target) return null;
    return documentOrderGapForRow(active.rows.map(row => row.id), movingId, target.row.id,
      active.y < (target.rect.top + target.rect.bottom) / 2 ? 'before' : 'after');
  }
  function describe(active: Gesture, gap: number) {
    const others = active.rows.filter(row => row.id !== movingId);
    return `Position ${gap + 1} of ${active.rows.length}: ${gap === 0 ? 'at the start' : `after ${others[gap - 1]!.label}`}${gap < others.length ? `, before ${others[gap]!.label}` : ', at the end'}.`;
  }
  function update(active: Gesture) {
    if (!eligible(active)) { stop(); return; }
    const gap = gapAt(active);
    if (gap !== active.gap) {
      active.gap = gap;
      setPreview({ rows: active.rows, gap });
      setAnnouncement(gap === null ? 'Outside an available drop position.' : describe(active, gap));
    }
  }
  function scroll() {
    animation.current = null;
    const active = gesture.current;
    if (!active?.dragging) return;
    if (!eligible(active)) { stop(); return; }
    const viewport = root.current?.querySelector<HTMLElement>('[role="list"]');
    if (viewport) {
      const bounds = viewport.getBoundingClientRect();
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
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false, gap: null };
  }
  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.x = event.clientX; active.y = event.clientY;
    if (!eligible(active)) { stop(); return; }
    if (!active.dragging && Math.hypot(active.x - active.startX, active.y - active.startY) < 6) return;
    if (!active.dragging) {
      active.dragging = true; setPreview({ rows: active.rows, gap: null });
      animation.current = requestAnimationFrame(scroll);
    }
    update(active);
  }
  function finish(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.x = event.clientX; active.y = event.clientY;
    const gap = active.dragging && eligible(active) ? gapAt(active) : null;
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
  const gap = preview?.gap;
  const others = displayed.filter(row => row.id !== movingId);
  // Mark the gap beside its neighboring row, without inserting/reordering list items or resetting scroll.
  const beforeId = gap != null ? others[gap]?.id : undefined;
  const afterId = gap != null && gap === others.length ? others.at(-1)?.id ?? movingId : undefined;
  const marker = (edge: 'before' | 'after') => gap != null ? <p className={`document-order-gap document-order-gap-${edge}`}>Drop here · position {gap + 1} of {displayed.length}</p> : null;
  return <div ref={root} className="document-order-list">
    <p id={help} className="content-note">Drag the selected item's handle to a named gap. Release to choose; confirm the move to save. Escape cancels. Use the move controls for keyboard positioning.</p>
    <VirtualList items={displayed} getKey={row => row.id} resetKey={contextKey} label="Reviewed order" total={displayed.length}
      renderItem={(row, index) => <div className="document-order-row-wrap">
        {row.id === beforeId && marker('before')}
        <div ref={element => { if (element) rowElements.current.set(row.id, element); else rowElements.current.delete(row.id); }}
          className={`document-order-row${row.id === movingId ? ' document-order-selected' : ''}`}>
          {row.id === movingId ? <Button ref={handle} type="button" variant="neutral" className="document-order-handle"
            disabled={disabled || !valid} data-ordering-handle={row.id} aria-label={`Drag ${row.label} to choose its position`} aria-describedby={help}
            onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={event => { if (gesture.current?.pointerId === event.pointerId) stop(); }} onLostPointerCapture={() => { if (gesture.current) stop(); }}>
            <GripVertical size={20} aria-hidden="true" />
          </Button> : <span className="document-order-handle-space" aria-hidden="true" />}
          <span className="document-order-number" aria-hidden="true">{index + 1}</span>
          <span className="document-order-label">{row.label}{row.id === movingId && <small>Selected item</small>}</span>
        </div>
        {row.id === afterId && marker('after')}
      </div>} />
    <p className="content-note" role="status" aria-live="polite">{announcement || 'Drag chooses a position without saving.'}</p>
  </div>;
}
