import { useState } from 'react';
import { CirclePlay } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@ossie/ui/components/dialog';

export function Film({ walkthrough = false }: { walkthrough?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = walkthrough ? '/films/walkthrough' : '/films/launch';
  return (
    <Dialog onOpenChange={() => setFailed(false)}>
      <DialogTrigger render={<Button variant="outline" className="action" />}>
        <CirclePlay />
        {walkthrough ? 'Watch the walkthrough · 1:40' : 'Watch film · 0:52'}
      </DialogTrigger>
      <DialogContent className="film-panel">
        <DialogTitle>{walkthrough ? 'Make a clickable demo in Ossie' : 'Meet Ossie'}</DialogTitle>
        {failed ? (
          <p role="alert">
            This browser couldn’t play the film.{' '}
            <a href={src + '.mp4'} download>
              Download the MP4
            </a>
          </p>
        ) : (
          <video
            src={src + '.mp4'}
            poster={src + '.webp'}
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
