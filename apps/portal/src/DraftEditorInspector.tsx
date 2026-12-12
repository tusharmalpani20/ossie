import { useEffect, useRef, useState, type ReactNode, type ComponentProps, type RefObject, type KeyboardEvent } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import "./document-editor-inspector.css";

/** A single details view uses the surface's breakpoint and focus handoff. */
export function DraftEditorInspector({ kind = "document", title, children, open, suspended, onOpenChange, trigger, focusMetadata = false, focusCreatedTitle = false, connectionNotice, initialFocus, finalFocus, keepMounted = false, interactionActive = false, onDemand = false, showCloseAction = true, footer, className = "" }: {
  className?: string;
  footer?: ReactNode;
  kind?: "document" | "demo";
  title: string;
  children: ReactNode;
  open: boolean;
  suspended: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  focusMetadata?: boolean;
  focusCreatedTitle?: boolean;
  connectionNotice?: string;
  initialFocus?: () => HTMLElement | null;
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
  keepMounted?: boolean;
  interactionActive?: boolean;
  onDemand?: boolean;
  showCloseAction?: boolean;
}) {
  // Document settings are requested explicitly; they never occupy a permanent rail.
  const query = kind === "demo" && !onDemand ? "(max-width: 700px)" : "(min-width: 0px)";
  const [desiredNarrow, setDesiredNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  const [narrow, setNarrow] = useState(desiredNarrow);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const media = window.matchMedia(query);
    const change = () => setDesiredNarrow(media.matches);
    change(); media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [query]);
  useEffect(() => {
    // Preserve the single editor's local Link selection and composition view
    // until its interaction finishes. Actual scope disposal still unmounts us.
    if (!interactionActive) setNarrow(desiredNarrow);
  }, [desiredNarrow, interactionActive]);
  function containTab(event: KeyboardEvent<HTMLDivElement>) {
    const popup = event.currentTarget;
    // Portalled Select/menu controls own their keyboard handling. At the sheet
    // edge, wrap synchronously rather than moving to an offscreen focus guard.
    if (event.key !== "Tab" || event.defaultPrevented || !popup.contains(event.target as Node)) return;
    const controls = [...popup.querySelectorAll<HTMLElement>('button,input:not([type="hidden"]),textarea,select,a[href],[tabindex]')]
      .filter(element => element.tabIndex >= 0 && !element.matches(':disabled,[aria-disabled="true"]')
        && !element.closest('[hidden],[inert]') && element.getClientRects().length && getComputedStyle(element).visibility === "visible");
    const first = controls[0], last = controls.at(-1), active = document.activeElement;
    if (!first || !last) { event.preventDefault(); popup.focus(); return; }
    if (event.shiftKey ? active === first || active === popup || active === heading.current : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  if (!narrow) return <aside className={`document-editor-inspector workspace-card${kind === "demo" ? " demo-inspector" : ""} ${className}`} aria-label={kind === "demo" ? "Selected Demo details" : "Selected block details"}>
    <h2>{title}</h2>{children}{footer}
  </aside>;
  return <Dialog open={open && !suspended} onOpenChange={onOpenChange}>
    <DialogContent className={`document-editor-inspector document-editor-inspector-sheet${footer ? " inspector-with-footer" : !showCloseAction ? " inspector-without-footer" : ""}${kind === "document" ? " document-editor-inspector-document" : ""} ${className}`} keepMounted={keepMounted}
      role={open && !suspended ? "dialog" : undefined}
      onKeyDown={containTab}
      initialFocus={() => {
        const requested = initialFocus?.();
        if (requested?.isConnected) return requested;
        // Creation hooks can run before the sheet portal attaches. Hand off
        // confirmed title focus at Dialog's actual mounted focus boundary.
        const selector = focusMetadata ? 'input[id$="-locale"]' : focusCreatedTitle ? ':is(input,textarea)[id$="-title"]' : null;
        return selector ? document.querySelector<HTMLElement>(`.document-editor-inspector ${selector}`) ?? heading.current : heading.current;
      }}
      finalFocus={finalFocus ?? (() => {
        const target = document.getElementById(kind === "demo" ? "demo-selected-heading" : "draft-selected-heading") ?? trigger.current;
        // Dialog restores focus without scrolling; the selected card may be
        // below the viewport after editing a taller canvas header.
        target?.scrollIntoView({ block: "center" });
        return target;
      })}>
      <header className="document-editor-inspector-header"><DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
      <DialogDescription>{connectionNotice ? `${connectionNotice}. Close details to reconnect. Unapplied changes are retained.` : kind === "document" || onDemand ? "" : "Edit this selection. Closing details retains unapplied changes."}</DialogDescription></header>
      <div className="document-editor-inspector-fields">{children}</div>
      {footer}
      {showCloseAction && !footer && <footer className="document-editor-inspector-footer"><IconButton label={`Close ${title}`} onClick={() => onOpenChange(false)}><Check aria-hidden="true" /></IconButton></footer>}
    </DialogContent>
  </Dialog>;
}
