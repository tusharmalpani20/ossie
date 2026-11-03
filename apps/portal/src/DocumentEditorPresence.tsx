import { IconButton } from "@ossie/ui/components/icon-button";
import { UndoActionIcon, RedoActionIcon } from "@ossie/ui/components/ossie-action-icons";

/** Keep everyday authoring controls compact without hiding collaboration state. */
export function DocumentEditorPresence({ people, connected, undo, redo, blocked, onUndo, onRedo }: {
  people: { name: string; field?: string | null }[];
  connected: boolean;
  undo: number;
  redo: number;
  blocked: boolean;
  onUndo(): void;
  onRedo(): void;
}) {
  return <div className="draft-editor-presence">
    <span className={people.length ? undefined : "sr-only"}>
      {people.length ? people.map(person => `${person.name}${person.field
        ? person.field.startsWith("body:") ? " · editing a body" : " · editing a label"
        : " · here"}`).join("; ") : connected ? "No other editors connected" : "Presence unavailable until connected"}
    </span>
    <div>
      <IconButton label="Undo" variant="neutral" disabled={blocked || !undo} onClick={onUndo} data-history-direction="undo"><UndoActionIcon /></IconButton>
      <IconButton label="Redo" variant="neutral" disabled={blocked || !redo} onClick={onRedo} data-history-direction="redo"><RedoActionIcon /></IconButton>
    </div>
    <small className="sr-only">Your Undo: {undo}/100 grouped actions. Only your edits; held in this browser's memory.</small>
  </div>;
}
