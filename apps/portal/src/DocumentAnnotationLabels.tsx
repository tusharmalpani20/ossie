import type { DocumentAnnotation } from '@ossie/shared';
import { annotationKind } from './AnnotationOverlay';

/** Text remains available even when its screenshot preview cannot load. */
export function DocumentAnnotationLabels({ annotations }: { annotations: readonly DocumentAnnotation[] }) {
  return <>
    <strong>Annotations:</strong>
    {annotations.some(mark => mark.type === 'blur') && <p>
      Blur changes appearance only. The original screenshot still contains these pixels.
    </p>}
    <ol>{annotations.map((mark, index) => <li key={mark.id}>
      {annotationKind(mark.type)} {index + 1}: {mark.label}
    </li>)}</ol>
  </>;
}
