import { useEffect, useRef, useState } from "react";
import { PanelRightOpen } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";

export function OpenSidePanelButton({ onError, onOpen, reviewDirty }: {
  onError: (message: string) => void;
  onOpen: () => void;
  reviewDirty: boolean;
}) {
  const [windowId, setWindowId] = useState<number | null>(null);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    if (typeof chrome.sidePanel?.open === "function") {
      // Resolve context before the click, preserving Chrome's user-gesture grant.
      void chrome.windows.getCurrent().then((window) => {
        if (alive.current && typeof window.id === "number") setWindowId(window.id);
      }).catch(() => {});
    }
    return () => { alive.current = false; };
  }, []);

  function open() {
    if (reviewDirty || windowId === null || typeof chrome.sidePanel?.open !== "function") return;
    // Chrome requires this call directly in the trusted click handler.
    try {
      void chrome.sidePanel.open({ windowId }).then(() => {
        if (alive.current) onOpen();
      }).catch(() => {
        if (alive.current) onError("The side panel could not open. Click Open side panel again from the extension popup.");
      });
    } catch {
      if (alive.current) onError("The side panel is unavailable in this browser window.");
    }
  }

  if (location.pathname.endsWith("/sidepanel.html")) return null;

  return <IconButton type="button" label={reviewDirty ? "Save or discard your edits before opening the side panel" : "Open side panel"}
    variant="ghost" disabled={windowId === null || reviewDirty} onClick={open}>
    <PanelRightOpen aria-hidden="true" />
  </IconButton>;
}
