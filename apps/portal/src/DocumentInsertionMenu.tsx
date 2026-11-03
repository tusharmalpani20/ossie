import { useRef, type ComponentProps } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Menu, MenuTrigger, MenuContent, MenuGroup, MenuItem } from "@ossie/ui/components/menu";
import type { DocumentInsertionActions } from "./DocumentInsertionActions";
import "./document-insertion-menu.css";

export type DocumentInsertionMenuProps = ComponentProps<typeof DocumentInsertionActions> & { name: string; supportingOnly?: boolean };
type InsertionKind = "add" | "step" | "text" | "tip" | "alert" | "capture" | "header" | "gif" | "divider";

/** Original, theme-colored marks share the editor's action stroke. */
export function DocumentInsertionIcon({ kind }: { kind: InsertionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === "add" ? <path d="M12 4v16M4 12h16" />
      : kind === "step" ? <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8 9 2-1v8M14 9h3M14 13h3" /></>
      : kind === "text" ? <path d="M4 5h16M12 5v14M8 19h8M4 9V5M20 9V5" />
      : kind === "tip" ? <><path d="M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7M8 18h8M10 21h4M8 15h8" /></>
      : kind === "alert" ? <><path d="m12 3 10 18H2zM12 9v5M12 17v.5" /></>
      : kind === "capture" ? <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /></>
      : kind === "header" ? <path d="M5 4v16M19 4v16M5 12h14" />
      : kind === "gif" ? <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m9 8 7 4-7 4z" /></>
      : <path d="M3 8h18M3 16h18" />}
  </svg>;
}

/** Opening freezes this exact gap; creation still performs its native stale review. */
export function DocumentInsertionMenu({ anchor, first = false, supportingOnly = false, disabled, name, onStep, onText, onGif, onDivider, onHeader, onCallout, onCapture, captureDisabled, onSection }: DocumentInsertionMenuProps) {
  const reviewedAnchor = useRef({ ...anchor });
  const choose = (action: (gap: typeof anchor) => void) => {
    if (!disabled) action({ ...reviewedAnchor.current });
  };
  return <Menu orientation="horizontal" onOpenChange={open => { if (open) reviewedAnchor.current = { ...anchor }; }}>
    <MenuTrigger disabled={disabled} render={<IconButton variant="neutral" label={`Add content ${name}`} />} aria-label={`Add content ${name}`}
      data-first-document-text={first ? "" : undefined}>
      <DocumentInsertionIcon kind="add" />
    </MenuTrigger>
    <MenuContent className={`document-insertion-palette${onSection ? " document-insertion-palette-with-section" : ""}`} align="center" aria-label={`Add content ${name}`}>
      <MenuGroup>
        {onSection && <MenuItem disabled={disabled} onClick={() => choose(onSection)}><DocumentInsertionIcon kind="header" />Section</MenuItem>}
        {!supportingOnly && <MenuItem disabled={disabled} onClick={() => choose(onStep)}><DocumentInsertionIcon kind="step" />Step</MenuItem>}
        <MenuItem disabled={disabled} onClick={() => choose(onText)}><DocumentInsertionIcon kind="text" />Text</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("tip", gap))}><DocumentInsertionIcon kind="tip" />Tip</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("alert", gap))}><DocumentInsertionIcon kind="alert" />Alert</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onHeader)}><DocumentInsertionIcon kind="header" />Header</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onGif)}><DocumentInsertionIcon kind="gif" />GIF</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onDivider)}><DocumentInsertionIcon kind="divider" />Divider</MenuItem>
        {!supportingOnly && <MenuItem disabled={disabled || captureDisabled} onClick={() => { if (!captureDisabled) choose(onCapture); }}><DocumentInsertionIcon kind="capture" />Capture</MenuItem>}
      </MenuGroup>
    </MenuContent>
  </Menu>;
}
