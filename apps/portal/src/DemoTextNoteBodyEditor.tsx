import type { ComponentProps } from "react";
import { DraftSelectedBodyEditor } from "./DraftSelectedBodyEditor";

type SelectedBodyProps = ComponentProps<typeof DraftSelectedBodyEditor>;
export type DemoTextNoteBodyEditorProps = Pick<
  SelectedBodyProps,
  "body" | "onBoundary" | "onFocus" | "onUndo" | "onRedo" | "onViewInteractionChange"
> & {
  noteId: string;
  connected: boolean;
  stale: boolean;
  disabled?: boolean;
  selected?: boolean;
  focusInitially?: boolean;
};

/** Borrow the original Note XML and room manager; reconnect never rebuilds prose. */
export function DemoTextNoteBodyEditor({
  body,
  noteId,
  connected,
  stale,
  disabled = false,
  selected = true,
  focusInitially = false,
  onBoundary,
  onFocus,
  onUndo,
  onRedo,
  onViewInteractionChange,
}: DemoTextNoteBodyEditorProps) {
  const blocked = stale || disabled || !selected;
  return <>
    <DraftSelectedBodyEditor
      body={body}
      blockId={noteId}
      accessibleLabel="Text note body"
      disabled={blocked}
      caretsEnabled={connected && !blocked}
      focusInitially={focusInitially && !blocked}
      onBoundary={onBoundary}
      onViewInteractionChange={onViewInteractionChange}
      onFocus={focused => onFocus(focused && !blocked)}
      onUndo={() => { if (!blocked) onUndo(); }}
      onRedo={() => { if (!blocked) onRedo(); }}
    />
    {!connected && !blocked && <small role="status">
      Body changes stay local until reconnection.
    </small>}
  </>;
}
