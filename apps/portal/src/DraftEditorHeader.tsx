import type { ReactNode, RefObject } from "react";
import "./draft-editor-header.css";

/** One Draft identity/status owner; action guards remain in the coordinator. */
export function DraftEditorHeader({ kind, title, heading, children, status, presence, help }: {
  kind: "document" | "demo";
  title: string;
  heading: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
  status: ReactNode;
  presence: ReactNode;
  help?: ReactNode;
}) {
  const noun = kind === "document" ? "Document" : "Demo";
  const displayTitle = title.trim() ? title : `Untitled ${noun}`;
  return <header className="draft-editor-header" aria-label={`${noun} editor header`}>
    <div className="draft-editor-header-main">
      <div className="draft-editor-header-identity">
        <h1 ref={heading} tabIndex={-1} title={displayTitle}>{displayTitle}</h1>
        <p>Private Working Draft</p>
      </div>
      <div className="draft-editor-header-actions">{children}</div>
    </div>
    <div className="draft-editor-header-context">{status}{presence}</div>
    {help}
  </header>;
}
