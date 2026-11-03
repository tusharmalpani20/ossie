import type { ReactNode } from 'react';
import type { DocumentBlock } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { DeleteActionIcon, DuplicateActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { Menu, MenuTrigger, MenuContent, MenuItem } from '@ossie/ui/components/menu';

/** Original marks for contextual editor actions, colored by the current theme. */
export function DocumentBlockActionIcon({ kind }: { kind: 'image' | 'link' | 'more' | 'move' | 'section-move' | 'grip' }) {
  return <svg viewBox="0 0 24 24" fill="none" width="20" height="20" className={kind === 'link' ? 'size-5' : undefined} aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'image' ? <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8" cy="9" r="1.5" /><path d="m4 18 6-6 4 4 3-3 4 4" /></>
      : kind === 'link' ? <path d="M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2M8 12h8" />
      : kind === 'section-move' ? <><path d="M8 20V4m-4 4 4-4 4 4M16 4v16m-4-4 4 4 4-4" /></>
      : kind === 'move' ? <><path d="M8 20V4m-4 4 4-4 4 4M16 4v16m-4-4 4 4 4-4" /></>
      : kind === 'grip' ? <>{[6,12,18].flatMap(y => [9,15].map(x => <circle key={`${x}:${y}`} cx={x} cy={y} r="1" fill="currentColor" />))}</>
      : <>{[5,12,19].map(x => <circle key={x} cx={x} cy="12" r="1.5" fill="currentColor" />)}</>}
  </svg>;
}

export function DocumentBlockActions({ block, name, disabled, moveDisabled, onImage, onDelete, onDuplicate, onMove, onMoveUp, onMoveDown, onDetails, screenshotActions }: {
  onDetails?(): void; onMoveUp?(): void; onMoveDown?(): void; screenshotActions?: ReactNode;
  block: DocumentBlock; name: string; disabled: boolean; moveDisabled: boolean;
  onImage(): void; onDelete(): void; onDuplicate(): void; onMove(): void;
}) {
  return <div className="document-editor-block-actions" role="group" aria-label={`Actions for ${name}`}>
    {block.type === 'step' && (screenshotActions ?? <IconButton variant="neutral" label={`${block.assetId ? 'Edit' : 'Add'} screenshot for ${name}`} disabled={disabled} onClick={onImage}><DocumentBlockActionIcon kind="image" /></IconButton>)}
    {block.type === 'step' && onDetails && <IconButton variant="neutral" label="Step link and image description" disabled={disabled} onClick={onDetails}><DocumentBlockActionIcon kind="link" /></IconButton>}
    <IconButton variant="danger" label={`Delete ${name}`} disabled={disabled} onClick={onDelete}><DeleteActionIcon /></IconButton>
    <Menu><MenuTrigger disabled={disabled} render={<IconButton variant="neutral" label={`More actions for ${name}`} />}><DocumentBlockActionIcon kind="more" /></MenuTrigger>
      <MenuContent align="end" aria-label={`More actions for ${name}`}>
        <MenuItem disabled={disabled} onClick={onDuplicate}><DuplicateActionIcon />Duplicate</MenuItem>
        <MenuItem disabled={disabled || moveDisabled || !onMoveUp} onClick={onMoveUp}>Move up</MenuItem>
        <MenuItem disabled={disabled || moveDisabled || !onMoveDown} onClick={onMoveDown}>Move down</MenuItem>
        <MenuItem disabled={disabled || moveDisabled} onClick={onMove}><DocumentBlockActionIcon kind="move" />Move to Section…</MenuItem>
      </MenuContent>
    </Menu>
  </div>;
}

export function DocumentSectionActions({ name, disabled, lastSection, moveDisabled, onMove, onMoveUp, onMoveDown, onDelete }: {
  name: string; disabled: boolean; lastSection: boolean; moveDisabled: boolean;
  onMove(): void; onMoveUp?(): void; onMoveDown?(): void; onDelete(): void;
}) {
  return <div className="document-editor-section-actions" role="group" aria-label={`Actions for Section ${name}`}>
    <Menu><MenuTrigger disabled={disabled || moveDisabled || lastSection} render={<IconButton variant="neutral" label={`Move Section ${name}`} />}><DocumentBlockActionIcon kind="section-move" /></MenuTrigger>
      <MenuContent align="end" aria-label={`Move Section ${name}`}>
        <MenuItem disabled={disabled || moveDisabled || !onMoveUp} onClick={onMoveUp}>Move up</MenuItem>
        <MenuItem disabled={disabled || moveDisabled || !onMoveDown} onClick={onMoveDown}>Move down</MenuItem>
        <MenuItem disabled={disabled || moveDisabled || lastSection} onClick={onMove}>Move to position…</MenuItem>
      </MenuContent>
    </Menu>
    <IconButton variant="danger" label={lastSection ? 'Cannot delete the last Section' : `Delete Section ${name}`} disabled={disabled || lastSection} onClick={onDelete}><DeleteActionIcon /></IconButton>
  </div>;
}
