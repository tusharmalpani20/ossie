import { IconButton } from "@ossie/ui/components/icon-button";
import { UndoActionIcon, RedoActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ossie/ui/components/tooltip";

/** Keep session-level awareness intact, but show each account only once. */
export function DocumentEditorPeople({ people, connected }: {
  people: { id: string; name: string; field?: string | null }[]; connected: boolean;
}) {
  const accounts = new Map<string, (typeof people)[number]>();
  for (const person of people) {
    const existing = accounts.get(person.id);
    // Any tab editing makes the account active, regardless of session order.
    if (!existing || (!existing.field && person.field)) accounts.set(person.id, person);
  }
  return <div className="draft-editor-people" role="group" aria-label="Connected editors">
    {connected && [...accounts.values()].map((person) => {
      const name = person.name.trim() || 'Unnamed editor';
      const initials = name.split(/\s+/).map(part => [...part][0]).slice(0, 2).join('').toUpperCase();
      const label = `${name}${person.field ? ' · editing' : ' · connected'}`;
      return <Tooltip key={person.id}><TooltipTrigger delay={250}
        render={<span className="draft-editor-person" tabIndex={0} role="img" aria-label={label} />}>
        <span aria-hidden="true">{initials}</span>
      </TooltipTrigger><TooltipContent side="bottom">{label}</TooltipContent></Tooltip>;
    })}
    {!connected && <span className="sr-only">Presence unavailable until connected</span>}
    {connected && !people.length && <span className="sr-only">No other editors connected</span>}
  </div>;
}

/** Keep everyday authoring controls compact without hiding collaboration state. */
export function DocumentEditorPresence({ undo, redo, blocked, onUndo, onRedo }: {
  undo: number;
  redo: number;
  blocked: boolean;
  onUndo(): void;
  onRedo(): void;
}) {
  return <div className="draft-editor-presence">
    <div>
      <IconButton label="Undo" variant="neutral" disabled={blocked || !undo} onClick={onUndo} data-history-direction="undo"><UndoActionIcon /></IconButton>
      <IconButton label="Redo" variant="neutral" disabled={blocked || !redo} onClick={onRedo} data-history-direction="redo"><RedoActionIcon /></IconButton>
    </div>
    <small className="sr-only">Your Undo: {undo}/100 grouped actions. Only your edits; held in this browser's memory.</small>
  </div>;
}
