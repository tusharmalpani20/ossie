import { Check } from 'lucide-react';
import type { ReactNode, ComponentProps } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import type { Group } from './draft-editor-fields';
import { DocumentInsertionIcon } from './DocumentInsertionMenu';
import './document-contents.css';
import { usePublicationAppearanceScope } from './PublicationAppearanceScope';

export function DocumentContentsLabel({ group }: { group: Group }) {
  const step = group.fields.find(field => field.path.type === 'step');
  const section = group.fields.find(field => field.path.type === 'section');
  const number = step ? group.title.match(/^Step (\d+):/)?.[1] : null;
  const kind = group.id === 'draft' ? 'step' : section || group.headerTitle !== undefined ? 'header'
    : group.calloutType ?? (group.gif ? 'gif' : group.divider ? 'divider' : 'text');
  const title = group.id === 'draft' ? 'Document details' : section ? section.value || 'Untitled Section'
    : group.contentsLabel ?? (step ? step.value || 'Untitled Step' : group.title.replace(/ block$/, ''));
  return <>
    <span className={`document-contents-mark${number ? ' document-contents-number' : ''}`} aria-hidden="true">
      {number ?? (group.id === 'draft' ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H5v18h14V8l-5-5ZM14 3v5h5M8 12h8M8 16h6" /></svg> : <DocumentInsertionIcon kind={kind} />)}
    </span>
    <span className="document-contents-label">{title}</span>
    {section && <span className="document-contents-kind">Section</span>}
  </>;
}

/** Navigation is available on demand without taking space from the document. */
export function DocumentContents({ open, onOpenChange, disabled, children, finalFocus }: {
  open: boolean; onOpenChange(open: boolean): void; disabled: boolean; children: ReactNode;
  finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
}) {
  const appearanceScope = usePublicationAppearanceScope();
  return <>
    <IconButton variant="neutral" label="Contents" disabled={disabled} onClick={() => onOpenChange(true)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1" />
      </svg>
    </IconButton>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...appearanceScope} className="document-contents-dialog" finalFocus={finalFocus}>
        <header className="document-contents-header"><DialogTitle>Contents</DialogTitle>
        <DialogDescription className="sr-only">Jump to document details, a Section, or a content block.</DialogDescription></header>
        <div className="document-contents-list">{children}</div>
        <footer className="document-contents-footer"><IconButton label="Close Contents" onClick={() => onOpenChange(false)}><Check aria-hidden="true" /></IconButton></footer>
      </DialogContent>
    </Dialog>
  </>;
}
