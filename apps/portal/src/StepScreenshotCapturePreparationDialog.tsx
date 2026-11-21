import { RefreshCw, ArrowLeft } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import './screenshot-removal.css';
import './document-option-dialog.css';
import type { StepScreenshotCaptureHint } from '@ossie/shared';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
/** Inert preparation only; a separate extension action acquires one screenshot. */
export function StepScreenshotCapturePreparationDialog({hint,pending,error,stepTitle,documentTitle,disabled,onRefresh,onClose,returnFocus}: {
  hint:StepScreenshotCaptureHint|null;pending:boolean;error:string;stepTitle:string;documentTitle:string;disabled:boolean;
  onRefresh:()=>void;onClose:()=>void;returnFocus:()=>HTMLElement|null;
}) {
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogContent className="document-option-dialog" finalFocus={()=>{const target=returnFocus();target?.scrollIntoView({block:'center'});return target;}}>
      <header className="document-option-header"><DialogTitle>Capture a screenshot for this Step</DialogTitle>
      <DialogDescription>For <strong>{stepTitle}</strong> in <strong>{documentTitle}</strong>.</DialogDescription></header><div className="document-option-body">
      {hint ? <>
        <ol className="list-decimal space-y-2 ps-5">
          <li>On this tab, open the Ossie extension and choose <strong>Attach a screenshot</strong> under Capture.</li>
          <li>Switch to the tab you want to capture, open Ossie there, and choose <strong>Take screenshot</strong>.</li>
          <li>Choose <strong>Review attachment in Ossie</strong>, then review and attach the image to this Step.</li>
        </ol>
        <script type="application/json" data-ossie-step-screenshot-capture-hint>{JSON.stringify(hint)}</script>
      </> : <p role={error?'alert':'status'}>{pending?'Checking the saved empty Step…':error || 'The screenshot target is not confirmed.'}</p>}
      </div><div className="screenshot-removal-actions document-option-footer"><IconButton variant="neutral" disabled={disabled || pending} onClick={onRefresh} label={hint?'Refresh saved target':'Retry saved target check'}><RefreshCw aria-hidden="true" /></IconButton>
      <IconButton variant="neutral" onClick={onClose} label={"Close"}><ArrowLeft aria-hidden="true" /></IconButton></div>
    </DialogContent>
  </Dialog>;
}
