import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import "./document-editor-inspector.css";

/** Only controlled fields move between desktop and the sheet; live prose stays in the canvas. */
export function DocumentEditorInspector({ title, children, open, suspended, onOpenChange, trigger, focusMetadata = false, focusCreatedTitle = false, connectionNotice }: {
  title: string;
  children: ReactNode;
  open: boolean;
  suspended: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  focusMetadata?: boolean;
  focusCreatedTitle?: boolean;
  connectionNotice?: string;
}) {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 1049px)").matches);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1049px)");
    const change = () => setNarrow(media.matches);
    change(); media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  if (!narrow) return <aside className="document-editor-inspector workspace-card" aria-label="Selected block details">
    <h2>{title}</h2>{children}
  </aside>;
  return <Dialog open={open && !suspended} onOpenChange={onOpenChange}>
    <DialogContent className="document-editor-inspector document-editor-inspector-sheet"
      initialFocus={() => {
        // Creation hooks can run before the sheet portal attaches. Hand off
        // confirmed title focus at Dialog's actual mounted focus boundary.
        const selector = focusMetadata ? 'input[id$="-locale"]' : focusCreatedTitle ? 'input[id$="-title"]' : null;
        return selector ? document.querySelector<HTMLInputElement>(`.document-editor-inspector ${selector}`) ?? heading.current : heading.current;
      }}
      finalFocus={() => {
        const target = document.getElementById("draft-selected-heading") ?? trigger.current;
        // Dialog restores focus without scrolling; the selected card may be
        // below the viewport after editing a taller canvas header.
        target?.scrollIntoView({ block: "nearest" });
        return target;
      }}>
      <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
      <DialogDescription>{connectionNotice ? `${connectionNotice}. Close details to reconnect. Unapplied changes are retained.` : "Edit this selection. Closing details retains unapplied changes."}</DialogDescription>
      <div className="document-editor-inspector-fields">{children}</div>
      <Button variant="neutral" onClick={() => onOpenChange(false)}>Done editing</Button>
    </DialogContent>
  </Dialog>;
}
