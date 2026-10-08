import { useLayoutEffect, useRef, useState } from 'react';
import type { DocumentBlockPlacement, DocumentDraft } from '@ossie/shared';
import type { DocumentCaptureHandoffScope } from './document-capture-handoff';
import { DocumentCapturePreparation, type DocumentCapturePreparationView } from './document-capture-preparation';
import { documentCaptureGapPresent } from './document-capture-gap';
import { DocumentCaptureHandoffDialog } from './DocumentCaptureHandoffDialog';
const empty: DocumentCapturePreparationView = { pending: false, hint: null, error: '' };

/** Own the proposal outside the Dialog; unconfirmed edits or a changed original gap retire its hint. */
export function useDocumentCaptureHandoff({ scope, scopeKey, draft, allowed, canPrepare, boundary, onAccessLost, onOpenChange }: {
 scope: DocumentCaptureHandoffScope; scopeKey: string; draft: DocumentDraft | null; allowed: boolean;
 canPrepare: () => boolean; boundary: () => void; onAccessLost: () => void; onOpenChange?: (open: boolean) => void;
}) {
 const [intent, setIntent] = useState<{ owner: string; placement: DocumentBlockPlacement; position: string } | null>(null);
 const [view, setView] = useState(empty);
 const gapPresent = !intent || intent.owner !== scopeKey || documentCaptureGapPresent(draft, intent.placement);
 const confirmed = allowed && canPrepare() && gapPresent;
 const controller = useRef<DocumentCapturePreparation | null>(null), latest = useRef({ scopeKey, allowed: confirmed, canPrepare, onAccessLost });
 latest.current = { scopeKey, allowed: confirmed, canPrepare, onAccessLost };
 const mounted = useRef<string | null>(scopeKey);
 useLayoutEffect(() => { mounted.current = scopeKey; return () => { mounted.current = null; controller.current?.dispose(); controller.current = null; }; }, [scopeKey]);
 useLayoutEffect(() => { if (!confirmed) controller.current?.retire(); }, [confirmed]);
 const close = () => { controller.current?.dispose(); controller.current = null; setIntent(null); setView(empty); onOpenChange?.(false); };
 const valid = (owner: string) => mounted.current === owner && latest.current.scopeKey === owner && latest.current.allowed && latest.current.canPrepare();
 return {
  canOpen: confirmed && valid(scopeKey) && !controller.current,
  isOpen: !!intent && intent.owner === scopeKey,
  open(anchor: DocumentBlockPlacement) {
   boundary(); if (controller.current || !draft || !valid(scopeKey)) return;
   const section = draft.sections.find(row => row.id === anchor.sectionId); if (!section) return;
   const name = (id: string | null) => { const block = section.blocks.find(row => row.id === id); return block && ('title' in block ? block.title : block.type === 'text' ? 'Text' : block.type === 'gif' ? 'GIF' : block.type === 'alert' ? 'Alert' : block.type === 'tip' ? 'Tip' : 'Divider'); };
   const position = `${section.title} · ${anchor.previousBlockId ? `after ${name(anchor.previousBlockId) ?? 'the preceding block'}` : 'at the start'}${anchor.nextBlockId ? `, before ${name(anchor.nextBlockId) ?? 'the following block'}` : ', at the end'}.`;
   const current = new DocumentCapturePreparation(scope, anchor, () => valid(scopeKey),
    () => { if (controller.current === current && mounted.current === scopeKey) setView({ ...current.view }); },
    () => { if (valid(scopeKey)) latest.current.onAccessLost(); });
   controller.current = current; setIntent({ owner: scopeKey, placement: { ...anchor }, position }); onOpenChange?.(true); void current.check();
  },
  dialog: intent && intent.owner === scopeKey && draft ? <DocumentCaptureHandoffDialog position={intent.position}
   hint={confirmed && valid(scopeKey) ? view.hint : null} pending={confirmed && view.pending} error={view.error} disabled={!confirmed}
   onRetry={() => { if (valid(scopeKey)) void controller.current?.check(); }} onClose={close} /> : null,
 };
}
