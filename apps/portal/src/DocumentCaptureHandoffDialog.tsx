import type { AnyCaptureEditorHint } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { RefreshCw, ArrowLeft } from 'lucide-react';
import './document-option-dialog.css';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';

/** The sole inert page hint is not a credential, destination receipt, or recording permission. */
export function DocumentCaptureHandoffDialog({ hint: proposal, pending, error, position, disabled, onRetry, onClose, kind = 'document', returnFocus }: {
 hint: AnyCaptureEditorHint | null; pending: boolean; error: string; position: string; disabled: boolean;
 onRetry: () => void; onClose: () => void; kind?: 'document' | 'demo'; returnFocus?: () => HTMLElement | null;
}) {
 const hint = proposal?.destination.kind === kind ? proposal : null;
 return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
  <DialogContent className="document-option-dialog" finalFocus={() => { const target = returnFocus ? returnFocus() : document.getElementById(kind === 'demo' ? 'demo-selected-heading' : 'draft-selected-heading'); target?.scrollIntoView({ block: 'center' }); return target; }}>
   <header className="document-option-header"><DialogTitle>Capture at this position</DialogTitle>
   <DialogDescription>{position} Preparation only. Recording has not started.</DialogDescription></header><div className="document-option-body">
   {hint ? <>
    <p role="status">This saved position is ready to check in the Ossie extension.</p>
    <ol>
     <li>Open the Ossie toolbar on this editor page.</li>
     <li>Choose {kind === 'demo' ? 'Demo' : 'Document'}, then Position from editor and Check editor position.</li>
     <li>Close the popup and switch to the tab you want to record.</li>
     <li>Open the Ossie toolbar again, review the prepared position, then choose Start.</li>
    </ol>
    <script type="application/json" data-ossie-capture-editor-hint>{JSON.stringify(hint)}</script>
   </> : <p role="status">{pending ? `Checking the saved ${kind === 'demo' ? 'Demo' : 'Document'} and exact position…` : error || 'The position is not confirmed.'}</p>}
   <p>Keep this page open until the extension confirms its checked position. Moving a neighboring {kind === 'demo' ? 'Screen' : 'block'} requires choosing Capture again.</p>
   </div><div className="document-option-footer">
    <IconButton label="Close" variant="neutral" onClick={onClose}><ArrowLeft aria-hidden="true" /></IconButton>
    {(hint || !pending) && <IconButton label={hint ? 'Refresh saved position' : 'Retry saved position check'} disabled={disabled || pending} onClick={onRetry}><RefreshCw aria-hidden="true" /></IconButton>}
   </div>
  </DialogContent>
 </Dialog>;
}
