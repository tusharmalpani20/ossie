import type { ReactNode } from "react";
import { Info, TriangleAlert } from "lucide-react";
import "./document-callout.css";

/** Authored cautions are content, not assertive application error announcements. */
export function DocumentCallout({ type, children }: {
  type?: "tip" | "alert";
  children: ReactNode;
}) {
  if (!type) return <>{children}</>;
  const Icon = type === "tip" ? Info : TriangleAlert;
  return <div className={`document-callout document-callout-${type}`}>
    <p className="document-callout-label"><Icon aria-hidden="true" />{type === "tip" ? "Tip" : "Alert"}</p>
    {children}
  </div>;
}
