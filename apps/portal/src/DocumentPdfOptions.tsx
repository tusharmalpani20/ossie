import type { DocumentExportPdfOptions } from '@ossie/shared';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Field } from '@ossie/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';

export const defaultDocumentPdfOptions: DocumentExportPdfOptions = {
  pageSize: 'a4', orientation: 'portrait', includeCover: false, printBackground: true, imageQuality: 'original',
};

export function DocumentPdfOptions({ id, value, disabled, onChange }: {
  id: string; value: DocumentExportPdfOptions; disabled: boolean; onChange(value: DocumentExportPdfOptions): void;
}) {
  return <fieldset className="document-export-pdf-options" disabled={disabled}>
    <legend>PDF options</legend>
    <div className="document-export-print-fields">
      <Field id={`${id}-page-size`} label="Page size">
        <Select value={value.pageSize} disabled={disabled} onValueChange={pageSize => {
          if (pageSize === 'a4' || pageSize === 'letter') onChange({ ...value, pageSize });
        }}>
          <SelectTrigger id={`${id}-page-size`}><SelectValue>{value.pageSize === 'a4' ? 'A4' : 'Letter'}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="a4">A4</SelectItem><SelectItem value="letter">Letter</SelectItem></SelectContent>
        </Select>
      </Field>
      <Field id={`${id}-orientation`} label="Orientation">
        <Select value={value.orientation} disabled={disabled} onValueChange={orientation => {
          if (orientation === 'portrait' || orientation === 'landscape') onChange({ ...value, orientation });
        }}>
          <SelectTrigger id={`${id}-orientation`}><SelectValue>{value.orientation === 'portrait' ? 'Portrait' : 'Landscape'}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="portrait">Portrait</SelectItem><SelectItem value="landscape">Landscape</SelectItem></SelectContent>
        </Select>
      </Field>
      <Field id={`${id}-image-quality`} label="Image quality" help="Compact optimizes images for this PDF. Original media stay unchanged.">
        <Select value={value.imageQuality} disabled={disabled} onValueChange={imageQuality => {
          if (imageQuality === 'original' || imageQuality === 'compact') onChange({ ...value, imageQuality });
        }}>
          <SelectTrigger id={`${id}-image-quality`} aria-describedby={`${id}-image-quality-help`}><SelectValue>{value.imageQuality === 'original' ? 'Original resolution' : 'Compact'}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="original">Original resolution</SelectItem><SelectItem value="compact">Compact</SelectItem></SelectContent>
        </Select>
      </Field>
    </div>
    <div className="document-export-options">
      <label><Checkbox disabled={disabled} checked={value.includeCover} onCheckedChange={includeCover => onChange({ ...value, includeCover })} />Include cover page</label>
      <label><Checkbox disabled={disabled} checked={value.printBackground} onCheckedChange={printBackground => onChange({ ...value, printBackground })} />Print backgrounds</label>
    </div>
  </fieldset>;
}
