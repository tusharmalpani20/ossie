import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/** Keep an open operation alive if a collaborator removes its Step. */
export function DocumentInlineScreenshotDock({ target, children }: {
  target: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [orphaned, setOrphaned] = useState(false);
  const fallback = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!host) {
      setHost(document.createElement("div"));
      return;
    }
    const destination = target.current ?? fallback.current;
    if (destination && host.parentElement !== destination) destination.append(host);
    setOrphaned(!target.current);
  });
  useLayoutEffect(() => () => host?.remove(), [host]);
  return <>
    <section className={orphaned ? "document-editor-screenshot" : undefined}
      ref={fallback} hidden={!orphaned} aria-label="Screenshot edit recovery" />
    {host && createPortal(children, host)}
  </>;
}
