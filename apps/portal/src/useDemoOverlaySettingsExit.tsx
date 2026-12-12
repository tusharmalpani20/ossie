import { useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";

/** Keep the settings mounted until the author explicitly leaves their local edits. */
export function useDemoOverlaySettingsExit({ dirty, locked, canLeave, onClose, onDelete, description }: {
  dirty: boolean;
  locked: boolean;
  canLeave: () => boolean;
  onClose: () => void;
  onDelete?: () => void;
  description: string;
}) {
  const [pending, setPending] = useState<"close" | "delete" | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  function leave(action: "close" | "delete", discard = false) {
    if (locked || !canLeave()) return;
    if (dirty && !discard) setPending(action);
    else if (action === "delete") onDelete?.();
    else onClose();
  }
  return {
    onOpenChange: (open: boolean) => { if (!open) leave("close"); },
    onDelete: () => leave("delete"),
    confirmation: pending && <Dialog open onOpenChange={open => { if (!open) setPending(null); }}>
      <DialogContent initialFocus={keep}>
        <DialogTitle>Discard unsaved settings?</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <div className="demo-dialog-actions">
          <Button ref={keep} variant="neutral" onClick={() => setPending(null)}>Keep editing</Button>
          <Button variant="danger" disabled={locked} onClick={() => leave(pending, true)}>Discard changes</Button>
        </div>
      </DialogContent>
    </Dialog>,
  };
}
