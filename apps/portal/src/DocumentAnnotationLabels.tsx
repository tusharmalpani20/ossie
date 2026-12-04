import type { DocumentAnnotation } from '@ossie/shared';
import { annotationKind } from './AnnotationOverlay';

/** Text remains available even when its screenshot preview cannot load. */
export function DocumentAnnotationLabels({ annotations, contentLanguage, inlineLabels = [] }: {
  annotations: readonly DocumentAnnotation[];
  contentLanguage?: string;
  inlineLabels?: readonly string[];
}) {
  return <>
    <strong>Annotations:</strong>
    {annotations.some(mark => mark.type === 'blur') && <p>
      Blur changes appearance only. The original screenshot still contains these pixels.
    </p>}
    <ol>{annotations.map((mark, index) => <li key={mark.id} className={inlineLabels.includes(mark.id) ? "sr-only" : undefined} value={index + 1}>
      {annotationKind(mark.type)} {index + 1}: <span lang={contentLanguage}>{mark.label}</span>
    </li>)}</ol>
  </>;
}
