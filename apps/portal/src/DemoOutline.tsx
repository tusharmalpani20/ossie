import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import { Plus, FolderOpen } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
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
  // Contents navigates screens; overlays are edited on their selected screen.
  const destinations = new Set(["draft", ...draft.chapters.flatMap(chapter => [chapter.id, ...chapter.screens.map(screen => screen.id)])]);
  const navigationGroups = groups.filter(group => destinations.has(group.id));
  const visible = new Set(navigationGroups.map(group => group.id));
  const ends = new Map<string, OutlineRow>();
  for (const chapter of draft.chapters) {
    const ids = [chapter.id, ...chapter.screens.map(screen => screen.id)];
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
  return navigationGroups.flatMap(group => {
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
  return <VirtualList items={rows} rowGap={6} getKey={row => row.key} label="Demo Chapters and Screens"
    resetKey={`${editorScope}:${rows.map(row => row.key).join(':')}`} renderItem={row => {
      if (!('group' in row)) return <div className="demo-outline-insertion">
        <IconButton label={row.title} variant="neutral" disabled={insertionDisabled}
          onClick={() => onInsert({ ...row.placement })}><Plus aria-hidden="true" /></IconButton>
      </div>;
      const group = row.group;
      const preview = screens.get(group.id);
      return preview ? <DemoOutlineScreenRow screen={preview.screen} position={preview.position} label={group.title}
        projectId={projectId} scopeKey={editorScope} active={activeId === group.id}
        currentScreen={selectedScreenId === group.id} disabled={selectionDisabled}
        onSelect={() => onSelect(group.id)} onMediaFailure={onMediaFailure} />
        : <Button variant="neutral" disabled={selectionDisabled} className={`demo-outline-item${group.id !== "draft" ? " demo-outline-chapter" : ""}`}
          aria-current={activeId === group.id ? 'true' : undefined} onClick={() => onSelect(group.id)}>{group.id !== "draft" && <FolderOpen aria-hidden="true" />}<span>{group.id === "draft" ? "Demo details" : group.title}</span></Button>;
    }} />;
}
