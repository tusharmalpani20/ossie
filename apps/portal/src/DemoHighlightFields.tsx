import type { DemoHighlightSave } from '@ossie/shared';
import { Field } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Textarea } from '@ossie/ui/components/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { ctaRectFields, type CtaRectInput, type CtaRectField } from './demo-cta-save-input';
import { highlightCharacterCount, type HighlightFieldErrors } from './demo-highlight-input';

/** Create and Save share the same effective visual fields and semantic options. */
export function DemoHighlightFields({ value, numbers, errors, disabled, onChange, onNumber, compact = false }: {
  compact?: boolean; value: DemoHighlightSave; numbers: CtaRectInput; errors: HighlightFieldErrors; disabled: boolean;
  onChange: (value: DemoHighlightSave) => void; onNumber: (key: CtaRectField, value: string) => void;
}) {
  return <div className="demo-guide-insert-fields demo-highlight-fields">
    <Field id="demo-highlight-name" label="Name" help={compact ? undefined : `${highlightCharacterCount(value.title)}/1,000 characters. Names identify this visual target.`} error={errors.title}>
      <Input id="demo-highlight-name" required value={value.title} disabled={disabled} aria-invalid={!!errors.title}
        aria-describedby={[!compact && "demo-highlight-name-help", errors.title && "demo-highlight-name-error"].filter(Boolean).join(" ") || undefined}
        onChange={event => onChange({...value, title: event.target.value})} />
    </Field>
    <Field id="demo-highlight-tooltip" label="Screen-reader description (optional)" help={compact ? "Read by screen readers; hidden visually." : `${highlightCharacterCount(value.tooltip)}/4,000 characters. Read by screen readers; hidden visually.`} error={errors.tooltip}>
      <Textarea id="demo-highlight-tooltip" value={value.tooltip} disabled={disabled} aria-invalid={!!errors.tooltip}
        aria-describedby={`demo-highlight-tooltip-help${errors.tooltip ? ' demo-highlight-tooltip-error' : ''}`}
        onChange={event => onChange({...value, tooltip: event.target.value})} />
    </Field>
    <div className="demo-highlight-options">
    <label>Appearance<Select items={[{value:'outline',label:'Outline'},{value:'scrim',label:'Scrim'}]} value={value.style} disabled={disabled}
      onValueChange={style => {if(style==='outline'||style==='scrim')onChange({...value,style});}}>
      <SelectTrigger aria-label="Highlight appearance"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="outline">Outline</SelectItem><SelectItem value="scrim">Scrim</SelectItem></SelectContent>
    </Select></label>
    <label>Emphasis<Select items={[{value:'low',label:'Low'},{value:'medium',label:'Medium'},{value:'high',label:'High'}]} value={value.intensity} disabled={disabled}
      onValueChange={intensity => {if(intensity==='low'||intensity==='medium'||intensity==='high')onChange({...value,intensity});}}>
      <SelectTrigger aria-label="Highlight emphasis"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem></SelectContent>
    </Select></label>
    <label>Color<Select items={[{value:'primary',label:'Primary'},{value:'highlight',label:'Highlight'}]} value={value.color} disabled={disabled}
      onValueChange={color => {if(color==='primary'||color==='highlight')onChange({...value,color});}}>
      <SelectTrigger aria-label="Highlight color"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="highlight">Highlight</SelectItem></SelectContent>
    </Select></label>
    </div>
    {!compact && <details className="demo-highlight-precision" open={ctaRectFields.some(key => !!errors[key]) || undefined}>
      <summary>Precise position in source image</summary>
      <div className="demo-cta-coordinate-fields">{ctaRectFields.map(key => <Field key={key} id={`demo-highlight-${key}`}
        label={`${key==='x'?'X':key==='y'?'Y':key==='width'?'Width':'Height'} (%)`} error={errors[key]}
        help={key==='width'||key==='height'?'Greater than 0; keep the rectangle within the image.':'From 0 to 100.'}>
        <Input id={`demo-highlight-${key}`} inputMode="decimal" value={numbers[key]} disabled={disabled} aria-invalid={!!errors[key]}
          aria-describedby={`demo-highlight-${key}-help${errors[key]?` demo-highlight-${key}-error`:''}`} onChange={event=>onNumber(key,event.target.value)} />
      </Field>)}</div>
    </details>}
    {!compact && <p className="field-help">Move or resize on the screenshot before opening this review. Highlights explain this Screen; they keep its navigation unchanged.</p>}
  </div>;
}
