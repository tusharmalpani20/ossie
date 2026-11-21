import type { Ref } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Menu, MenuTrigger, MenuContent, MenuItem } from '@ossie/ui/components/menu';
import { DocumentBlockActionIcon } from './DocumentBlockActions';
import { DocumentInsertionIcon } from './DocumentInsertionMenu';

export type DocumentScreenshotAction = 'attach' | 'capture' | 'annotate' | 'redact' | 'replace' | 'remove';
/** A single top-level screenshot entry owns existing image/capture workflows. */
export function DocumentScreenshotActions({ name, hasImage, disabled, captureDisabled, imageFailed, onOpen, onAction, onDescribe, triggerRef }: {
  name: string; hasImage: boolean; disabled: boolean; captureDisabled: boolean; imageFailed: boolean;
  onDescribe?(): void; onOpen(): void; onAction(action: DocumentScreenshotAction): void; triggerRef?: Ref<HTMLButtonElement>;
}) {
  return <Menu onOpenChange={open => { if (open) onOpen(); }}>
    <MenuTrigger disabled={disabled} render={<IconButton ref={triggerRef} data-document-screenshot-trigger variant="neutral" label={`Screenshot for ${name}`} />}>
      <DocumentBlockActionIcon kind="image" />
    </MenuTrigger>
    <MenuContent align="end" aria-label={`Screenshot for ${name}`}>
      {hasImage ? <>
        <MenuItem disabled={disabled || imageFailed} onClick={() => onAction('annotate')}>Annotate</MenuItem>
        <MenuItem disabled={disabled || imageFailed} onClick={() => onAction('redact')}>Redact screenshot</MenuItem>
        <MenuItem disabled={disabled} onClick={() => onAction('replace')}>Replace screenshot</MenuItem>
        {onDescribe && <MenuItem disabled={disabled} onClick={onDescribe}>Image description</MenuItem>}
        <MenuItem variant="danger" disabled={disabled} onClick={() => onAction('remove')}>Remove screenshot</MenuItem>
      </> : <>
        <MenuItem disabled={disabled} onClick={() => onAction('attach')}><DocumentBlockActionIcon kind="image" />Select from Library</MenuItem>
        <MenuItem disabled={disabled || captureDisabled} onClick={() => onAction('capture')}><DocumentInsertionIcon kind="capture" />Capture</MenuItem>
      </>}
    </MenuContent>
  </Menu>;
}
