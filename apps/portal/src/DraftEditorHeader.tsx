import { useRef, type ReactNode, type RefObject } from "react";
import { useDraftHeaderClearance } from "./useDraftHeaderClearance";
import "./draft-editor-header.css";

/** One Draft identity/status owner; action guards remain in the coordinator. */
export function DraftEditorHeader({ kind, title, heading, children, summary, status, presence, collaborators, help }: {
  kind: "document" | "demo";
  title: string;
  heading: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
  summary?: string;
  status: ReactNode;
  presence: ReactNode;
  collaborators?: ReactNode;
  help?: ReactNode;
}) {
  const bar = useRef<HTMLElement>(null);
  useDraftHeaderClearance(bar);
  const noun = kind === "document" ? "Document" : "Demo";
  const displayTitle = title.trim() ? title : `Untitled ${noun}`;
  const details = <div className="draft-editor-header-details">
    <div className="draft-editor-header-context">{status}{presence}</div>
    {help}
  </div>;
  return <>
    <header ref={bar} className="draft-editor-header" aria-label={`${noun} editor header`}>
    <div className="draft-editor-header-main">
      <div className={kind === "document" ? "draft-editor-header-identity sr-only" : "draft-editor-header-identity"}>
        <h1 ref={heading} tabIndex={-1} title={displayTitle}>{displayTitle}</h1>
        <p className="draft-editor-header-tagline"><span>Private Working Draft</span>{summary && <span className="draft-editor-header-summary">{summary}</span>}</p>
      </div>
      {kind === "document" && details}
      <div className="draft-editor-header-actions">{collaborators}{children}</div>
    </div>
    </header>
    {kind === "demo" && details}
  </>;
}
