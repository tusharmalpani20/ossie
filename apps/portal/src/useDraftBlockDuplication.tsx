import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import { useEffect, useRef, useState } from 'react';
import type { DocumentBlock, DocumentDraft } from '@ossie/shared';
import type { useDraftCollaboration } from './useDraftCollaboration';
import { DocumentBlockDuplicateDialog } from './DocumentBlockDuplicateDialog';
import { documentBlockKindName } from './document-block-duplication-review';

/** One retained review follows its original controller even if editor selection changes. */
export function useDraftBlockDuplication({ draft, activeId, projectId, contentId, collaboration, onSelect, onNotice, onAccessLost }: {
  draft: DocumentDraft | null; activeId: string | undefined; projectId: string; contentId: string; collaboration: ReturnType<typeof useDraftCollaboration>;
  onSelect: (id: string) => void; onNotice: (message: string) => void; onAccessLost: () => void;
}) {
  const [target, setTarget] = useState<{ id: string; kind: DocumentBlock['type']; initialDraft: DocumentDraft } | null>(null);
  const trigger = useRef<HTMLElement | null>(null), active = useRef(true), focus = useRef<string | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (!target && focus.current && focus.current === activeId) {
      const heading = document.getElementById('draft-selected-heading');
      if (heading) { heading.focus(); focus.current = null; }
    }
  }, [target, activeId]);
  const kind = target?.kind;
  const state = kind === 'step' ? collaboration.step : kind === 'header' ? collaboration.header : kind === 'divider' ? collaboration.divider : kind === 'gif' ? collaboration.gif : kind === 'text' ? collaboration.text : collaboration.callout;
  function review() {
    if (kind === 'step') collaboration.reviewStep(); else if (kind === 'header') collaboration.reviewHeader();
    else if (kind === 'divider') collaboration.reviewDivider(); else if (kind === 'gif') collaboration.reviewGif();
    else if (kind === 'text') collaboration.dismissTextError(); else collaboration.reviewCallout();
  }
  function check() {
    if (kind === 'step') void collaboration.checkStep(); else if (kind === 'header') void collaboration.checkHeader();
    else if (kind === 'divider') void collaboration.checkDivider(); else if (kind === 'gif') void collaboration.checkGif();
    else if (kind === 'text') void collaboration.checkText(); else void collaboration.checkCallout();
  }
  function onMediaFailure() {
    void api<ContentReceipt>(`/api/contents/${contentId}`).catch(reason => {
      if (active.current && reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status)) onAccessLost();
    });
  }
  function close() { review(); setTarget(null); }
  return {
    isOpen: target !== null,
    kind,
    open(block: DocumentBlock) {
      if (!draft || target || collaboration.stale || !collaboration.connected || !collaboration.synced) return;
      trigger.current = document.activeElement as HTMLElement | null;
      collaboration.boundary(); onNotice(''); setTarget({ id: block.id, kind: block.type, initialDraft: structuredClone(draft) });
    },
    dialog: target && draft ? <DocumentBlockDuplicateDialog key={`${target.id}:${target.kind}`} projectId={projectId} draft={draft} initialDraft={target.initialDraft} blockId={target.id} kind={target.kind}
      state={state} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced} trigger={trigger.current}
      onPrepare={placement => collaboration.reviewDocumentBlockDuplication(target.id, target.kind, placement)}
      onDuplicate={collaboration.duplicateDocumentBlock} onReview={review} onCheck={check} onMediaFailure={onMediaFailure}
      onDone={id => {
        if (!active.current) return;
        if (!collaboration.stale && draft.sections.some(section => section.blocks.some(block => block.id === id))) {
          focus.current = id; onSelect(id); onNotice(`${documentBlockKindName(target.kind)} duplicated. Your Undo can hide the copy.`);
        } else onNotice('The copy was confirmed. Review the current Draft before selecting it.');
        close();
      }} onClose={close} /> : null,
  };
}
