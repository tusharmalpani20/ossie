import type { ComponentProps, ReactNode, RefObject } from 'react';
import { List, Plus, FolderPlus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import './document-contents.css';

/** One on-demand outline at every width; editor operation guards stay with its owner. */
export function DemoEditorContents({ open, onOpenChange, disabled, triggerRef, children,
  insertionDisabled, onAddScreen, onAddChapter, finalFocus }: {
  open: boolean; onOpenChange(open: boolean): void; disabled: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>; children: ReactNode;
  insertionDisabled: boolean; onAddScreen(): void; onAddChapter(): void;
  finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
}) {
  return <>
    <IconButton ref={triggerRef} label="Contents" variant="neutral" disabled={disabled}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => onOpenChange(true)}><List aria-hidden="true" /></IconButton>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="document-contents-dialog demo-contents-dialog" finalFocus={finalFocus ?? (() => triggerRef.current)}>
        <header className="document-contents-header"><DialogTitle>Chapters &amp; Screens</DialogTitle>
        <DialogDescription className="sr-only">Choose Demo details, a Chapter or a Screen.</DialogDescription></header>
        <div className="document-contents-list">{children}</div>
        <footer className="document-contents-footer demo-contents-actions">
          <IconButton label="Add Screen at Demo end" variant="neutral" disabled={insertionDisabled} onClick={onAddScreen}><Plus aria-hidden="true" /></IconButton>
          <IconButton label="Add Chapter" variant="neutral" disabled={insertionDisabled} onClick={onAddChapter}><FolderPlus aria-hidden="true" /></IconButton>
        </footer>
      </DialogContent>
    </Dialog>
  </>;
}
