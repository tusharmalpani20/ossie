import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon, EditActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { DraftActionsMenu } from './DraftActionsMenu';
import { SavedDocumentContents } from './SavedDocumentReading';
import { useDraftHeaderClearance } from './useDraftHeaderClearance';
import { useRef, useEffect, type RefObject } from 'react';
import type { DocumentDraft } from '@ossie/shared';
import { useDocumentPublicationFlow } from './useDocumentPublicationFlow';

/** A saved read has no local edits. Review still fetches and fences the exact durable source before publishing. */
export function SavedDocumentActions({ contentId, projectId, generation, draft, heading, ready, onEdit, onAccessLost, onBlocked, hasItems, onBack, onHistory, onDuplicate, onAnalytics }: {
  contentId: string; projectId: string; generation: number; draft: DocumentDraft;
  heading: RefObject<HTMLHeadingElement | null>; ready: boolean;
  hasItems: boolean;
  onBack(): void; onHistory(): void; onDuplicate?: (invoker: HTMLButtonElement) => void; onAnalytics?: () => void;
  onEdit(id?: string): void; onAccessLost(): void; onBlocked(blocked: boolean): void;
}) {
  const bar = useRef<HTMLElement>(null);
  useDraftHeaderClearance(bar);
  const flow = useDocumentPublicationFlow({ contentId, projectId, generation, draft, editorHeading: heading,
    showPreview: false, returnLabel: "Back to Document", connected: ready, savedSafe: () => ready, currentDraft: () => draft,
    onAccessLost, onSelect: onEdit, boundary: () => {} });
  useEffect(() => { onBlocked(flow.blocked); }, [flow.blocked, onBlocked]);
  useEffect(() => () => onBlocked(false), [onBlocked]);
  return <header className="saved-document-bar" ref={bar} aria-label="Document actions">
    <IconButton variant="neutral" label="Back to Documents" disabled={flow.blocked} onClick={onBack}><BackActionIcon /></IconButton>
    <div className="saved-document-actions">
      {hasItems && <SavedDocumentContents contentId={contentId} draft={draft} />}
      {flow.toolbar}
      <DraftActionsMenu kind="document" compact unavailable={flow.blocked} historyDisabled={false}
        duplicateDisabled={false} deleteDisabled={false}
        onDuplicate={onDuplicate && (invoker => { onDuplicate(invoker); return true; })}
        onHistory={() => { onHistory(); return true; }} onAnalytics={onAnalytics} />
      <IconButton label="Edit Document" disabled={!ready || flow.blocked} onClick={() => onEdit()}><EditActionIcon /></IconButton>
    </div>
    {flow.dialog}{flow.reader}
  </header>;
}
