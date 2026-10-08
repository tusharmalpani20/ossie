import { useRef, type ComponentProps } from "react";
import { Plus } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Menu, MenuTrigger, MenuContent, MenuGroup, MenuLabel, MenuItem } from "@ossie/ui/components/menu";
import type { DocumentInsertionActions } from "./DocumentInsertionActions";

export type DocumentInsertionMenuProps = ComponentProps<typeof DocumentInsertionActions> & { name: string };

/** Opening freezes this exact gap; creation still performs its native stale review. */
export function DocumentInsertionMenu({ anchor, first = false, disabled, name, onStep, onText, onGif, onDivider, onHeader, onCallout, onCapture, captureDisabled }: DocumentInsertionMenuProps) {
  const reviewedAnchor = useRef({ ...anchor });
  const choose = (action: (gap: typeof anchor) => void) => {
    if (!disabled) action({ ...reviewedAnchor.current });
  };
  return <Menu onOpenChange={open => { if (open) reviewedAnchor.current = { ...anchor }; }}>
    <MenuTrigger disabled={disabled} render={<Button variant="outline" />} aria-label={`Add content ${name}`}>
      <Plus aria-hidden="true" />Add content
    </MenuTrigger>
    <MenuContent aria-label={`Add content ${name}`}>
      <MenuGroup>
        <MenuLabel>{first ? "Start this Document" : "Insert at this position"}</MenuLabel>
        <MenuItem disabled={disabled || captureDisabled} onClick={() => { if (!captureDisabled) choose(onCapture); }}>Capture</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onStep)}>Step</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onText)}>Text</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onGif)}>GIF</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onDivider)}>Divider</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onHeader)}>Header</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("tip", gap))}>Tip</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("alert", gap))}>Alert</MenuItem>
      </MenuGroup>
    </MenuContent>
  </Menu>;
}
