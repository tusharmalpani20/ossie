import type { AnyCaptureEditorHint } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { RefreshCw, ArrowLeft } from 'lucide-react';
import './document-option-dialog.css';
import './capture-handoff-dialog.css';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';

/** The sole inert page hint is not a credential, destination receipt, or recording permission. */
export function DocumentCaptureHandoffDialog({ hint: proposal, pending, error, position, disabled, onRetry, onClose, kind = 'document', returnFocus }: {
 hint: AnyCaptureEditorHint | null; pending: boolean; error: string; position: string; disabled: boolean;
 onRetry: () => void; onClose: () => void; kind?: 'document' | 'demo'; returnFocus?: () => HTMLElement | null;
}) {
 const hint = proposal?.destination.kind === kind ? proposal : null;
 return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
  <DialogContent className="document-option-dialog capture-handoff-dialog" finalFocus={() => { const target = returnFocus ? returnFocus() : document.getElementById(kind === 'demo' ? 'demo-selected-heading' : 'draft-selected-heading'); target?.scrollIntoView({ block: 'center' }); return target; }}>
   <header className="document-option-header"><DialogTitle>Capture at this position</DialogTitle>
   <DialogDescription>{position}</DialogDescription></header><div className="document-option-body">
   {hint ? <>
    <p role="status">Ready to capture here. Recording has not started.</p>
    <ol>
     <li>Open the Ossie extension on this page. Choose {kind === 'demo' ? 'Demo' : 'Document'} → Position from editor → Check editor position.</li>
     <li>Switch to the tab you want to record.</li>
     <li>Open the extension, review the position and choose Start.</li>
    </ol>
    <script type="application/json" data-ossie-capture-editor-hint>{JSON.stringify(hint)}</script>
   </> : <p role="status">{pending ? `Checking the saved ${kind === 'demo' ? 'Demo' : 'Document'} and exact position…` : error || 'The position is not confirmed.'}</p>}
   {hint && <p>Keep this editor open until the position is confirmed. If nearby {kind === 'demo' ? 'Screens' : 'blocks'} move, choose Capture again.</p>}
   </div><div className="document-option-footer">
    <IconButton label="Close" variant="neutral" onClick={onClose}><ArrowLeft aria-hidden="true" /></IconButton>
    {(hint || !pending) && <IconButton label={hint ? 'Refresh saved position' : 'Retry saved position check'} disabled={disabled || pending} onClick={onRetry}><RefreshCw aria-hidden="true" /></IconButton>}
   </div>
  </DialogContent>
 </Dialog>;
}
