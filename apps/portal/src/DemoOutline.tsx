import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import type { Group } from './draft-editor-fields';
import { DemoOutlineScreenRow } from './DemoOutlineScreenRow';
import './demo-outline.css';

export type DemoOutlineProps = {
  groups: Group[];
  draft: DemoDraft;
  selectedScreenId?: string;
  activeId?: string;
  editorScope: string;
  projectId: string;
  selectionDisabled: boolean;
  insertionDisabled: boolean;
  onSelect: (id: string) => void;
  onMediaFailure: (reason: unknown) => Promise<boolean>;
  onInsert: (placement: DemoScreenPlacement) => void;
};

type OutlineRow = { key: string; group: Group } | {
  key: string;
  title: string;
  placement: DemoScreenPlacement;
};

/** Separate gap rows preserve VirtualList's keyboard destination and exact anchor. */
function outlineRows(groups: Group[], draft: DemoDraft): OutlineRow[] {
  const visible = new Set(groups.map(group => group.id));
  const ends = new Map<string, OutlineRow>();
  for (const chapter of draft.chapters) {
    const ids = [chapter.id, ...chapter.screens.flatMap(screen => [screen.id, ...screen.overlays.map(overlay => overlay.id)])];
    const last = ids.reverse().find(id => visible.has(id));
    if (!last) continue;
    ends.set(last, {
      key: `chapter-end:${chapter.id}`,
      title: `Add Screen at end of ${chapter.title}`,
      placement: {
        chapterId: chapter.id,
        previousScreenId: chapter.screens.at(-1)?.id ?? null,
        nextScreenId: null,
      },
    });
  }
  return groups.flatMap(group => {
    const row: OutlineRow = { key: group.id, group };
    const end = ends.get(group.id);
    return end ? [row, end] : [row];
  });
}

export function DemoOutline({ groups, draft, selectedScreenId, activeId, editorScope, projectId,
  selectionDisabled, insertionDisabled, onSelect, onMediaFailure, onInsert }: DemoOutlineProps) {
  const rows = outlineRows(groups, draft);
  const screens = new Map(draft.chapters.flatMap(chapter => chapter.screens)
    .map((screen, index) => [screen.id, { screen, position: index + 1 }]));
  return <VirtualList items={rows} getKey={row => row.key} label="Demo Chapters, Screens and overlays"
    resetKey={`${editorScope}:${rows.map(row => row.key).join(':')}`} renderItem={row => {
      if (!('group' in row)) return <Button variant="outline" className="demo-outline-insertion"
        disabled={insertionDisabled} onClick={() => onInsert({ ...row.placement })}>{row.title}</Button>;
      const group = row.group;
      const preview = screens.get(group.id);
      return preview ? <DemoOutlineScreenRow screen={preview.screen} position={preview.position} label={group.title}
        projectId={projectId} scopeKey={editorScope} active={activeId === group.id}
        currentScreen={selectedScreenId === group.id} disabled={selectionDisabled}
        onSelect={() => onSelect(group.id)} onMediaFailure={onMediaFailure} />
        : <Button variant="neutral" disabled={selectionDisabled} className="demo-outline-item"
          aria-current={activeId === group.id ? 'true' : undefined} onClick={() => onSelect(group.id)}>{group.title}</Button>;
    }} />;
}
