import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, Check as CaptureCheckIcon, Plus as CapturePlusIcon, Trash2 as CaptureTrash2Icon, Undo2 as CaptureUndo2Icon, Redo2 as CaptureRedo2Icon } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import { createId, validateDocumentAnnotations, type DocumentAnnotation } from '@ossie/shared';
import { AnnotationStage } from '@ossie/ui/components/annotation-stage';
import { annotationKind } from '@ossie/ui/components/annotation-overlay';
import { AnnotationHistory } from '@ossie/ui/lib/annotation-history';
import { Button } from '@ossie/ui/components/button';
import { Input } from '@ossie/ui/components/input';
import { Field, fieldDescription } from '@ossie/ui/components/field';

/** Private staged edits enter capture review only through explicit Apply. */
export function CaptureAnnotations({ src, source, previewDimensions, altText, annotations, disabled, onApply, onCancel }: {
  src: string; source: { width: number; height: number }; previewDimensions: { width: number; height: number };
  altText: string; annotations: readonly DocumentAnnotation[]; disabled: boolean;
  onApply: (marks: DocumentAnnotation[]) => void; onCancel: () => void;
}) {
  const [history] = useState(() => new AnnotationHistory<DocumentAnnotation[]>([...annotations]));
  const [marks, setMarks] = useState(history.value), [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<DocumentAnnotation['type']>('highlight');
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false), [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null), labelInput = useRef<HTMLInputElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (error) labelInput.current?.focus(); }, [error, selected]);
  const locked = disabled || !loaded || failed;
  const mark = marks.find(value => value.id === selected);
  function repaint() { setMarks([...history.value]); setError(''); }
  function change(next: DocumentAnnotation[]) { if (locked) return; history.change(next); repaint(); }
  function add() {
    if (locked || marks.length >= 200) return;
    const id = createId();
    const next: DocumentAnnotation = tool === 'arrow'
      ? { id, type: tool, x: .2, y: .2, endX: .6, endY: .6, label: '' }
      : { id, type: tool, x: .2, y: .2, width: .3, height: .2, label: '' };
    history.begin(); history.change([...marks, next]); history.commit(); repaint(); setSelected(id);
  }
  function apply() {
    if (locked) return;
    history.commit();
    try { onApply(validateDocumentAnnotations(history.value)); }
    catch {
      const invalid = history.value.find(value => {
        try { validateDocumentAnnotations([value]); return false; } catch { return true; }
      });
      if (invalid) setSelected(invalid.id);
      setError('Add an accessible label from 1 to 1,000 characters to every mark before applying.');
    }
  }
  return <section className="capture-annotations" aria-label="Annotate captured screenshot">
    <h3 ref={heading} tabIndex={-1}>Annotate screenshot</h3>
    <p>Marks apply when you Finish. Reloading review discards these edits.</p>
    {!loaded && !failed && <p role="status">Loading screenshot for annotation…</p>}
    {failed && <p role="alert">This screenshot geometry could not be confirmed. Cancel and retry the preview.</p>}
    <AnnotationStage compactControls src={src} altText={altText} source={source} previewDimensions={previewDimensions}
      tool={tool} onTool={setTool} annotations={marks} selected={selected} onSelect={setSelected}
      disabled={locked} onLoaded={() => setLoaded(true)} onFailed={() => { setFailed(true); setLoaded(false); }}
      onBegin={() => history.begin()} onChange={change}
      onCommit={() => { history.commit(); repaint(); }} onCancel={() => { history.cancel(); repaint(); }} />
    <div className="capture-reorder">
      <IconButton variant="neutral" disabled={locked || marks.length >= 200} onClick={add} label={`Add ${annotationKind(tool)}`}><CapturePlusIcon aria-hidden="true" /></IconButton>
      <IconButton variant="neutral" disabled={locked || !history.undoCount} onClick={() => { history.undo(); repaint(); }} label="Undo mark"><CaptureUndo2Icon aria-hidden="true" /></IconButton>
      <IconButton variant="neutral" disabled={locked || !history.redoCount} onClick={() => { history.redo(); repaint(); }} label="Redo mark"><CaptureRedo2Icon aria-hidden="true" /></IconButton>
    </div>
    {mark ? <Field id="capture-annotation-label" label={`${annotationKind(mark.type)} accessible label`} error={error}>
      <Input ref={labelInput} id="capture-annotation-label" value={mark.label} maxLength={1000} disabled={locked}
        aria-invalid={!!error} aria-describedby={fieldDescription('capture-annotation-label', undefined, error)}
        onChange={event => change(marks.map(value => value.id === mark.id ? { ...value, label: event.target.value } : value))}
        onBlur={() => { history.commit(); repaint(); }} />
    </Field> : <p>Select a mark to edit its label, or add your first mark.</p>}
    <ol className="capture-annotation-list">{marks.map((value, position) => <li key={value.id}>
      <Button variant={selected === value.id ? 'default' : 'neutral'} disabled={locked} onClick={() => setSelected(value.id)}>
        {annotationKind(value.type)} {position + 1}: {value.label || 'Add a label'}
      </Button>
    </li>)}</ol>
    {mark && <IconButton variant="neutral" disabled={locked} onClick={() => { history.begin(); history.change(marks.filter(value => value.id !== mark.id)); history.commit(); repaint(); setSelected(null); }} label="Remove selected mark"><CaptureTrash2Icon aria-hidden="true" /></IconButton>}
    {error && !mark && <p role="alert">{error}</p>}
    <p>Blur is visual only; original pixels remain stored.</p>
    <div className="capture-reorder">
      <IconButton variant="neutral" disabled={disabled} onClick={onCancel} label="Cancel marks"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
      <IconButton disabled={locked} onClick={apply} label="Apply marks to review"><CaptureCheckIcon aria-hidden="true" /></IconButton>
    </div>
  </section>;
}
