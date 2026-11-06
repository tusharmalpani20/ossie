import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { demoPreviewPath, type DemoPreviewScope } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { X } from 'lucide-react';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Brand } from './Entry';
import { PublicDocumentReader } from './PublicDocumentReader';
import { PublicLinkReaderController, type PublicLinkPayload, type PublicLinkView } from './public-link-reader';
import { DemoPlayback } from './DemoPlayback';
import { PublicationAppearanceScope } from './PublicationAppearanceScope';
import { PublicDemoAnalytics } from './public-demo-analytics';
import { loadAppearanceFontPair, retryAppearanceFontStyles } from './appearance-fonts';
import './public-document-reader.css';
import './public-demo-reader.css';

type Slugs = { orgSlug: string; projectSlug: string; linkSlug: string };
const initialView: PublicLinkView = { payload: null, loading: true, unavailable: false, error: '', verified: false };
const isVisible = () => document.visibilityState === 'visible' && !('prerendering' in document && document.prerendering === true);

/** Kind is resolved once through the neutral boundary, never through a failed Document read. */
export function PublicLinkReader(slugs: Slugs) {
  const path = useMemo(() => `/api/public/links/${[slugs.orgSlug, slugs.projectSlug, slugs.linkSlug].map(encodeURIComponent).join('/')}`,
    [slugs.orgSlug, slugs.projectSlug, slugs.linkSlug]);
  const address = `/${[slugs.orgSlug, slugs.projectSlug, 'share', slugs.linkSlug].map(encodeURIComponent).join('/')}`;
  return <LinkReader key={path} path={path} address={address} slugs={slugs} />;
}

export function PrivateDemoEmbedPreview(preview: DemoPreviewScope) {
  const path = `/api/contents/${preview.contentId}/links/${preview.linkId}/demo-preview`;
  return <LinkReader key={path} path={path} address={demoPreviewPath(preview)} preview={preview} />;
}

function LinkReader({ path, address, preview, slugs }: { path: string; address: string; preview?: DemoPreviewScope; slugs?: Slugs }) {
  const [view, setView] = useState<PublicLinkView>(initialView);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewFailure, setPreviewFailure] = useState(false);
  const controller = useRef<PublicLinkReaderController | null>(null);
  const documentKind = !preview && view.payload?.kind === 'document';
  useEffect(() => {
    // The existing Document reader retains its established navigation, analytics and recovery.
    if (documentKind) return;
    const current = new PublicLinkReaderController(path, () => {
      if (!current.view.verified || !current.view.payload) setPreviewReady(false);
      if (!current.view.payload) setPreviewFailure(false);
      setView({ ...current.view });
    }, undefined, undefined,
      preview ? 'private-demo-preview' : 'public');
    controller.current = current;
    void current.refresh();
    const recheck = () => { if (document.visibilityState === 'visible') void current.refresh(true); };
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void current.refresh(); }, 15000);
    window.addEventListener('focus', recheck); window.addEventListener('online', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      current.dispose(); clearInterval(timer);
      window.removeEventListener('focus', recheck); window.removeEventListener('online', recheck);
      document.removeEventListener('visibilitychange', recheck);
      if (controller.current === current) controller.current = null;
    };
  }, [path, !!preview, documentKind]);
  const retry = useCallback(() => { void controller.current?.refresh(true); }, []);
  const failure = useCallback(async () => {
    if (preview) setPreviewFailure(true);
    await controller.current?.refresh(true);
    // Retained context does not mean the failed image loaded. The stage keeps its Retry action.
    return false;
  }, [!!preview]);
  const previewStatus = useCallback((ready: boolean) => {
    setPreviewReady(ready);
    if (ready) setPreviewFailure(false);
  }, []);
  useEffect(() => {
    if (!preview || window.parent === window) return;
    window.parent.postMessage({ type: 'ossie-demo-preview', contentId: preview.contentId, linkId: preview.linkId,
      state: view.unavailable ? 'unavailable' : view.error || previewFailure ? 'error' : view.verified && previewReady ? 'ready' : 'loading' }, window.location.origin);
  }, [preview?.contentId, preview?.linkId, view.unavailable, view.error, view.verified, previewReady, previewFailure]);
  if (documentKind && slugs) return <PublicDocumentReader {...slugs} />;
  if (view.payload?.kind === 'demo') return <DemoLinkPresentation path={path} address={address} payload={view.payload}
    verified={view.verified} loading={view.loading} error={view.error} preview={preview} retry={retry} onFailure={failure}
    onPreviewReady={previewStatus} onPreviewFailure={setPreviewFailure} />;
  return <LinkState unavailable={view.unavailable} loading={view.loading} error={view.error} preview={!!preview} retry={retry} />;
}

function embedOptions(preview: boolean): { compact: boolean; chrome: 'current' | 'light' | 'dark' } {
  const query = new URLSearchParams(window.location.search);
  return { compact: preview || window.parent !== window || query.get('embed') === '1',
    chrome: query.get('chrome') === 'light' ? 'light' : query.get('chrome') === 'dark' ? 'dark' : 'current' };
}

function LinkState({ unavailable, loading, error, preview, retry }: { unavailable: boolean; loading: boolean; error: string; preview: boolean; retry: () => void }) {
  const { compact, chrome } = embedOptions(preview);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (unavailable) heading.current?.focus(); }, [unavailable]);
  return <main className={`public-document-page${compact ? ' document-embed-viewer' : ''}`} data-ossie-theme="ossie-pop" data-ossie-font-pair="ossie-pop"
    style={{ fontFamily: 'var(--font-body)' }} aria-label={preview ? 'Private Demo Embed preview' : 'Public shared page'}>
    <header className="public-document-header viewer-chrome" data-embed-chrome={chrome}><Brand /><span>Shared page</span></header>
    {loading && !unavailable ? <section className="public-document-loading" aria-busy="true"><p role="status">Loading shared page…</p><div className="content-skeleton"><div /><div /><div /></div></section>
      : <section className="public-document-unavailable"><EmptyStateIllustration kind="offline" /><div>
        <h1 ref={heading} tabIndex={-1}>{unavailable ? 'This shared page isn’t available' : 'We couldn’t load this shared page'}</h1>
        <p role={unavailable ? undefined : 'alert'}>{unavailable ? 'The link may have expired or been turned off. Check with the person who shared it.' : error}</p>
        {!unavailable && <Button onClick={retry}>Retry loading</Button>}
        {unavailable && !compact && <div className="public-document-actions"><Button variant="neutral" onClick={() => history.back()}>Go back</Button><a href="/">Visit Ossie</a></div>}
      </div></section>}
    {compact && unavailable && <footer className="document-embed-unavailable-footer viewer-chrome" data-embed-chrome={chrome}><p>No private content is shown for an unavailable link.</p><span>Powered by Ossie</span></footer>}
  </main>;
}

function DemoLinkPresentation({ path, address, payload, verified, loading, error, preview, retry, onFailure, onPreviewReady, onPreviewFailure }: {
  path: string; address: string; payload: Extract<PublicLinkPayload, { kind: 'demo' }>; verified: boolean; loading: boolean;
  error: string; preview?: DemoPreviewScope; retry: () => void; onFailure: () => Promise<boolean>;
  onPreviewReady: (ready: boolean) => void;
  onPreviewFailure: (failed: boolean) => void;
}) {
  const { compact, chrome } = embedOptions(!!preview);
  const [font, setFont] = useState<{ pair: string; ready: boolean; failed: boolean } | null>(null);
  const [fontAttempt, setFontAttempt] = useState(0);
  const [visible, setVisible] = useState(isVisible);
  const [readyScreen, setReadyScreen] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [finished, setFinished] = useState(false);
  const analytics = useRef<PublicDemoAnalytics | null>(null);
  const closedHeading = useRef<HTMLHeadingElement>(null);
  const fontReady = font?.pair === payload.publicationFontPair && font.ready;
  const playable = verified && !!fontReady && !closed;
  const eligible = playable && visible;
  const choice = useMemo(() => ({ preset: payload.publicationTheme, fontPair: payload.publicationFontPair }), [payload.publicationTheme, payload.publicationFontPair]);
  useEffect(() => {
    let active = true;
    setFont(null);
    void (async () => {
      if (fontAttempt) await retryAppearanceFontStyles();
      const ready = await loadAppearanceFontPair(payload.publicationFontPair);
      if (active) setFont({ pair: payload.publicationFontPair, ready, failed: !ready });
    })();
    return () => { active = false; };
  }, [payload.publicationFontPair, fontAttempt]);
  useEffect(() => {
    const update = () => setVisible(isVisible());
    document.addEventListener('visibilitychange', update); document.addEventListener('prerenderingchange', update);
    return () => { document.removeEventListener('visibilitychange', update); document.removeEventListener('prerenderingchange', update); };
  }, []);
  useEffect(() => {
    if (preview) return;
    const collector = new PublicDemoAnalytics(path, payload.draft);
    analytics.current = collector;
    return () => { collector.dispose(); if (analytics.current === collector) analytics.current = null; };
  }, [path, payload.draft, !!preview]);
  useEffect(() => {
    // A public view starts only after the active Screen image, selected fonts and Link are verified.
    if (eligible && (readyScreen || finished)) {
      analytics.current?.activate();
      if (readyScreen) analytics.current?.reached(readyScreen);
    }
    else analytics.current?.pause();
  }, [eligible, readyScreen, finished, payload.publicationTheme]);
  useEffect(() => {
    if (preview) onPreviewReady(playable && (!!readyScreen || finished));
  }, [!!preview, playable, readyScreen, finished, onPreviewReady]);
  useEffect(() => {
    if (preview && font?.failed) onPreviewFailure(true);
  }, [!!preview, font?.failed, onPreviewFailure]);
  const screenReady = useCallback((id: string | null) => setReadyScreen(id), []);
  const finish = useCallback((screenId: string, guideId: string) => {
    if (eligible && readyScreen === screenId) {
      // Finish removes the image from the layout, but must not abort its queued event.
      setFinished(true);
      analytics.current?.finish(screenId, guideId);
    }
  }, [eligible, readyScreen]);
  const close = () => { analytics.current?.pause(); setClosed(true); };
  useEffect(() => { if (closed) closedHeading.current?.focus(); }, [closed]);
  return <PublicationAppearanceScope choice={choice}><main className={`public-document-page public-demo-page${compact ? ' document-embed-viewer' : ''}`}
    data-ossie-theme={choice.preset} data-ossie-font-pair={choice.fontPair} style={{ fontFamily: 'var(--font-body)' }} aria-label={preview ? 'Private Demo Embed preview' : 'Public shared Demo'}>
    <header className="public-document-header viewer-chrome" data-embed-chrome={chrome}>
      <Brand /><span>{preview ? 'Private Embed preview' : 'Shared Demo'}</span>
      <div className="public-document-actions">{compact && <a href={address} target="_blank" rel="noopener noreferrer">{preview ? 'Open preview' : 'Open full Demo'} ↗</a>}
        {!closed && <IconButton label="Close Demo" variant="neutral" onClick={close}><X /></IconButton>}</div>
    </header>
    <div className="public-document-status" role="status">
      {error && <><p>{error} Playback is paused until availability is confirmed.</p><Button variant="neutral" onClick={retry}>Retry availability check</Button></>}
      {!error && loading && <p>Checking availability…</p>}
      {font?.failed && <><p>The selected publication fonts couldn’t load.</p><Button variant="neutral" onClick={() => setFontAttempt(attempt => attempt + 1)}>Retry fonts</Button></>}
      {!font && <p>Loading publication fonts…</p>}
    </div>
    {closed && <section className="public-document-unavailable"><EmptyStateIllustration kind="demos" /><div><h1 ref={closedHeading} tabIndex={-1}>Demo closed</h1><p>You can reopen this Demo or leave this page.</p>
      <Button onClick={() => { setClosed(false); retry(); }}>Reopen Demo</Button>{!preview && <div className="public-document-actions"><a href="/">Visit Ossie</a></div>}</div></section>}
    <section hidden={closed || !verified || !fontReady} className="demo-private-preview public-demo-playback" aria-label="Demo playback">
      <DemoPlayback focusedPreview draft={payload.draft} snapshotKey={path} verified={preview ? playable : eligible} onClose={close} onFailure={onFailure}
        {...(preview ? { privatePreviewMediaBase: `${path}/media` } : { publicMediaBase: `${path}/media` })}
        context={preview ? 'publication' : 'public-link'} chrome={chrome} closeLabel="Close Demo" onScreenReady={screenReady}
        onComplete={setFinished} onFinish={preview ? undefined : finish} />
    </section>
  </main></PublicationAppearanceScope>;
}
