import { useState } from 'react';
import { CirclePlay } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@ossie/ui/components/dialog';
import launchFilm from '../../../video/extension/product-launch-audio.mp4';
import launchPoster from '../../../video/extension/product-launch.png';
import walkthroughFilm from '../../../video/extension/feature-walkthrough-audio.mp4';
import walkthroughPoster from '../../../video/extension/feature-walkthrough.png';

export function Film({ walkthrough = false }: { walkthrough?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = walkthrough ? walkthroughFilm : launchFilm;
  return (
    <Dialog onOpenChange={() => setFailed(false)}>
      <DialogTrigger render={<Button variant="outline" className="action" />}>
        <CirclePlay />
        {walkthrough ? 'Watch the walkthrough · 0:55' : 'Watch film · 0:36'}
      </DialogTrigger>
      <DialogContent className="film-panel">
        <DialogTitle>{walkthrough ? 'Make a clickable demo in Ossie' : 'Meet Ossie'}</DialogTitle>
        {failed ? (
          <p role="alert">
            This browser couldn’t play the film.{' '}
            <a href={src} download={walkthrough ? 'ossie-walkthrough.mp4' : 'ossie-launch.mp4'}>
              Download the MP4
            </a>
          </p>
        ) : (
          <video
            src={src}
            poster={walkthrough ? walkthroughPoster : launchPoster}
            playsInline
            controls
            autoPlay
            onError={() => setFailed(true)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
