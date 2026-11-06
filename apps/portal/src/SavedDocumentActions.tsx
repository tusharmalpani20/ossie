import { useEffect, type RefObject } from 'react';
import type { DocumentDraft } from '@ossie/shared';
import { useDocumentPublicationFlow } from './useDocumentPublicationFlow';

/** A saved read has no local edits. Review still fetches and fences the exact durable source before publishing. */
export function SavedDocumentActions({ contentId, projectId, generation, draft, heading, ready, onEdit, onAccessLost, onBlocked }: {
  contentId: string; projectId: string; generation: number; draft: DocumentDraft;
  heading: RefObject<HTMLHeadingElement | null>; ready: boolean;
  onEdit(): void; onAccessLost(): void; onBlocked(blocked: boolean): void;
}) {
  const flow = useDocumentPublicationFlow({ contentId, projectId, generation, draft, editorHeading: heading,
    showPreview: false, returnLabel: "Back to Document", connected: ready, savedSafe: () => ready, currentDraft: () => draft,
    onAccessLost, onSelect: onEdit, boundary: () => {} });
  useEffect(() => { onBlocked(flow.blocked); }, [flow.blocked, onBlocked]);
  useEffect(() => () => onBlocked(false), [onBlocked]);
  return <div className="saved-document-actions">{flow.toolbar}{flow.dialog}{flow.reader}</div>;
}
