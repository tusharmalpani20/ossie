import type { ReactNode, RefObject } from "react";
import "./document-editor-header.css";

/** One Document identity/status owner; action guards remain in the coordinator. */
export function DocumentEditorHeader({ title, heading, children, status, presence }: {
  title: string;
  heading: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
  status: ReactNode;
  presence: ReactNode;
}) {
  const displayTitle = title.trim() ? title : "Untitled Document";
  return <header className="document-editor-header" aria-label="Document editor header">
    <div className="document-editor-header-main">
      <div className="document-editor-header-identity">
        <h1 ref={heading} tabIndex={-1} title={displayTitle}>{displayTitle}</h1>
        <p>Private Working Draft</p>
      </div>
      <div className="document-editor-header-actions">{children}</div>
    </div>
    <div className="document-editor-header-context">{status}{presence}</div>
  </header>;
}
