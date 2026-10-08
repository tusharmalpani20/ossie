import type { ReactNode, Ref } from 'react';
import { Button } from '@ossie/ui/components/button';
import './demo-editor-tools.css';

export type DemoEditorToolsProps = {
  children: ReactNode;
  screenshot: boolean;
  insertionDisabled: boolean;
  mediaReady: boolean;
  activePlacement: 'guide' | 'highlight' | 'text' | 'cta' | null;
  context: string;
  positionKind?: 'CTA' | 'Highlight' | 'Text note' | null;
  onEditPosition?: () => void;
  addGuideRef: Ref<HTMLButtonElement>;
  addHighlightRef: Ref<HTMLButtonElement>;
  addTextNoteRef: Ref<HTMLButtonElement>;
  addCtaRef: Ref<HTMLButtonElement>;
  onAddScreen: () => void;
  onAddGuide: () => void;
  onAddHighlight: () => void;
  onAddTextNote: () => void;
  onAddCta: () => void;
};

/** Presentation only: the coordinator owns mode, placement and admission. */
export function DemoEditorTools({ children, screenshot, insertionDisabled, mediaReady,
  activePlacement, context, positionKind, onEditPosition, addGuideRef, addHighlightRef, addTextNoteRef, addCtaRef,
  onAddScreen, onAddGuide, onAddHighlight, onAddTextNote, onAddCta }: DemoEditorToolsProps) {
  const tools = [
    { key: 'guide', label: 'Guide', ref: addGuideRef, onClick: onAddGuide },
    { key: 'highlight', label: 'Highlight', ref: addHighlightRef, onClick: onAddHighlight },
    { key: 'text', label: 'Text note', ref: addTextNoteRef, onClick: onAddTextNote },
    { key: 'cta', label: 'CTA', ref: addCtaRef, onClick: onAddCta },
  ] as const;
  return <div className="demo-tool-actions">
    <p className="demo-tool-context">{context}</p>
    {screenshot && positionKind && <small>Click to select. Double-click or press F2 to edit position.</small>}
    <div className="demo-stage-actions">
      <Button disabled={insertionDisabled} onClick={onAddScreen}>Add Screen</Button>
      {screenshot && tools.map(tool => <Button key={tool.key} ref={tool.ref}
        variant={activePlacement === tool.key ? 'default' : 'outline'}
        aria-label={`Add ${tool.label}`} aria-pressed={activePlacement === tool.key}
        disabled={insertionDisabled || !mediaReady} onClick={tool.onClick}>{tool.label}</Button>)}
      {screenshot && positionKind && onEditPosition && <Button variant="outline"
        aria-label={`Edit ${positionKind} position`} disabled={insertionDisabled || !mediaReady}
        onClick={onEditPosition}>Edit position</Button>}
      {children}
    </div>
  </div>;
}
