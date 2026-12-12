import { useLayoutEffect, useRef, useState } from "react";
import { AnalyticsActionIcon, DuplicateActionIcon, HistoryActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Ellipsis } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { Menu, MenuTrigger, MenuContent, MenuItem, MenuSeparator } from "@ossie/ui/components/menu";

type Action = (invoker: HTMLButtonElement) => boolean;

/** Lifecycle dialogs retain this button after their menu item has disappeared. */
export function DraftActionsMenu({ kind, unavailable, historyDisabled, duplicateDisabled,
  deleteDisabled, onAnalytics, onHistory, onDuplicate, onDelete, historyDescriptionId, renameDisabled, onRename, compact = false }: {
  kind: "document" | "demo";
  compact?: boolean;
  unavailable: boolean;
  historyDisabled: boolean;
  duplicateDisabled: boolean;
  deleteDisabled: boolean;
  renameDisabled?: boolean;
  onRename?: () => boolean;
  onHistory?: () => boolean;
  onAnalytics?: () => void;
  historyDescriptionId?: string;
  onDuplicate?: Action;
  onDelete?: Action;
}) {
  const noun = kind === "document" ? "Document" : "Demo";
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
  if (!onAnalytics && !onRename && !onHistory && !onDuplicate && !onDelete) return null;
  return <Menu open={open && !unavailable} onOpenChange={value => {
    if (value) handingOff.current = false;
    setOpen(value && !unavailable);
  }}>
    <MenuTrigger ref={trigger} disabled={unavailable} render={compact ? <IconButton variant="neutral" label={`More ${noun} actions`} /> : <Button variant="neutral" />}
      aria-label={`More ${noun} actions`}><Ellipsis aria-hidden="true" />{!compact && "More"}</MenuTrigger>
    <MenuContent aria-label={`${noun} actions`} align="end"
      finalFocus={() => unavailable || handingOff.current ? false : trigger.current}>
      {onRename && <MenuItem disabled={renameDisabled}
        onClick={() => choose(!!renameDisabled, onRename)}>Rename {noun}</MenuItem>}
      {onHistory && <MenuItem disabled={historyDisabled} aria-describedby={historyDescriptionId}
        onClick={() => choose(historyDisabled, onHistory)}>{kind === "document" && <HistoryActionIcon />}{noun} history</MenuItem>}
      {onAnalytics && <MenuItem onClick={() => choose(false, () => { onAnalytics(); return true; })}>
        <AnalyticsActionIcon />{noun} analytics</MenuItem>}
      {onDuplicate && <MenuItem disabled={duplicateDisabled}
        onClick={() => choose(duplicateDisabled, onDuplicate)}>{kind === "document"
          ? <><DuplicateActionIcon />Duplicate Document</> : <>Duplicate saved {noun}</>}</MenuItem>}
      {onDelete && <>
        {(onRename || onHistory || onDuplicate) && <MenuSeparator />}
        <MenuItem variant="danger" disabled={deleteDisabled}
          onClick={() => choose(deleteDisabled, onDelete)}>Delete {noun}</MenuItem>
      </>}
    </MenuContent>
  </Menu>;
}
