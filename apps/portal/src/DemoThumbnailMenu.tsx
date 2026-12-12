import { useRef } from 'react';
import { ArrowDown, ArrowUp, Copy, Ellipsis, Move, Pencil, Plus, Trash2 } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ossie/ui/components/menu';

export type RailActions = {
  onDetails(id: string): void;
  onDuplicate(id: string): void;
  onMoveScreen(id: string): void;
  onDeleteScreen(id: string): void;
  onAddChapter(): void;
  onMoveChapter(): void;
  onDeleteChapter(): void;
};

type Target = { id: string; title: string };

export function DemoThumbnailMenu({ actions, disabled, screen, up, down }: {
  actions: RailActions; disabled: boolean; screen: Target;
  up?: () => void; down?: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const handoff = useRef(false);
  const label = `Options for ${screen.title}`;
  function act(action: () => void) {
    if (disabled) return;
    handoff.current = true;
    trigger.current?.focus({ preventScroll: true });
    action();
  }
  return <Menu onOpenChange={open => { if (open) handoff.current = false; }}>
    <MenuTrigger ref={trigger} disabled={disabled} render={<IconButton density="compact" className="demo-thumbnail-menu" variant="outline" label={label} />} aria-label={label}>
      <Ellipsis aria-hidden="true" />
    </MenuTrigger>
    <MenuContent aria-label={label} finalFocus={() => handoff.current ? false : trigger.current}>
      <MenuItem onClick={() => act(() => actions.onDetails(screen.id))}><Pencil />Rename</MenuItem>
      <MenuItem onClick={() => act(() => actions.onDuplicate(screen.id))}><Copy />Duplicate</MenuItem>
      <MenuSeparator />
      <MenuItem disabled={!up} onClick={() => up && act(up)}><ArrowUp />Move up</MenuItem>
      <MenuItem disabled={!down} onClick={() => down && act(down)}><ArrowDown />Move down</MenuItem>
      <MenuItem onClick={() => act(() => actions.onMoveScreen(screen.id))}><Move />Move to…</MenuItem>
      <MenuSeparator />
      <MenuItem variant="danger" onClick={() => act(() => actions.onDeleteScreen(screen.id))}><Trash2 />Delete</MenuItem>
    </MenuContent>
  </Menu>;
}

export function DemoChapterMenu({ actions, disabled, chapter, multiple }: {
  actions: RailActions; disabled: boolean; chapter: Target; multiple: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const handoff = useRef(false);
  function act(action: () => void) {
    if (disabled) return;
    handoff.current = true;
    trigger.current?.focus({ preventScroll: true });
    action();
  }
  return <Menu onOpenChange={open => { if (open) handoff.current = false; }}>
    <MenuTrigger ref={trigger} disabled={disabled} render={<IconButton density="compact" variant="ghost" label="Manage chapters" />} aria-label="Manage chapters">
      <Ellipsis aria-hidden="true" />
    </MenuTrigger>
    <MenuContent aria-label="Manage chapters" finalFocus={() => handoff.current ? false : trigger.current}>
      <MenuItem onClick={() => act(actions.onAddChapter)}><Plus />Add chapter</MenuItem>
      <MenuItem onClick={() => act(() => actions.onDetails(chapter.id))}><Pencil />Rename chapter</MenuItem>
      {multiple && <>
        <MenuItem onClick={() => act(actions.onMoveChapter)}><Move />Move chapter</MenuItem>
        <MenuItem variant="danger" onClick={() => act(actions.onDeleteChapter)}><Trash2 />Delete chapter</MenuItem>
      </>}
    </MenuContent>
  </Menu>;
}
