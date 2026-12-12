import { useEffect, useRef, useState, type PointerEvent, type MouseEvent, type RefObject } from 'react';
import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import { demoChapterDrop, demoThumbnailDrop } from './demo-thumbnail-drop';

type Options = {
  draft: DemoDraft; chapterId: string; disabled: boolean; scopeKey: string;
  viewport: RefObject<HTMLDivElement | null>; vertical: boolean;
  onGestureStart(): boolean;
  onMove(id: string, snapshot: DemoDraft, to: DemoScreenPlacement): Promise<boolean | void>;
};
export type DemoThumbnailGhost = { x: number; y: number; width: number; height: number; offsetX: number; offsetY: number; title: string; image: string | null; number: string; card: string | null; selected: boolean; settling?: boolean };
type Gesture = { id: string; pointer: number; handle: HTMLElement; x: number; y: number; startX: number; startY: number;
  active: boolean; snapshot: DemoDraft; key: string; chapterId: string; scope: string; vertical: boolean; before: string | null; ghost: DemoThumbnailGhost };
const orderKey = (draft: DemoDraft) => JSON.stringify(draft.chapters.map(chapter => [chapter.id, chapter.screens.map(screen => screen.id)]));

/** Drag only chooses a gap. The caller keeps the existing reviewed move transaction. */
export function useDemoThumbnailDrag(options: Options) {
  const latest = useRef(options); latest.current = options;
  const gesture = useRef<Gesture | null>(null), frame = useRef<number | null>(null), suppress = useRef(false);
  const pending = useRef<Gesture | null>(null), alive = useRef(true);
  const [moving, setMoving] = useState<string | null>(null), [before, setBefore] = useState<string | null>(null);
  const chapterList = useRef<HTMLDivElement>(null);
  const [dropChapter, setDropChapter] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [ghost, setGhost] = useState<DemoThumbnailGhost | null>(null);
  const valid = (value: Gesture) => !latest.current.disabled && value.scope === latest.current.scopeKey
    && value.vertical === latest.current.vertical && value.chapterId === latest.current.chapterId && value.key === orderKey(latest.current.draft) && value.handle.isConnected;
  function clearVisual() { setDropChapter(null); setMoving(null); setBefore(null); setGhost(null); }
  function finish(clear = true) {
    const value = gesture.current; gesture.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (value?.handle.hasPointerCapture(value.pointer)) value.handle.releasePointerCapture(value.pointer);
    if (clear) clearVisual();
  }
  function chapterAt(value: Gesture) {
    if (!chapterList.current) return null;
    const hit = document.elementFromPoint(value.x, value.y)?.closest<HTMLElement>('[data-drop-chapter]');
    return hit && chapterList.current.contains(hit) ? hit.dataset.dropChapter ?? null : null;
  }
  function target(value: Gesture) {
    const viewport = latest.current.viewport.current;
    if (!viewport) return false;
    const bounds = viewport.getBoundingClientRect();
    const chapterId = chapterAt(value);
    setDropChapter(chapterId);
    setGhost({ ...value.ghost, x: value.x, y: value.y });
    if (chapterId) return true;
    if (value.x < bounds.left || value.x > bounds.right || value.y < bounds.top || value.y > bounds.bottom) return false;
    const tiles = [...viewport.querySelectorAll<HTMLElement>('[data-demo-screen-id]')].filter(tile => tile.dataset.demoScreenId !== value.id);
    value.before = tiles.find(tile => { const rect = (tile.querySelector<HTMLElement>('.demo-outline-screen-button') ?? tile).getBoundingClientRect(), transform = getComputedStyle(tile).transform;
      const matrix = transform === 'none' ? null : new DOMMatrixReadOnly(transform);
      // Animated neighbours do not change the logical gaps under the pointer.
      return value.vertical ? value.y < rect.top - (matrix?.m42 ?? 0) + rect.height / 2 : value.x < rect.left - (matrix?.m41 ?? 0) + rect.width / 2; })?.dataset.demoScreenId ?? null;
    setBefore(value.before);
    return true;
  }
  function scroll() {
    frame.current = null;
    const value = gesture.current, viewport = latest.current.viewport.current;
    if (!value?.active || !viewport) return;
    if (!valid(value)) { finish(); return; }
    const bounds = viewport.getBoundingClientRect();
    const list = chapterList.current;
    if (list && chapterAt(value)) {
      const area = list.getBoundingClientRect();
      list.scrollTop += value.y < area.top + 22 ? -5 : value.y > area.bottom - 22 ? 5 : 0;
    }
    const crossInside = value.vertical ? value.x >= bounds.left && value.x <= bounds.right : value.y >= bounds.top && value.y <= bounds.bottom;
    if (crossInside) {
      const start = value.vertical ? bounds.top : bounds.left, end = value.vertical ? bounds.bottom : bounds.right;
      const point = value.vertical ? value.y : value.x, edge = Math.min(48, (end - start) / 4);
      const delta = point < start + edge ? -Math.min(12, Math.ceil((start + edge - point) / 4))
        : point > end - edge ? Math.min(12, Math.ceil((point - end + edge) / 4)) : 0;
      if (value.vertical) viewport.scrollTop += delta; else viewport.scrollLeft += delta;
    }
    target(value); frame.current = requestAnimationFrame(scroll);
  }
  const currentOrder = orderKey(options.draft);
  const retained = pending.current;
  const retainedCurrent = !retained || (retained.scope === options.scopeKey && retained.chapterId === options.chapterId && retained.vertical === options.vertical && retained.key === currentOrder);
  useEffect(() => { if (pending.current && !retainedCurrent) { pending.current = null; clearVisual(); } }, [retainedCurrent]);
  useEffect(() => { if (gesture.current && !valid(gesture.current)) finish(); }, [options.disabled, options.scopeKey, options.chapterId, options.vertical, orderKey(options.draft)]);
  useEffect(() => {
    alive.current = true;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && gesture.current) { event.preventDefault(); finish(); setAnnouncement('Move cancelled.'); } };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); if (frame.current !== null) cancelAnimationFrame(frame.current); gesture.current = null; pending.current = null; alive.current = false; };
  }, []);
  return { chapterList, dropChapter, moving: retainedCurrent ? moving : null, before: retainedCurrent ? before : null, announcement, ghost: retainedCurrent ? ghost : null,
    tileProps(id: string) { return {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (latest.current.disabled || gesture.current || pending.current || !event.isPrimary || event.button !== 0
          || !(event.target as HTMLElement).closest('.demo-outline-screen-button')) return;
        const button = event.currentTarget.querySelector<HTMLElement>('.demo-outline-screen-button');
        if (!button) return;
        const rect = button.getBoundingClientRect();
        const ghost = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height,
          offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top,
          title: button.querySelector('.demo-outline-screen-title')?.textContent ?? 'Screen',
          image: button.querySelector('img')?.getAttribute('src') ?? null,
          number: button.querySelector('.demo-outline-screen-number')?.textContent ?? '',
          card: button.querySelector('.demo-outline-card-preview')?.textContent ?? null,
          selected: button.getAttribute('aria-current') === 'true' };
        suppress.current = false;
        gesture.current = { id, pointer: event.pointerId, handle: event.currentTarget, x: event.clientX, y: event.clientY,
          startX: event.clientX, startY: event.clientY, active: false, snapshot: structuredClone(latest.current.draft),
          key: orderKey(latest.current.draft), chapterId: latest.current.chapterId, vertical: latest.current.vertical, scope: latest.current.scopeKey, before: null, ghost };
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const value = gesture.current; if (!value || value.pointer !== event.pointerId) return;
        if (!valid(value)) { finish(); return; }
        value.x = event.clientX; value.y = event.clientY;
        if (!value.active) {
          if (Math.hypot(value.x - value.startX, value.y - value.startY) < 6) return;
          if (!latest.current.onGestureStart() || !valid(value)) { finish(); return; }
          event.currentTarget.setPointerCapture(event.pointerId);
          value.active = true; suppress.current = true; setMoving(id); setAnnouncement('Release to move this screen. Escape cancels.');
          frame.current = requestAnimationFrame(scroll);
        }
        event.preventDefault(); target(value);
      },
      onPointerUp(event: PointerEvent<HTMLDivElement>) {
        const value = gesture.current; if (!value || value.pointer !== event.pointerId) return;
        value.x = event.clientX; value.y = event.clientY;
        const ids = value.snapshot.chapters.find(chapter => chapter.id === value.chapterId)?.screens.map(screen => screen.id) ?? [];
        if (!value.active || !valid(value) || !target(value)) { finish(); return; }
        const destination = chapterAt(value);
        const to = destination ? demoChapterDrop(value.snapshot, value.chapterId, id, destination)
          : demoThumbnailDrop(value.chapterId, ids, id, value.before);
        if (!to) { finish(); return; }
        pending.current = value;
        // Keep the selected gap until the guarded write settles. The canonical
        // Draft is never reordered locally, and a changed order retires this view.
        finish(false);
        const tiles = [...latest.current.viewport.current!.querySelectorAll<HTMLElement>('[data-demo-screen-id]')];
        const remaining = ids.filter(candidate => candidate !== id);
        const finalIndex = to.nextScreenId === null ? remaining.length : remaining.indexOf(to.nextScreenId);
        const slot = tiles[finalIndex], button = slot?.querySelector<HTMLElement>('.demo-outline-screen-button');
        if (destination) setGhost(null);
        else if (slot && button) {
          const bounds = button.getBoundingClientRect(), transform = getComputedStyle(slot).transform;
          const matrix = transform === 'none' ? null : new DOMMatrixReadOnly(transform);
          setGhost({ ...value.ghost, settling: true, x: bounds.left - (matrix?.m41 ?? 0) + value.ghost.offsetX,
            y: bounds.top - (matrix?.m42 ?? 0) + value.ghost.offsetY });
        }
        setAnnouncement('Screen move requested.');
        const onMove = latest.current.onMove;
        void Promise.resolve().then(() => { if (pending.current === value) return onMove(id, value.snapshot, to); }).catch(() => {
          if (alive.current) setAnnouncement('Screen move failed.');
        }).finally(() => {
          if (pending.current !== value) return;
          pending.current = null;
          if (alive.current) clearVisual();
        });
      },
      onPointerLeave() { if (gesture.current && !gesture.current.active) finish(); },
      onPointerCancel() { if (gesture.current) finish(); },
      onLostPointerCapture() { if (gesture.current) finish(); },
      onClickCapture(event: MouseEvent<HTMLDivElement>) { if (suppress.current && event.detail > 0) { suppress.current = false; event.preventDefault(); event.stopPropagation(); } },
      onDragStart(event: React.DragEvent<HTMLDivElement>) { event.preventDefault(); },
    }; },
  };
}
