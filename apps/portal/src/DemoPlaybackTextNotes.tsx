import { useId } from "react";
import type { DemoTextNote } from "@ossie/shared";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import "./demo-playback-text-notes.css";

/** Complete passive prose stays readable when authored stage captions overlap.
 * This surface owns no selection, navigation, draft state or analytics action. */
export function DemoPlaybackTextNotes({ notes }: { notes: readonly DemoTextNote[] }) {
  const headingId = useId();
  if (!notes.length) return null;
  return <section className="demo-preview-text-notes" aria-labelledby={headingId}>
    <h3 id={headingId}>Text notes</h3>
    {notes.map(note => {
      const nameId = `${headingId}-${note.id}`;
      return <article key={note.id} className="workspace-card" aria-labelledby={nameId}>
        <h4 id={nameId}>{note.title}</h4>
        <DocumentBodyRenderer body={note.body} />
      </article>;
    })}
  </section>;
}
