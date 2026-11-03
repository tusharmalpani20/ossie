import type { ComponentProps } from 'react';
import { DraftLabelFields } from './DraftLabelFields';

/** Inline labels keep one native input owner while selection changes the body. */
export function DocumentCanvasLabel({ onSelect, ...props }: ComponentProps<typeof DraftLabelFields> & { onSelect(): void }) {
  return <div className="document-editor-inline-fields" onFocusCapture={onSelect}>
    <DraftLabelFields {...props} />
  </div>;
}
