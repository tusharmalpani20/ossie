import { useState } from "react";
import type { DocumentGif as SavedGif } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import "./document-gif.css";

type Props = {
  projectId: string;
  gif: SavedGif;
  /** Changes of generation, selection or authority must discard local playback. */
  resetKey: string;
  /** Destructive review shows a still without offering playback. */
  previewOnly?: boolean;
  onImageFailure?: () => void;
  onLibrary?: () => void;
};

/** Every mount starts with a static thumbnail, including historical views. */
export function DocumentGif(props: Props) {
  return <GifImage key={`${props.projectId}:${props.gif.id}:${props.gif.assetId}:${props.resetKey}`} {...props} />;
}

function GifImage({ projectId, gif, onImageFailure, onLibrary, previewOnly = false }: Props) {
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const base = `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(gif.assetId)}`;
  const src = `${base}/${playing ? "original" : "thumbnail"}?v=${attempt}`;
  return (
    <figure className="document-gif">
      <div className="document-gif-preview">
      {failed ? (
        <div className="content-image-error" role="status">
          <strong>GIF unavailable</strong>
          <p>The saved image description and role are retained. Playback has stopped.</p>
          <div className="document-gif-actions">
            <Button variant="neutral" onClick={() => {
              setFailed(false);
              setLoaded(null);
              setAttempt(value => value + 1);
            }}>Retry GIF</Button>
            {onLibrary && <Button variant="neutral" onClick={onLibrary}>Open Project Media Library</Button>}
          </div>
        </div>
      ) : <img className="content-image" key={src} src={src}
        alt={gif.decorative ? "" : gif.altText}
        onLoad={() => setLoaded(src)} onError={() => {
          setPlaying(false);
          setFailed(true);
          onImageFailure?.();
        }} />}
      {!failed && !previewOnly && <div className="document-gif-actions">
        <Button onClick={() => {
          // Removing the animated image stops playback. A new mount restarts it.
          setAttempt(value => value + 1);
          setPlaying(value => !value);
        }}>{playing ? "Pause GIF" : "Play GIF"}</Button>
        <span role="status">{loaded !== src ? "Loading GIF…" : playing ? "Playing" : "Paused"}</span>
      </div>}
      {!previewOnly && <p className="content-meta">Pause shows a still; playing again restarts.</p>}
      </div>
      <figcaption>
        <strong>{gif.decorative ? "Decorative" : "Informative"}</strong>
        {!gif.decorative && <p>Saved alt text: {gif.altText}</p>}
      </figcaption>
    </figure>
  );
}
