import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { DemoScreen } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import './demo-outline-screen-row.css';

export type DemoOutlineScreenRowProps = {
  screen: DemoScreen;
  position: number;
  label: string;
  projectId: string;
  scopeKey: string;
  active: boolean;
  currentScreen: boolean;
  disabled: boolean;
  reorderable?: boolean;
  onSelect: () => void;
  onMediaFailure: (reason: unknown) => Promise<boolean>;
};

/** Immutable source/scope changes retire Retry state; title edits retain it. */
export function DemoOutlineScreenRow(props: DemoOutlineScreenRowProps) {
  const source = 'cardKind' in props.screen ? props.screen.cardKind : props.screen.assetId;
  return <ScreenRow key={`${props.scopeKey}:${props.projectId}:${props.screen.id}:${source}`} {...props} />;
}

function ScreenRow({ screen, position, label, projectId, active, currentScreen, disabled, reorderable, onSelect, onMediaFailure }: DemoOutlineScreenRowProps) {
  const [attempt, setAttempt] = useState(0), [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false), [checking, setChecking] = useState(false);
  const live = useRef(true), epoch = useRef(0), admittedFailure = useRef<number | null>(null);
  const selection = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    live.current = true; epoch.current = attempt;
    return () => { live.current = false; epoch.current++; };
  }, []);
  const current = () => live.current && epoch.current === attempt;
  const card = 'cardKind' in screen ? screen.cardKind : null;
  const thumbnail = 'assetId' in screen ? `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(screen.assetId)}/thumbnail?outlineRetry=${attempt}` : null;
  function imageFailed() {
    if (!current() || admittedFailure.current === attempt) return;
    admittedFailure.current = attempt;
    setFailed(true); setReady(false); setChecking(true);
    // Admit the parent authority check synchronously while this image owns its
    // scope. Its existing hook guards later actor/editor retirement.
    void onMediaFailure(new Error('The protected Screen thumbnail could not be loaded.'))
      .catch(() => {})
      .finally(() => { if (current()) setChecking(false); });
  }
  function retry(event: MouseEvent<HTMLButtonElement>) {
    if (!current() || checking || disabled) return;
    // Retry disappears once loading starts; keep its keyboard focus in this row.
    if (document.activeElement === event.currentTarget) selection.current?.focus({ preventScroll: true });
    epoch.current++;
    admittedFailure.current = null;
    setAttempt(epoch.current); setFailed(false); setReady(false);
  }
  return <div className="demo-outline-screen-row" data-demo-outline-screen={screen.id}
    data-current-screen={currentScreen ? 'true' : undefined}>
    <Button ref={selection} variant="neutral" disabled={disabled} className="demo-outline-item demo-outline-screen-button"
      aria-keyshortcuts={reorderable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
      aria-label={label} aria-current={active ? 'true' : undefined} onClick={onSelect}>
      <span className="demo-outline-screen-preview" data-demo-screen-preview={card ?? 'screenshot'} aria-hidden="true">
        <span className="demo-outline-screen-number">{position}</span>
        {card ? <span className="demo-outline-card-preview">{card === 'welcome' ? 'Welcome card' : 'Finish card'}</span> :
          failed ? <span className="demo-outline-preview-placeholder">Thumbnail unavailable</span> : <>
            {!ready && <span className="demo-outline-preview-placeholder">Loading preview…</span>}
            <img key={thumbnail!} src={thumbnail!} alt="" loading="lazy" referrerPolicy="no-referrer"
              onLoad={() => { if (current()) setReady(true); }} onError={imageFailed} />
          </>}
      </span>
      <span className="demo-outline-screen-title">{screen.title}</span>
    </Button>
    {failed && <div className="demo-outline-screen-error">
      <p role="status">Thumbnail unavailable for {screen.title}.{checking && ' Checking access…'}</p>
      <Button variant="neutral" disabled={disabled || checking} aria-label={`Retry thumbnail for ${screen.title}`} onClick={retry}>Retry thumbnail</Button>
    </div>}
  </div>;
}
