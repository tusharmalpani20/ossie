import { useEffect, useState } from 'react';
import type { DocumentBlock } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { DocumentAnnotatedImage } from './DocumentAnnotatedImage';
import { DocumentAnnotationLabels } from './DocumentAnnotationLabels';
import { DocumentHeader } from './DocumentHeader';
import { DocumentDivider } from './DocumentDivider';

/** Literal read-only content for copying; GIF review uses its protected still thumbnail. */
export function DocumentBlockDuplicationSnapshot({ block, projectId, onReady, onMediaFailure, disabled = false }: {
  block: DocumentBlock; projectId: string; onReady?: (ready: boolean) => void; onMediaFailure: () => void; disabled?: boolean;
}) {
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const assetId = block.type === 'step' || block.type === 'gif' ? block.assetId : null;
  useEffect(() => { if (assetId === null) onReady?.(true); }, []);
  const src = assetId ? `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}/${block.type === 'gif' ? 'thumbnail' : 'original'}?v=${retry}` : '';
  function imageFailed() { setFailed(true); onReady?.(false); onMediaFailure(); }
  const body = 'body' in block ? block.body : null;
  return <div className="document-block-duplicate-snapshot">
    {'title' in block && (block.type === 'header' ? <DocumentHeader title={block.title} /> : <h3>{block.title}</h3>)}
    {block.type === 'divider' && <><p>Divider</p><DocumentDivider /></>}
    {block.type === 'tip' && <h3>Tip</h3>}{block.type === 'alert' && <h3>Alert</h3>}
    {body && (body.content.every(node => node.type === 'paragraph' && node.content.length === 0) ? <p>Empty body</p> : <DocumentBodyRenderer body={body} />)}
    {assetId && <>
      {failed ? <div className="content-image-error" role="status"><strong>Image preview unavailable</strong><p>The reviewed description and content are retained. Retry the image before duplicating.</p>
        <Button variant="neutral" disabled={disabled} onClick={() => { if (disabled) return; setFailed(false); setRetry(value => value + 1); onReady?.(false); }}>Retry image</Button></div>
        : block.type === 'step' ? <DocumentAnnotatedImage key={src} src={src} altText={block.altText} decorative={block.decorative} annotations={block.annotations} crop={block.crop}
          onLoad={() => onReady?.(true)} onError={imageFailed} />
          : block.type === 'gif' ? <img className="content-image" src={src} alt={block.decorative ? '' : block.altText} onLoad={() => onReady?.(true)} onError={imageFailed} /> : null}
      {failed && block.type === 'step' && !!block.annotations.length && <div className="document-highlight-labels"><DocumentAnnotationLabels annotations={block.annotations} /></div>}
      {(block.type === 'step' || block.type === 'gif') && <p className="content-meta"><strong>{block.decorative ? 'Decorative image' : 'Informative image'}</strong>{!block.decorative && <>: <span className="document-block-duplicate-literal">{block.altText}</span></>}</p>}
    </>}
    {block.type === 'step' && <>
      {block.assetId === null && <p>No screenshot</p>}
      {block.crop && <p className="content-meta">Crop: x {block.crop.x}, y {block.crop.y}, width {block.crop.width}, height {block.crop.height}</p>}
      {block.sourceUrl && <p className="content-meta">Source: <a href={block.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{block.sourceUrl}</a></p>}
    </>}
  </div>;
}
