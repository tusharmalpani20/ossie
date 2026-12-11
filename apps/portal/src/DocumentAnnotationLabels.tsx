import type { DocumentAnnotation } from '@ossie/shared';
import { annotationKind } from './AnnotationOverlay';

/** Text remains available even when its screenshot preview cannot load. */
export function DocumentAnnotationLabels({ annotations, contentLanguage, showBlurWarning = true }: {
  annotations: readonly DocumentAnnotation[];
  contentLanguage?: string;
  showBlurWarning?: boolean;
}) {
  return <>
    <strong>Annotations:</strong>
    {showBlurWarning && annotations.some(mark => mark.type === 'blur') && <DocumentBlurWarning />}
    <ol>{annotations.map((mark, index) => <li key={mark.id}>
      {annotationKind(mark.type)} {index + 1}: <span lang={contentLanguage}>{mark.label}</span>
    </li>)}</ol>
  </>;
}

export function DocumentBlurWarning() {
  return <p>Blur changes appearance only. The original screenshot still contains these pixels.</p>;
}
