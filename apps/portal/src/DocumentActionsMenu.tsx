import { useLayoutEffect, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Menu, MenuTrigger, MenuContent, MenuItem, MenuSeparator } from "@ossie/ui/components/menu";

type Action = (invoker: HTMLButtonElement) => boolean;

/** Lifecycle dialogs retain this button after their menu item has disappeared. */
export function DocumentActionsMenu({ unavailable, historyDisabled, duplicateDisabled,
  deleteDisabled, onHistory, onDuplicate, onDelete }: {
  unavailable: boolean;
  historyDisabled: boolean;
  duplicateDisabled: boolean;
  deleteDisabled: boolean;
  onHistory?: () => boolean;
  onDuplicate?: Action;
  onDelete?: Action;
}) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const handingOff = useRef(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (unavailable) { handingOff.current = true; setOpen(false); }
  }, [unavailable]);
  const choose = (disabled: boolean, action?: Action) => {
    if (!unavailable && !disabled && trigger.current && action) {
      // Menu cleanup must not steal the new dialog's initial focus.
      handingOff.current = action(trigger.current);
    }
  };
  if (!onHistory && !onDuplicate && !onDelete) return null;
  return <Menu open={open && !unavailable} onOpenChange={value => {
    if (value) handingOff.current = false;
    setOpen(value && !unavailable);
  }}>
    <MenuTrigger ref={trigger} disabled={unavailable} render={<Button variant="neutral" />}
      aria-label="More Document actions"><Ellipsis aria-hidden="true" />More</MenuTrigger>
    <MenuContent aria-label="Document actions" align="end"
      finalFocus={() => unavailable || handingOff.current ? false : trigger.current}>
      {onHistory && <MenuItem disabled={historyDisabled}
        onClick={() => choose(historyDisabled, onHistory)}>Document history</MenuItem>}
      {onDuplicate && <MenuItem disabled={duplicateDisabled}
        onClick={() => choose(duplicateDisabled, onDuplicate)}>Duplicate saved Document</MenuItem>}
      {onDelete && <>
        {(onHistory || onDuplicate) && <MenuSeparator />}
        <MenuItem variant="danger" disabled={deleteDisabled}
          onClick={() => choose(deleteDisabled, onDelete)}>Delete Document</MenuItem>
      </>}
    </MenuContent>
  </Menu>;
}
