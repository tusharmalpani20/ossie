import type { ReactNode } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';

/** Navigation is available on demand without taking space from the document. */
export function DocumentContents({ open, onOpenChange, disabled, children }: {
  open: boolean; onOpenChange(open: boolean): void; disabled: boolean; children: ReactNode;
}) {
  return <>
    <IconButton variant="neutral" label="Contents" disabled={disabled} onClick={() => onOpenChange(true)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1" />
      </svg>
    </IconButton>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Contents</DialogTitle>
        <DialogDescription className="sr-only">Jump to a Section or Step.</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  </>;
}
