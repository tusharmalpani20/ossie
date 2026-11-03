import { useEffect, useState } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ossie/ui/components/menu';
import { DocumentBlockActionIcon } from './DocumentBlockActions';
import type { useDocumentCanvasDrag } from './DocumentCanvasDrag';

type DragProps = ReturnType<ReturnType<typeof useDocumentCanvasDrag>['handleProps']>;

/** The same grip drags with a pointer and exposes named keyboard alternatives. */
export function DocumentBlockMoveHandle({ name, disabled, dragProps, onMove, onMoveUp, onMoveDown }: {
  name: string; disabled: boolean; dragProps: DragProps;
  onMove(): void; onMoveUp?(): void; onMoveDown?(): void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  return <Menu open={open} onOpenChange={(next, details) => {
    const event = details.event;
    const keyboard = event.type === 'keydown' || event.type === 'keyup'
      || (event.type === 'click' && 'detail' in event && event.detail === 0);
    // Opening on pointer-down would mount a modal menu and steal drag capture.
    // Keyboard and assistive activation retain the shared menu's focus behavior.
    if (next && (!keyboard || disabled)) { details.cancel(); return; }
    setOpen(next);
  }}>
    <MenuTrigger {...dragProps} disabled={disabled} render={<IconButton className="document-editor-block-grip" variant="neutral"
      label={`Drag ${name} to move; press Enter for move controls`} />}>
      <DocumentBlockActionIcon kind="grip" />
    </MenuTrigger>
    <MenuContent aria-label={`Move ${name}`}>
      <MenuItem disabled={disabled || !onMoveUp} onClick={onMoveUp}><DocumentBlockActionIcon kind="up" />Move up</MenuItem>
      <MenuItem disabled={disabled || !onMoveDown} onClick={onMoveDown}><DocumentBlockActionIcon kind="down" />Move down</MenuItem>
      <MenuItem disabled={disabled} onClick={onMove}><DocumentBlockActionIcon kind="move" />Move to Section…</MenuItem>
    </MenuContent>
  </Menu>;
}
