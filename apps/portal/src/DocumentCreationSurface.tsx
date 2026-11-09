import { useEffect, useId, type ReactNode, type RefObject } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import './document-inline-creation.css';
import './document-option-dialog.css';

/** Share the same proposal form between the existing dialog and an inline gap. */
export function DocumentCreationSurface({ inline = false, locked, title, description, importantDescription = false, initialFocus, headingRef, trigger, confirmed, onClose, children }: {
  inline?: boolean;
  locked: boolean;
  title: string;
  description: ReactNode;
  importantDescription?: boolean;
  initialFocus: RefObject<HTMLElement | null>;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  trigger: RefObject<HTMLElement | null>;
  confirmed: RefObject<boolean>;
  onClose(): void;
  children: ReactNode;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!inline) return;
    initialFocus.current?.focus();
    return () => {
      if (!confirmed.current && trigger.current?.isConnected) trigger.current.focus();
    };
  }, [inline, initialFocus, trigger, confirmed]);
  if (inline) return <section className="document-inline-creation" aria-labelledby={titleId} onKeyDown={event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation();
    if (!locked) onClose();
  }}>
    <h3 id={titleId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h3>
    <p className={importantDescription ? undefined : "sr-only"}>{description}</p>
    {children}
  </section>;
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent className="document-section-create-dialog document-option-dialog document-creation-dialog" initialFocus={initialFocus}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected ? trigger.current : null}
      showCloseButton={!locked}>
      <header className="document-option-header">
      <DialogTitle ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
      </header>
      {children}
    </DialogContent>
  </Dialog>;
}
