import { RefreshCw, ArrowLeft } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import './screenshot-removal.css';
import './document-option-dialog.css';
import type { StepScreenshotCaptureHint } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
/** Inert preparation only; a separate extension action acquires one screenshot. */
export function StepScreenshotCapturePreparationDialog({hint,pending,error,stepTitle,documentTitle,disabled,onRefresh,onClose,returnFocus}: {
  hint:StepScreenshotCaptureHint|null;pending:boolean;error:string;stepTitle:string;documentTitle:string;disabled:boolean;
  onRefresh:()=>void;onClose:()=>void;returnFocus:()=>HTMLElement|null;
}) {
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogContent className="document-option-dialog" finalFocus={()=>{const target=returnFocus();target?.scrollIntoView({block:'center'});return target;}}>
      <header className="document-option-header"><DialogTitle>Capture one screenshot</DialogTitle>
      <DialogDescription>For <strong>{stepTitle}</strong> in <strong>{documentTitle}</strong>.</DialogDescription></header><div className="document-option-body">
      {hint ? <>
        <div className="screenshot-removal-policy"><strong>Saved empty Step checked</strong><p>No screenshot is attached yet.</p></div>
        <ol>
          <li>Open the Ossie toolbar on this editor page and check this screenshot target.</li>
          <li>Close the popup, then switch to the tab you want to capture.</li>
          <li>Open Ossie there and choose <strong>Take screenshot</strong>.</li>
        </ol>
        <script type="application/json" data-ossie-step-screenshot-capture-hint>{JSON.stringify(hint)}</script>
      </> : <p role="status">{pending?'Checking the saved empty Step…':error || 'The screenshot target is not confirmed.'}</p>}
      <p>One screenshot only. It is saved to this Project’s Media Library; review and Attach in Ossie afterward.</p>
      </div><div className="screenshot-removal-actions document-option-footer"><IconButton variant="neutral" disabled={disabled || pending} onClick={onRefresh} label={hint?'Refresh saved target':'Retry saved target check'}><RefreshCw aria-hidden="true" /></IconButton>
      <IconButton variant="neutral" onClick={onClose} label={"Close"}><ArrowLeft aria-hidden="true" /></IconButton></div>
    </DialogContent>
  </Dialog>;
}
