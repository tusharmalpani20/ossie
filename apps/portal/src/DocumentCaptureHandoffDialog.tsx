import type { CaptureEditorHint } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';

/** The sole inert page hint is not a credential, destination receipt, or recording permission. */
export function DocumentCaptureHandoffDialog({ hint, pending, error, position, disabled, onRetry, onClose }: {
 hint: CaptureEditorHint | null; pending: boolean; error: string; position: string; disabled: boolean;
 onRetry: () => void; onClose: () => void;
}) {
 return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
  <DialogContent finalFocus={() => { const target = document.getElementById('draft-selected-heading'); target?.scrollIntoView({ block: 'center' }); return target; }}>
   <DialogTitle>Capture at this position</DialogTitle>
   <DialogDescription>{position} Preparation only. Recording has not started.</DialogDescription>
   {hint ? <>
    <p role="status">This saved position is ready to check in the Ossie extension.</p>
    <ol>
     <li>Open the Ossie toolbar on this editor page.</li>
     <li>Choose Document, then Position from editor and Check editor position.</li>
     <li>Close the popup and switch to the tab you want to record.</li>
     <li>Open the Ossie toolbar again, review the prepared position, then choose Start.</li>
    </ol>
    <Button variant="neutral" disabled={disabled || pending} onClick={onRetry}>Refresh saved position</Button>
    <script type="application/json" data-ossie-capture-editor-hint>{JSON.stringify(hint)}</script>
   </> : <p role="status">{pending ? 'Checking the saved Document and exact position…' : error || 'The position is not confirmed.'}</p>}
   {!hint && !pending && <Button variant="neutral" disabled={disabled} onClick={onRetry}>Retry saved position check</Button>}
   <p>Keep this page open until the extension confirms its checked position. Moving a neighboring block requires choosing Capture again.</p>
   <Button variant="neutral" onClick={onClose}>Close</Button>
  </DialogContent>
 </Dialog>;
}
