import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppearanceChoice, PublicationAppearance } from '@ossie/shared';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { PublicationAppearanceController, type PublicationAppearanceView } from './publication-appearance-controller';
import { loadAppearanceFontPair, retryAppearanceFontStyles } from './appearance-fonts';

export type PublicationAppearanceInput = {
  contentId: string;
  projectId: string;
  kind: PublicationAppearance['content']['kind'];
  active: boolean;
  canRead: boolean;
  onAccessLost(): void;
};
type FontPhase = 'idle' | 'loading' | 'ready' | 'failed';
export type PublicationAppearanceState = {
  phase: PublicationAppearanceView['phase'];
  /** Authenticated current choice; font readiness is reported independently. */
  choice: AppearanceChoice | null;
  error: string;
  fontPhase: FontPhase;
  fontError: string;
  retry(): void;
  retryFonts(): Promise<void>;
};
const initial: PublicationAppearanceView = { phase: 'idle', receipt: null, error: '' };

/** Private previews read current presentation separately from immutable content.
 * This hook never applies attributes to the document or mutates source/settings. */
export function usePublicationAppearance(input: PublicationAppearanceInput): PublicationAppearanceState {
  const scope = `${input.contentId}:${input.projectId}:${input.kind}`;
  const latest = useRef(input); latest.current = input;
  const currentScope = useRef(scope); currentScope.current = scope;
  const runtime = useRef<PublicationAppearanceController | null>(null);
  const [read, setRead] = useState<{ scope: string; controller: PublicationAppearanceController | null; view: PublicationAppearanceView }>({ scope, controller: null, view: initial });
  const [font, setFont] = useState<{ scope: string; pair: AppearanceChoice['fontPair'] | null; phase: FontPhase }>({ scope, pair: null, phase: 'idle' });
  const fontSequence = useRef(0);
  const fontRetry = useRef<{ scope: string; sequence: number } | null>(null);

  useEffect(() => {
    if (!input.active) return;
    const controller = new PublicationAppearanceController(input.contentId, input.projectId, input.kind,
      { canRead: () => latest.current.active && latest.current.canRead && currentScope.current === scope },
      () => { if (runtime.current === controller && currentScope.current === scope) setRead({ scope, controller, view: { ...controller.view } }); },
      () => { if (runtime.current === controller && currentScope.current === scope && latest.current.active) latest.current.onAccessLost(); });
    runtime.current = controller;
    setRead({ scope, controller, view: initial });
    void controller.load();
    const refresh = () => {
      if (runtime.current === controller && latest.current.active && currentScope.current === scope) void controller.load();
    };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      controller.dispose();
      if (runtime.current === controller) runtime.current = null;
      fontSequence.current++; fontRetry.current = null;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [input.contentId, input.projectId, input.kind, input.active, scope]);
  useEffect(() => { runtime.current?.contextChanged(); }, [input.canRead]);

  // Hide old/private data synchronously, before React runs cleanup on a scope change.
  const readable = input.active && input.canRead && read.scope === scope && read.controller !== null && read.controller === runtime.current;
  const view = readable ? read.view : initial;
  const choice = view.phase === 'ready' ? view.receipt?.appearance ?? null : null;
  const pair = choice?.fontPair ?? null;
  useEffect(() => {
    const sequence = ++fontSequence.current;
    fontRetry.current = null;
    if (!readable || view.phase !== 'ready' || !pair) {
      setFont({ scope, pair: null, phase: 'idle' });
      return;
    }
    let active = true;
    setFont({ scope, pair, phase: 'loading' });
    void loadAppearanceFontPair(pair).then(loaded => {
      if (active && sequence === fontSequence.current && currentScope.current === scope && latest.current.active && latest.current.canRead)
        setFont({ scope, pair, phase: loaded ? 'ready' : 'failed' });
    }).catch(() => {
      if (active && sequence === fontSequence.current && currentScope.current === scope && latest.current.active && latest.current.canRead)
        setFont({ scope, pair, phase: 'failed' });
    });
    return () => { active = false; };
  }, [scope, readable, view.phase, pair]);

  const retry = useCallback(() => {
    if (latest.current.active && latest.current.canRead && currentScope.current === scope) void runtime.current?.load();
  }, [scope]);
  const retryFonts = useCallback(async () => {
    const controller = runtime.current, receipt = controller?.view.receipt;
    if (!controller || controller.view.phase !== 'ready' || !receipt || !latest.current.active || !latest.current.canRead
      || currentScope.current !== scope || fontRetry.current?.scope === scope) return;
    const pair = receipt.appearance.fontPair, sequence = ++fontSequence.current;
    fontRetry.current = { scope, sequence };
    const current = () => sequence === fontSequence.current && runtime.current === controller && currentScope.current === scope
      && latest.current.active && latest.current.canRead && controller.view.phase === 'ready' && controller.view.receipt?.appearance.fontPair === pair;
    setFont({ scope, pair, phase: 'loading' });
    try {
      const stylesLoaded = await retryAppearanceFontStyles();
      if (!current()) return;
      const loaded = stylesLoaded && await loadAppearanceFontPair(pair);
      if (current()) setFont({ scope, pair, phase: loaded ? 'ready' : 'failed' });
    } catch { if (current()) setFont({ scope, pair, phase: 'failed' }); }
    finally { if (fontRetry.current?.sequence === sequence) fontRetry.current = null; }
  }, [scope]);

  const fontPhase: FontPhase = !choice ? 'idle' : font.scope === scope && font.pair === pair ? font.phase : 'loading';
  const fontError = choice && fontPhase === 'failed'
    ? `${appearanceFontPairs[choice.fontPair].label} did not load. The preview uses a readable system fallback instead of the selected pair.` : '';
  return {
    phase: input.active && !input.canRead ? 'denied' : view.phase,
    choice, error: view.error, fontPhase, fontError, retry, retryFonts,
  };
}
