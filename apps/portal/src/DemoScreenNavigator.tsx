import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { DemoDraft } from '@ossie/shared';
import { ChevronDown, ChevronUp, PanelsTopLeft } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { DemoOutlineScreenRow } from './DemoOutlineScreenRow';
import './demo-screen-navigator.css';

type Props = {
  draft: DemoDraft;
  projectId: string;
  selectedScreenId?: string;
  onSelect(id: string): void;
  onMediaFailure(reason: unknown): Promise<boolean>;
  disabled: boolean;
};

/** A browsing strip, not a second selection model: saved Screen IDs stay authoritative. */
export function DemoScreenNavigator({ draft, projectId, selectedScreenId, onSelect, onMediaFailure, disabled }: Props) {
  const id = useId(), viewport = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [browsedChapter, setBrowsedChapter] = useState<string | null>(null);
  const selectedChapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.id === selectedScreenId));
  const chapter = draft.chapters.find(chapter => chapter.id === browsedChapter) ?? selectedChapter ?? draft.chapters[0];
  const screens = chapter?.screens ?? [];
  const offset = draft.chapters.slice(0, draft.chapters.findIndex(item => item.id === chapter?.id)).reduce((sum, item) => sum + item.screens.length, 0);
  useEffect(() => { setBrowsedChapter(null); }, [selectedScreenId]);
  useEffect(() => {
    const selected = viewport.current?.querySelector<HTMLElement>('[aria-current="true"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [chapter?.id, selectedScreenId, expanded]);
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || !screens.length) return;
    const index = Number((event.target as HTMLElement).closest<HTMLElement>('[data-demo-screen-index]')?.dataset.demoScreenIndex);
    if (!Number.isInteger(index)) return;
    const next = event.key === 'ArrowRight' ? Math.min(screens.length - 1, index + 1) : event.key === 'ArrowLeft' ? Math.max(0, index - 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? screens.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const button = viewport.current?.querySelector<HTMLButtonElement>(`[data-demo-screen-index="${next}"] button`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  if (!chapter) return null;
  return <section className="demo-screen-navigator" aria-label="Demo screen navigation">
    <div className="demo-screen-navigator-heading">
      <PanelsTopLeft aria-hidden="true" />
      <label id={`${id}-chapter`}>Chapter</label>
      <Select value={chapter.id} items={draft.chapters.map(item => ({ value: item.id, label: item.title }))} disabled={disabled}
        onValueChange={value => { if (!value) return; setBrowsedChapter(value); const target = draft.chapters.find(item => item.id === value); if (target) onSelect(target.screens[0]?.id ?? target.id); }}>
        <SelectTrigger aria-labelledby={`${id}-chapter`}><SelectValue /></SelectTrigger>
        <SelectContent>{draft.chapters.map(item => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
      </Select>
      <span className="demo-screen-navigator-count">{screens.length} {screens.length === 1 ? 'screen' : 'screens'}</span>
      <IconButton label={expanded ? 'Hide screen thumbnails' : 'Show screen thumbnails'} variant="neutral" aria-expanded={expanded}
        aria-controls={`${id}-screens`} onClick={() => setExpanded(value => !value)}>{expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}</IconButton>
    </div>
    {expanded && <div id={`${id}-screens`} ref={viewport} className="demo-screen-navigator-viewport" role="list" aria-label={`Screens in ${chapter.title}`} onKeyDown={navigate}>
      {screens.length ? <div className="demo-screen-navigator-track">
        {screens.map((screen, index) => <div key={screen.id} role="listitem" aria-posinset={index + 1} aria-setsize={screens.length}
          data-demo-screen-index={index} className="demo-screen-navigator-tile">
          <DemoOutlineScreenRow screen={screen} position={offset + index + 1} label={`Screen ${offset + index + 1}: ${screen.title}`}
            projectId={projectId} scopeKey={draft.chapters[0]?.id ?? projectId} active={selectedScreenId === screen.id} currentScreen={selectedScreenId === screen.id}
            disabled={disabled} onSelect={() => onSelect(screen.id)} onMediaFailure={onMediaFailure} />
        </div>)}
      </div> : <p className="demo-screen-navigator-empty">No screens in this chapter yet.</p>}
    </div>}
  </section>;
}
