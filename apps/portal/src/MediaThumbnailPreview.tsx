import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";

/** Preview recovery never changes or substitutes the protected original. */
export function MediaThumbnailPreview({ src, name, disabled, checkAuthority }: {
  src: string; name: string; disabled: boolean; checkAuthority(): Promise<boolean>;
}) {
  const [failed, setFailed] = useState(false), [image, setImage] = useState({ attempt: 0, owner: 0 });
  const [pending, setPending] = useState(false), [recovery, setRecovery] = useState(false);
  const alive = useRef(false), locked = useRef(false), sequence = useRef(0);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  function clearDeadline() { if (deadline.current !== null) clearTimeout(deadline.current); deadline.current = null; }
  const latest = useRef({ disabled, checkAuthority }); latest.current = { disabled, checkAuthority };
  useLayoutEffect(() => {
    alive.current = true;
    // StrictMode replays setup/cleanup while retaining this same image request.
    const owner = sequence.current;
    setImage(value => value.owner === owner ? value : { ...value, owner });
    return () => { alive.current = false; sequence.current++; clearDeadline(); };
  }, []);
  async function retry() {
    if (!alive.current || locked.current || latest.current.disabled) return;
    locked.current = true; setPending(true);
    const current = ++sequence.current;
    // A stalled access check or image read must leave an explicit manual retry.
    deadline.current = setTimeout(() => {
      if (!alive.current || current !== sequence.current) return;
      sequence.current++; locked.current = false; deadline.current = null;
      setPending(false); setFailed(true);
    }, 30000);
    try {
      const allowed = await latest.current.checkAuthority();
      if (!alive.current || current !== sequence.current) return;
      if (!allowed || latest.current.disabled) {
        clearDeadline();
        if (alive.current) { setPending(false); setFailed(true); }
        locked.current = false; return;
      }
      setFailed(false); setImage(value => ({ attempt: value.attempt + 1, owner: current }));
    } catch {
      if (!alive.current || current !== sequence.current) return;
      clearDeadline();
      if (alive.current) { setPending(false); setFailed(true); }
      locked.current = false;
    }
  }
  function failure(owner: number) {
    if (!alive.current || owner !== sequence.current) return;
    clearDeadline(); locked.current = false; setPending(false); setFailed(true); setRecovery(true);
    void latest.current.checkAuthority().catch(() => {});
  }
  return <div className="media-thumbnail">
    <div className="media-card-preview" aria-busy={pending}>
      {!failed && <img key={image.attempt} src={image.attempt ? `${src}?previewRetry=${image.attempt}` : src} alt="" loading="lazy"
        onError={() => failure(image.owner)} onLoad={() => { if (!alive.current || image.owner !== sequence.current) return; clearDeadline(); locked.current = false; setPending(false); }} />}
      {failed && <span aria-hidden="true">Preview unavailable</span>}
    </div>
    {recovery && <div className="media-preview-recovery">
      <p role="status">{pending ? `Retrying preview for ${name}…` : failed ? `Preview unavailable for ${name}.` : `Preview restored for ${name}.`}</p>
      {/* Keep this action mounted after recovery so its keyboard focus survives. */}
      <Button variant="neutral" disabled={disabled} aria-disabled={disabled || pending} aria-label={`${failed ? "Retry" : "Reload"} preview for ${name}`} onClick={() => void retry()}>
        {pending ? "Retrying preview…" : failed ? "Retry preview" : "Reload preview"}
      </Button>
    </div>}
  </div>;
}
