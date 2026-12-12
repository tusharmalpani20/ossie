import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { X } from "lucide-react";
import { DraftEditorInspector } from "./DraftEditorInspector";
import { switchComposerView, useGuideComposerPosition } from "./useGuideComposerPosition";
import "./demo-overlay-composer.css";

type Props = {
  title: string;
  dirty: boolean;
  locked: boolean;
  confirmed: RefObject<boolean>;
  returnTarget?: HTMLElement | null;
  initialFocus: () => HTMLElement | null;
  onCancel: () => void;
  onSubmit: () => void;
  action: ReactNode;
  children: ReactNode;
};

/** Keep the picture visible while the author names the rectangle they just drew. */
export function DemoOverlayComposer({ title, dirty, locked, confirmed, returnTarget, initialFocus, onCancel, onSubmit, action, children }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const invoker = useRef(typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [discard, setDiscard] = useState(false);
  const composer = useGuideComposerPosition(".demo-cta-placement-outline");
  function keepEditing() {
    switchComposerView(false, setDiscard, initialFocus);
  }
  function cancel() {
    if (locked) return;
    if (discard) keepEditing();
    else if (dirty) switchComposerView(true, setDiscard, initialFocus);
    else onCancel();
  }
  return <DraftEditorInspector kind="demo" className="demo-overlay-composer" onDemand open suspended={false} showCloseAction={false}
    title={title} trigger={trigger} initialFocus={initialFocus}
    finalFocus={() => {
      if (confirmed.current) return false;
      const target = returnTarget ?? invoker.current;
      requestAnimationFrame(() => {
        if (target?.isConnected && !target.matches(':disabled,[aria-disabled="true"]') && target.getClientRects().length) target.focus();
        else document.getElementById("demo-selected-heading")?.focus();
      });
      return false;
    }}
    onOpenChange={open => { if (!open) cancel(); }}
    footer={discard ? <footer>
      <Button data-keep-editing="" autoFocus variant="neutral" onClick={keepEditing}>Keep editing</Button>
      <Button variant="danger" disabled={locked} onClick={onCancel}>Discard</Button>
    </footer> : <footer>
      <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={cancel}><X /></IconButton>
      {action}
    </footer>}>
    {discard && <strong role="alert">Discard these changes?</strong>}
    <div ref={composer} hidden={discard} onKeyDown={event => {
      if (event.nativeEvent.isComposing) { event.stopPropagation(); return; }
      if (event.key === "Enter" && event.target === initialFocus()) {
        event.preventDefault();
        if (!locked) onSubmit();
      }
    }}>{children}</div>
  </DraftEditorInspector>;
}
