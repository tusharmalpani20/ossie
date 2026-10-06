import { validateDemoHighlightSave, type DemoHighlightSave } from '@ossie/shared';
import { parseCtaRectPercentages, type CtaRectInput, type CtaRectField } from './demo-cta-save-input';
export type HighlightFieldErrors = Partial<Record<CtaRectField | 'title' | 'tooltip', string>>;
const malformed = (value: string) => value.includes('\0') || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
export const highlightCharacterCount = (value: string) => [...value].length;
/** Save keeps literal labels; initial creation alone applies the model's title trimming. */
export function parseHighlightFields(value: DemoHighlightSave, numbers: CtaRectInput) {
  const parsed = parseCtaRectPercentages(numbers, value.rect);
  const errors: HighlightFieldErrors = { ...parsed.errors };
  if (!value.title.trim() || highlightCharacterCount(value.title) > 1000 || malformed(value.title))
    errors.title = 'Enter a name using 1–1,000 characters without unsupported characters.';
  if (highlightCharacterCount(value.tooltip) > 4000 || malformed(value.tooltip))
    errors.tooltip = 'Use at most 4,000 characters without unsupported characters.';
  if (Object.keys(errors).length || !parsed.rect) return { value: null, errors };
  return { value: validateDemoHighlightSave({ ...value, rect: parsed.rect }), errors };
}
