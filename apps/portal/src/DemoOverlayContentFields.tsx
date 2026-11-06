import type { Field } from './draft-editor-fields';
import type { useDraftCollaboration } from './useDraftCollaboration';
import { DemoDraftLabelFields } from './DemoDraftLabelFields';
import { DemoTextNoteBodyEditor } from './DemoTextNoteBodyEditor';

/** Native names and Markdown keep one mounted owner inside overlay settings. */
export function DemoOverlayContentFields({ fields, noteId, collaboration, proposals, errors, disabled, onEdit, onHistory, onInteraction }: {
  fields: Field[]; noteId?: string; collaboration: ReturnType<typeof useDraftCollaboration>;
  proposals: Record<string, string>; errors: Record<string, string>; disabled: boolean;
  onEdit: (field: Field, value: string) => void;
  onHistory: (direction: 'undo' | 'redo') => void;
  onInteraction: (busy: boolean) => void;
}) {
  const body = noteId ? collaboration.bodyBinding(noteId) : null;
  return <>
    <DemoDraftLabelFields fields={fields} proposals={proposals} errors={errors} collaboration={collaboration} disabled={disabled} onEdit={onEdit} />
    {noteId && (body ? <DemoTextNoteBodyEditor body={body} noteId={noteId}
      connected={collaboration.connected && collaboration.synced} stale={collaboration.stale} disabled={disabled}
      onViewInteractionChange={onInteraction} onBoundary={collaboration.boundary}
      onFocus={focused => collaboration.focusBody(focused ? noteId : null)}
      onUndo={() => onHistory('undo')} onRedo={() => onHistory('redo')} />
      : <p role="status">Connecting the text editor…</p>)}
  </>;
}
