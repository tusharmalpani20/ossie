import { useState } from 'react';
import type { DraftCover } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import './draft-cover-image.css';

type Props = {
  cover: DraftCover | null;
  contentLanguage?: string;
  mediaUrl: (assetId: string, variant: 'original' | 'thumbnail') => string;
  onMediaFailure: (reason: unknown) => Promise<boolean>;
};
/** A saved cover uses the caller's protected route, without becoming reading progress. */
export function DraftCoverImage(props: Props) {
  if (!props.cover) return null;
  const src = props.mediaUrl(props.cover.assetId, 'original');
  // A source/scope change removes the previous image and its local failure state.
  return <CoverImage key={src} {...props} cover={props.cover} src={src} />;
}
function CoverImage({ cover, contentLanguage, onMediaFailure, src }: Props & {cover:DraftCover; src:string}) {
  const [failed, setFailed] = useState(false), [ready, setReady] = useState(false), [retry, setRetry] = useState(0);
  const url = `${src}${src.includes('?') ? '&' : '?'}coverRetry=${retry}`;
  return <div className="draft-cover-image" lang="en">
    {failed ? <div className="draft-cover-image-error" role="status">
      <strong>Cover image unavailable</strong>
      <p lang={cover.decorative ? undefined : contentLanguage}>{cover.decorative ? 'Decorative cover image.' : cover.altText}</p>
      <p>The saved cover reference is retained. You can continue through the content.</p>
      <Button variant="neutral" onClick={() => { setFailed(false); setReady(false); setRetry(value => value + 1); }}>Retry cover image</Button>
    </div> : <>
      <img src={url} alt={cover.decorative ? '' : cover.altText} lang={cover.decorative ? undefined : contentLanguage}
        referrerPolicy="no-referrer" onLoad={() => setReady(true)} onError={() => {
          setFailed(true); setReady(false);
          void onMediaFailure(new Error('The protected cover image could not be loaded.')).catch(() => {});
        }} />
      {!ready && <p role="status">Loading cover image…</p>}
    </>}
  </div>;
}
