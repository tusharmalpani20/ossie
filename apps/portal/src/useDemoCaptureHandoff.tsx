import { useLayoutEffect, useRef, useState } from 'react';
import type { DemoScreenPlacement, DemoDraft } from '@ossie/shared';
import type { DemoCaptureHandoffScope } from './demo-capture-handoff';
import { DemoCapturePreparation, type DemoCapturePreparationView } from './demo-capture-preparation';
import { demoCaptureGapPresent } from './demo-capture-gap';
import { DocumentCaptureHandoffDialog } from './DocumentCaptureHandoffDialog';
const empty: DemoCapturePreparationView = { pending: false, hint: null, error: '' };

/** Own the proposal outside the Dialog; unconfirmed edits or a changed original gap retire its hint. */
export function useDemoCaptureHandoff({ scope, scopeKey, draft, allowed, canPrepare, boundary, onAccessLost }: {
 scope: DemoCaptureHandoffScope; scopeKey: string; draft: DemoDraft | null; allowed: boolean;
 canPrepare: () => boolean; boundary: () => void; onAccessLost: () => void;
}) {
 const [intent, setIntent] = useState<{ owner: string; placement: DemoScreenPlacement; position: string; returnFocus?: () => HTMLElement | null } | null>(null);
 const [view, setView] = useState(empty);
 const gapPresent = !intent || intent.owner !== scopeKey || demoCaptureGapPresent(draft, intent.placement);
 const confirmed = allowed && canPrepare() && gapPresent;
 const controller = useRef<DemoCapturePreparation | null>(null), latest = useRef({ scopeKey, allowed: confirmed, canPrepare, onAccessLost });
 latest.current = { scopeKey, allowed: confirmed, canPrepare, onAccessLost };
 const mounted = useRef<string | null>(scopeKey);
 useLayoutEffect(() => { mounted.current = scopeKey; return () => { mounted.current = null; controller.current?.dispose(); controller.current = null; }; }, [scopeKey]);
 useLayoutEffect(() => { if (!confirmed) controller.current?.retire(); }, [confirmed]);
 const close = () => { controller.current?.dispose(); controller.current = null; setIntent(null); setView(empty); };
 const valid = (owner: string) => mounted.current === owner && latest.current.scopeKey === owner && latest.current.allowed && latest.current.canPrepare();
 return {
  canOpen: confirmed && valid(scopeKey) && !controller.current,
  isOpen: !!intent && intent.owner === scopeKey,
  open(anchor: DemoScreenPlacement, returnFocus?: () => HTMLElement | null) {
   boundary(); if (controller.current || !draft || !valid(scopeKey)) return false;
   const chapter = draft.chapters.find(row => row.id === anchor.chapterId); if (!chapter) return false;
   const name = (id: string | null) => chapter.screens.find(row => row.id === id)?.title;
   const position = `${chapter.title} · ${anchor.previousScreenId ? `after ${name(anchor.previousScreenId) ?? 'the preceding Screen'}` : 'at the start'}${anchor.nextScreenId ? `, before ${name(anchor.nextScreenId) ?? 'the following Screen'}` : ', at the end'}.`;
   const current = new DemoCapturePreparation(scope, anchor, () => valid(scopeKey),
    () => { if (controller.current === current && mounted.current === scopeKey) setView({ ...current.view }); },
    () => { if (valid(scopeKey)) latest.current.onAccessLost(); });
   controller.current = current; setIntent({ owner: scopeKey, placement: { ...anchor }, position, returnFocus }); void current.check(); return true;
  },
  dialog: intent && intent.owner === scopeKey && draft ? <DocumentCaptureHandoffDialog kind="demo" position={intent.position} returnFocus={() => mounted.current === intent.owner ? intent.returnFocus?.() ?? document.getElementById('demo-selected-heading') : null}
   hint={confirmed && valid(scopeKey) ? view.hint : null} pending={confirmed && view.pending} error={view.error} disabled={!confirmed}
   onRetry={() => { if (valid(scopeKey)) void controller.current?.check(); }} onClose={close} /> : null,
 };
}
