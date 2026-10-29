import type { ReactNode, Ref } from "react";
import { Info, TriangleAlert } from "lucide-react";
import "./document-callout.css";

/** Authored cautions are content, not assertive application error announcements. */
export function DocumentCallout({ type, children, labelHeadingRef }: {
  type?: "tip" | "alert";
  children: ReactNode;
  /** Readers use the visible label as the block's navigable heading. */
  labelHeadingRef?: Ref<HTMLHeadingElement>;
}) {
  if (!type) return <>{children}</>;
  const Icon = type === "tip" ? Info : TriangleAlert;
  const label = <><Icon aria-hidden="true" />{type === "tip" ? "Tip" : "Alert"}</>;
  return <div className={`document-callout document-callout-${type}`}>
    {labelHeadingRef
      ? <h3 ref={labelHeadingRef} tabIndex={-1} className="document-callout-label">{label}</h3>
      : <p className="document-callout-label">{label}</p>}
    {children}
  </div>;
}
