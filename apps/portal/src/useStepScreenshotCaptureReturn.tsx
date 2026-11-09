import './screenshot-removal.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StepScreenshotCaptureReturn } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import './document-option-dialog.css';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { StepScreenshotCaptureReturnController } from './step-screenshot-capture-return-controller';
import type { ContentReceipt } from './content-types';
import { groups } from './draft-editor-fields';
import type { useDraftCollaboration } from './useDraftCollaboration';
import type { useDraftScreenshotFlow } from './useDraftScreenshotFlow';

/** Return opens a review on the original Step; readiness never substitutes a different target. */
export function useStepScreenshotCaptureReturn({ request, receipt, actorUserId, collaboration, flow, allowed, canPrepare, onSelect, onAccessLost }: {
  request?: StepScreenshotCaptureReturn; receipt: ContentReceipt; actorUserId: string;
  collaboration: ReturnType<typeof useDraftCollaboration>; flow: ReturnType<typeof useDraftScreenshotFlow>;
  allowed: boolean; canPrepare: () => boolean; onSelect: (id: string) => void; onAccessLost: () => void;
}) {
  const [, paint] = useState(0), [closed, setClosed] = useState(false);
  const controller = useRef<StepScreenshotCaptureReturnController | null>(null);
  const current = useRef({ collaboration, flow, allowed, canPrepare, onSelect, onAccessLost });
  current.current = { collaboration, flow, allowed, canPrepare, onSelect, onAccessLost };
  const ownerKey = useRef(''), latestKey = useRef('');
  const key = request ? `${actorUserId}:${receipt.content.organizationId}:${receipt.content.id}:${receipt.content.generation}:${request.projectId}:${request.contentId}:${request.stepId}:${request.captureOperationId}` : '';
  latestKey.current = key;
  useLayoutEffect(() => { controller.current?.dispose(); controller.current = null; ownerKey.current = ''; setClosed(false); }, [key]);
  useEffect(() => {
    if (!request || closed || controller.current || !allowed || !canPrepare()) return;
    if (request.projectId !== receipt.content.projectId || request.contentId !== receipt.content.id || receipt.content.kind !== 'document') return;
    const roomIdentity = collaboration.getMetadata()?.roomIdentity;
    const live = () => latestKey.current === key && roomIdentity !== undefined && current.current.collaboration.getMetadata()?.roomIdentity === roomIdentity && current.current.allowed && current.current.canPrepare();
    const instance = new StepScreenshotCaptureReturnController({ ...request, origin:window.location.origin, generation:receipt.content.generation },
      live, () => current.current.collaboration.getStepScreenshotCaptureIdentity(request.stepId), () => paint(n=>n+1),
      () => current.current.onAccessLost(), async (destination, valid) => {
        const draft = current.current.collaboration.currentDraft();
        const original = draft && groups(draft).find(group => group.id === request.stepId && group.assetId === null);
        if (!original || !valid()) return false;
        return current.current.flow.openCaptured(original, !live(), destination, valid);
      });
    controller.current = instance; ownerKey.current = key; current.current.onSelect(request.stepId); void instance.check();
  });
  useLayoutEffect(() => {
    const instance = controller.current;
    if (instance && !instance.view.opened && !instance.isCurrent()) instance.retire();
  });
  useEffect(() => () => { controller.current?.dispose(); controller.current = null; }, []);
  const instance = controller.current, view = instance?.view;
  if (!request || closed || ownerKey.current !== key || !view || view.opened) return null;
  const original = collaboration.draft && groups(collaboration.draft).find(group => group.id === request.stepId);
  const stepTitle = original?.fields[0]?.value ?? 'Original Step';
  return <Dialog open onOpenChange={open => { if (!open) { instance.dispose(); setClosed(true); } }}>
    <DialogContent className="screenshot-removal-dialog document-option-dialog" finalFocus={() => {
      const target=flow.screenshotHeading.current; target?.scrollIntoView({block:'center'}); return target;
    }}>
      <header className="document-option-header"><DialogTitle>Review captured screenshot</DialogTitle></header>
      <div className="document-option-body">
      <DialogDescription>For <strong>{stepTitle}</strong> in <strong>{receipt.content.title}</strong>.</DialogDescription>
      {view.pending ? <p role="status">Checking the captured screenshot…</p> : <div className="screenshot-removal-policy" role="alert"><strong>The captured screenshot could not be checked</strong><p>{view.error}</p></div>}
      <div className="screenshot-removal-review"><strong>Original Step</strong><p>{stepTitle}</p><p>This check does not attach the image.</p></div>
      <p>Retry checks this same capture and Step. Review its purpose and alt text before choosing Attach.</p>
      </div>
      <div className="screenshot-removal-actions document-option-footer"><IconButton label="Close" variant="neutral" onClick={() => { instance.dispose(); setClosed(true); }}><ArrowLeft aria-hidden="true" /></IconButton>
        {!view.pending && <IconButton label="Retry capture check" disabled={!instance.isCurrent()} onClick={() => void instance.check()}><RefreshCw aria-hidden="true" /></IconButton>}</div>
    </DialogContent>
  </Dialog>;
}
