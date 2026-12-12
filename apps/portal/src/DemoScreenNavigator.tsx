import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import { ChevronDown, ChevronUp, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { DemoOutlineScreenRow } from './DemoOutlineScreenRow';
import { useDemoThumbnailDrag } from './useDemoThumbnailDrag';
import { DemoChapterMenu, DemoThumbnailMenu, type RailActions } from './DemoThumbnailMenu';
import { demoThumbnailStep } from './demo-thumbnail-drop';
import './demo-screen-navigator.css';

type Props = {
  draft: DemoDraft;
  projectId: string;
  selectedScreenId?: string;
  selectedChapterId?: string;
  actions?: RailActions;
  onSelect(id: string): void;
  onMediaFailure(reason: unknown): Promise<boolean>;
  disabled: boolean;
  insertionDisabled: boolean;
  onInsert(to: DemoScreenPlacement): void;
  scopeKey: string;
  onGestureStart(): boolean;
  onMove(id: string, snapshot: DemoDraft, to: DemoScreenPlacement): Promise<boolean | void>;
};

/** A browsing strip, not a second selection model: saved Screen IDs stay authoritative. */
export function DemoScreenNavigator({ draft, projectId, selectedScreenId, selectedChapterId, actions, onSelect, onMediaFailure, disabled, scopeKey, onGestureStart, onMove, insertionDisabled, onInsert }: Props) {
  const id = useId(), viewport = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [vertical, setVertical] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 800px)').matches);
  useEffect(() => {
    const media = matchMedia('(min-width: 800px)'), change = () => setVertical(media.matches);
    change(); media.addEventListener('change', change); return () => media.removeEventListener('change', change);
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const visible = vertical ? !collapsed : expanded;
  const multiple = draft.chapters.length > 1;
  const [browsedChapter, setBrowsedChapter] = useState<string | null>(null);
  const selectedChapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.id === selectedScreenId));
  const chapter = draft.chapters.find(chapter => chapter.id === selectedChapterId) ?? selectedChapter
    ?? draft.chapters.find(chapter => chapter.id === browsedChapter) ?? draft.chapters[0];
  const screens = chapter?.screens ?? [];
  const drag = useDemoThumbnailDrag({ draft, chapterId: chapter?.id ?? "", disabled: disabled || !visible, scopeKey, viewport, vertical, onGestureStart, onMove });
  const offset = draft.chapters.slice(0, draft.chapters.findIndex(item => item.id === chapter?.id)).reduce((sum, item) => sum + item.screens.length, 0);
  useEffect(() => { setBrowsedChapter(null); }, [selectedScreenId]);
  useEffect(() => {
    const selected = viewport.current?.querySelector<HTMLElement>('[aria-current="true"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [chapter?.id, selectedScreenId, visible, vertical, offset, screens.findIndex(screen => screen.id === selectedScreenId)]);
  async function step(index: number, direction: -1 | 1) {
    if (!chapter || disabled || drag.moving) return;
    const screen = screens[index];
    const to = demoThumbnailStep(chapter.id, screens.map(screen => screen.id), index, direction);
    if (!screen || !to) return;
    const rail = viewport.current;
    if (await onMove(screen.id, draft, to) === false) return;
    requestAnimationFrame(() => {
      if (!rail || viewport.current !== rail || !rail.isConnected || (document.activeElement !== document.body && !rail.contains(document.activeElement))) return;
      const button = [...(viewport.current?.querySelectorAll<HTMLElement>('[data-demo-screen-id]') ?? [])]
        .find(tile => tile.dataset.demoScreenId === screen.id)?.querySelector<HTMLButtonElement>('.demo-outline-screen-button');
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || !screens.length || !(event.target as HTMLElement).closest('.demo-outline-screen-button')) return;
    const index = Number((event.target as HTMLElement).closest<HTMLElement>('[data-demo-screen-index]')?.dataset.demoScreenIndex);
    if (!Number.isInteger(index)) return;
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      if (!event.repeat) void step(index, event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    const next = event.key === (vertical ? 'ArrowDown' : 'ArrowRight') ? Math.min(screens.length - 1, index + 1) : event.key === (vertical ? 'ArrowUp' : 'ArrowLeft') ? Math.max(0, index - 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? screens.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const button = viewport.current?.querySelector<HTMLButtonElement>(`[data-demo-screen-index="${next}"] button`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function insertion(index: number) {
    if (!chapter) return null;
    return <div className="demo-screen-navigator-insert" key={`gap-${index}`}><IconButton label={`Add screen ${index === 0 ? 'at the start' : `after screen ${offset + index}`}`}
      variant="neutral" disabled={insertionDisabled || !!drag.moving} onClick={() => onInsert({ chapterId: chapter.id, previousScreenId: screens[index - 1]?.id ?? null, nextScreenId: screens[index]?.id ?? null })}><Plus aria-hidden="true" /></IconButton></div>;
  }
  const movingIndex = screens.findIndex(screen => screen.id === drag.moving);
  const beforeIndex = drag.before === null ? screens.length : screens.findIndex(screen => screen.id === drag.before);
  function shift(index: number) {
    if (!drag.moving || drag.dropChapter || index === movingIndex) return undefined;
    const amount = movingIndex < beforeIndex && index > movingIndex && index < beforeIndex ? -1
      : movingIndex > beforeIndex && index >= beforeIndex && index < movingIndex ? 1 : 0;
    return { transform: `translate${vertical ? 'Y' : 'X'}(${amount * (vertical ? 192 : 188)}px)` };
  }
  if (!chapter) return null;
  return <section className="demo-screen-navigator" aria-label="Demo screen navigation" data-collapsed={vertical && collapsed || undefined}>
    <div className="demo-screen-navigator-heading">
      {(!vertical || visible) && <>
        <span className="demo-screen-navigator-count">{screens.length} {screens.length === 1 ? 'screen' : 'screens'}</span>
        {actions && <DemoChapterMenu chapter={chapter} actions={actions} multiple={multiple} disabled={disabled || insertionDisabled || !!drag.moving} />}
      </>}
      <IconButton label={visible ? 'Hide screen thumbnails' : 'Show screen thumbnails'} variant="ghost" density="compact" className="demo-screen-navigator-toggle" aria-expanded={visible}
        aria-controls={visible ? `${id}-screens` : undefined} onClick={() => vertical ? setCollapsed(value => !value) : setExpanded(value => !value)}>
        {vertical ? visible ? <PanelLeftClose /> : <PanelLeftOpen /> : expanded ? <ChevronUp /> : <ChevronDown />}
      </IconButton>
      {multiple && (!vertical || visible) && <Select value={chapter.id} items={draft.chapters.map(item => ({ value: item.id, label: item.title }))} disabled={disabled}
        onValueChange={value => { if (!value) return; setBrowsedChapter(value); const target = draft.chapters.find(item => item.id === value); if (target) onSelect(target.screens[0]?.id ?? target.id); }}>
        <SelectTrigger aria-label="Chapter"><SelectValue /></SelectTrigger>
        <SelectContent>{draft.chapters.map(item => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
      </Select>}
    </div>
    {visible && <div id={`${id}-screens`} ref={viewport} className="demo-screen-navigator-viewport" role="list" aria-label={`Screens in ${chapter.title}`} onKeyDown={navigate}>
      {screens.length ? <div className="demo-screen-navigator-track" data-drop-end={!!drag.moving && !drag.dropChapter && drag.before === null || undefined}>
        {insertion(0)}
        {screens.map((screen, index) => <div key={screen.id} role="listitem" aria-posinset={index + 1} aria-setsize={screens.length}
          data-demo-screen-index={index} data-demo-screen-id={screen.id} {...drag.tileProps(screen.id)}
          data-dragging={drag.moving === screen.id || undefined}
          data-drop-before={!!drag.moving && !drag.dropChapter && drag.before === screen.id || undefined} style={shift(index)} className="demo-screen-navigator-tile">
          <DemoOutlineScreenRow screen={screen} position={offset + index + 1} label={`Screen ${offset + index + 1}: ${screen.title}`}
            projectId={projectId} scopeKey={draft.chapters[0]?.id ?? projectId} active={selectedScreenId === screen.id} currentScreen={selectedScreenId === screen.id}
            reorderable={screens.length > 1} disabled={disabled} onSelect={() => onSelect(screen.id)} onMediaFailure={onMediaFailure} />
          {actions && <DemoThumbnailMenu screen={screen} actions={actions} disabled={disabled || insertionDisabled || !!drag.moving}
            up={index > 0 ? () => void step(index, -1) : undefined}
            down={index + 1 < screens.length ? () => void step(index, 1) : undefined} />}
          {insertion(index + 1)}
        </div>)}
      </div> : <p className="demo-screen-navigator-empty">No screens in this chapter yet.</p>}
    </div>}
    {visible && screens.length > 1 && <small className="demo-screen-navigator-hint">Drag to reorder or use Alt + ↑ / ↓.</small>}
    {drag.moving && multiple && <div className="demo-chapter-drop-list" ref={drag.chapterList} aria-hidden="true">
      <strong>Move to chapter</strong>
      {draft.chapters.filter(item => item.id !== chapter.id).map(item => {
        const last = item.screens.at(-1);
        return <div key={item.id} data-drop-chapter={item.id} data-target={drag.dropChapter === item.id || undefined}>
          {item.title}
          <small>{last && 'cardKind' in last && last.cardKind === 'finish' ? 'Before Finish' : 'At the end'}</small>
        </div>;
      })}
    </div>}
    {drag.ghost && <div className="demo-screen-drag-ghost" data-selected={drag.ghost.selected || undefined} data-settling={drag.ghost.settling || undefined}
      style={{ left: drag.ghost.x - drag.ghost.offsetX, top: drag.ghost.y - drag.ghost.offsetY, width: drag.ghost.width, height: drag.ghost.height }} aria-hidden="true">
      <span className="demo-outline-screen-preview"><span className="demo-outline-screen-number">{drag.ghost.number}</span>
        {drag.ghost.card ? <span className="demo-outline-card-preview">{drag.ghost.card}</span>
          : drag.ghost.image ? <img src={drag.ghost.image} alt="" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />
          : <span className="demo-outline-preview-placeholder">Thumbnail unavailable</span>}
      </span><span className="demo-outline-screen-title">{drag.ghost.title}</span>
    </div>}
    <span role="status" className="sr-only">{drag.announcement}</span>
  </section>;
}
