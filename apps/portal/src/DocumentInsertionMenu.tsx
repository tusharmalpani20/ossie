import { useRef, type ComponentProps } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Menu, MenuTrigger, MenuContent, MenuGroup, MenuItem } from "@ossie/ui/components/menu";
import type { DocumentInsertionActions } from "./DocumentInsertionActions";
import "./document-insertion-menu.css";

export type DocumentInsertionMenuProps = ComponentProps<typeof DocumentInsertionActions> & { name: string; supportingOnly?: boolean };
type InsertionKind = "section" | "add" | "step" | "text" | "tip" | "alert" | "capture" | "header" | "gif" | "divider";

/** Original, theme-colored marks share the editor's action stroke. */
export function DocumentInsertionIcon({ kind }: { kind: InsertionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" width="20" height="20" style={{width:20,height:20}} aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === "add" ? <path d="M12 4v16M4 12h16" />
      : kind === "section" ? <><rect x="3" y="3" width="18" height="7" rx="2" /><path d="M3 14h18M3 19h18" /></>
      : kind === "step" ? <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8 9 2-1v8M14 9h3M14 13h3" /></>
      : kind === "text" ? <><path d="M4 5h16M12 5v14M8 19h8M4 8V5M20 8V5" /></>
      : kind === "tip" ? <><path d="M9 16c0-2-3-3-3-7a6 6 0 0 1 12 0c0 4-3 5-3 7M9 16h6M9 19h6M11 22h2M12 12v4" /></>
      : kind === "alert" ? <><path d="M10.6 5.2a1.6 1.6 0 0 1 2.8 0l7 12.6a1.5 1.5 0 0 1-1.3 2.2H4.9a1.5 1.5 0 0 1-1.3-2.2l7-12.6Z" /><path d="M12 9v5" /><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" /></>
      : kind === "capture" ? <><path d="M8 5H4v4M16 5h4v4M4 15v4h4M20 15v4h-4" /><rect x="7" y="8" width="10" height="8" rx="2" /><circle cx="12" cy="12" r="2" /></>
      : kind === "header" ? <><path d="M5 4v12M15 4v12M5 10h10M4 21h16" /></>
      : kind === "gif" ? <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M8 9H5v6h3v-3H7M11 9v6M15 15V9h4M15 12h3" /></>
      : <path d="M3 8h18M3 16h18" />}
  </svg>;
}

/** Opening freezes this exact gap; creation still performs its native stale review. */
export function DocumentInsertionMenu({ anchor, first = false, supportingOnly = false, disabled, name, onStep, onText, onGif, onHeader, onCallout, onCapture, captureDisabled, onSection }: DocumentInsertionMenuProps) {
  // A new Section starts after this one. Never offer it where blocks follow
  // the chosen gap: moving those blocks would be a separate structural edit.
  const canAddSection = onSection && anchor.nextBlockId === null;
  const reviewedAnchor = useRef({ ...anchor });
  const choose = (action: (gap: typeof anchor) => void) => {
    if (!disabled) action({ ...reviewedAnchor.current });
  };
  return <Menu orientation="horizontal" onOpenChange={open => { if (open) reviewedAnchor.current = { ...anchor }; }}>
    <MenuTrigger disabled={disabled} render={<IconButton variant="neutral" label={`Add content ${name}`} />} aria-label={`Add content ${name}`}
      data-first-document-text={first ? "" : undefined}>
      <DocumentInsertionIcon kind="add" />
    </MenuTrigger>
    <MenuContent className={`document-insertion-palette${canAddSection ? " document-insertion-palette-with-section" : ""}`} align="center" aria-label={`Add content ${name}`}>
      <MenuGroup>
        {canAddSection && <MenuItem disabled={disabled} onClick={() => { if (reviewedAnchor.current.nextBlockId === null) choose(onSection); }}><DocumentInsertionIcon kind="section" />Section</MenuItem>}
        {!supportingOnly && <MenuItem disabled={disabled} onClick={() => choose(onStep)}><DocumentInsertionIcon kind="step" />Step</MenuItem>}
        <MenuItem disabled={disabled} onClick={() => choose(onText)}><DocumentInsertionIcon kind="text" />Text</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("tip", gap))}><DocumentInsertionIcon kind="tip" />Tip</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(gap => onCallout("alert", gap))}><DocumentInsertionIcon kind="alert" />Alert</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onHeader)}><DocumentInsertionIcon kind="header" />Header</MenuItem>
        <MenuItem disabled={disabled} onClick={() => choose(onGif)}><DocumentInsertionIcon kind="gif" />GIF</MenuItem>
        {!supportingOnly && <MenuItem disabled={disabled || captureDisabled} onClick={() => { if (!captureDisabled) choose(onCapture); }}><DocumentInsertionIcon kind="capture" />Capture</MenuItem>}
      </MenuGroup>
    </MenuContent>
  </Menu>;
}
