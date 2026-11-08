import type { ReactNode, Ref } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Plus, MousePointer2, Scan, Type, SquareMousePointer, Settings2 } from 'lucide-react';
import './demo-editor-tools.css';

export type DemoEditorToolsProps = {
  children: ReactNode;
  screenshot: boolean;
  insertionDisabled: boolean;
  placementSwitching?: boolean;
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
export function DemoEditorTools({ children, screenshot, insertionDisabled, placementSwitching, mediaReady,
  activePlacement, context, positionKind, onEditPosition, addGuideRef, addHighlightRef, addTextNoteRef, addCtaRef,
  onAddScreen, onAddGuide, onAddHighlight, onAddTextNote, onAddCta }: DemoEditorToolsProps) {
  const tools = [
    { key: 'guide', label: 'Guide', Icon: MousePointer2, ref: addGuideRef, onClick: onAddGuide },
    { key: 'highlight', label: 'Highlight', Icon: Scan, ref: addHighlightRef, onClick: onAddHighlight },
    { key: 'text', label: 'Text note', Icon: Type, ref: addTextNoteRef, onClick: onAddTextNote },
    { key: 'cta', label: 'CTA', Icon: SquareMousePointer, ref: addCtaRef, onClick: onAddCta },
  ] as const;
  return <div className="demo-tool-actions">
    <p className="sr-only">{context}</p>
    {screenshot && positionKind && <small className="sr-only">Drag to move and save. Double-click or press F2 for settings.</small>}
    <div className="demo-stage-actions">
      <IconButton variant="neutral" label="Add Screen" disabled={insertionDisabled} onClick={onAddScreen}><Plus aria-hidden="true" /></IconButton>
      {screenshot && tools.map(tool => <IconButton key={tool.key} ref={tool.ref}
        variant={activePlacement === tool.key ? 'default' : 'neutral'}
        label={`Add ${tool.label}`} aria-pressed={activePlacement === tool.key}
        disabled={(insertionDisabled && !placementSwitching) || !mediaReady} onClick={tool.onClick}><tool.Icon aria-hidden="true" /></IconButton>)}
      {screenshot && positionKind && onEditPosition && <IconButton variant="neutral"
        label={`${positionKind} settings`} disabled={insertionDisabled || !mediaReady}
        onClick={onEditPosition}><Settings2 aria-hidden="true" /></IconButton>}
      {children}
    </div>
  </div>;
}
