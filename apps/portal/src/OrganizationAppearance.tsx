import { useEffect, useId, useRef, useState } from 'react';
import { appearanceFontPairIds, type AppearanceChoice, type AppearanceFontPairId, type OrganizationAppearance as SavedAppearance } from '@ossie/shared';
import { ArrowLeft, Eye, RefreshCw, RotateCcw, Save, Undo2 } from 'lucide-react';
import { appearancePresets, appearanceFontPairs, selectableAppearanceFontPairIds } from '@ossie/ui/lib/appearance';
import { IconButton } from '@ossie/ui/components/icon-button';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@ossie/ui/components/select';
import { Tabs, TabsList, TabsTrigger } from '@ossie/ui/components/tabs';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import type { Organization } from './api';
import { beforeNavigateEvent, type NavigationRequest } from './navigation';
import { OrganizationAppearanceController, type OrganizationAppearanceView } from './organization-appearance-controller';
import { loadAppearanceFontPair, retryAppearanceFontStyles } from './appearance-fonts';
import { AppearancePresetCards, AppearanceSurfacePreview } from './appearance-preview';
import { AppearanceChoiceSummary } from './appearance-choice-summary';
import './organization-appearance.css';

type Scope = 'internal' | 'publication';
type Props = { organization: Organization; actorId: string; onBack: () => void; onSessionRefresh: () => void; onAccessLost: () => void };
const same = (a: AppearanceChoice, b: AppearanceChoice) => a.preset === b.preset && a.fontPair === b.fontPair;
const scopeName = (scope: Scope) => scope === 'internal' ? 'Internal app' : 'Publication';
const defaultChoice: AppearanceChoice = { preset: 'ossie-pop', fontPair: 'ossie-pop' };

export function OrganizationAppearance(props: Props) {
  const id = useId();
  const [scope, setScope] = useState<Scope>('internal');
  const [view, setView] = useState<OrganizationAppearanceView | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [notice, setNotice] = useState('');
  const [navigation, setNavigation] = useState<NavigationRequest['detail'] | null>(null);
  const [fonts, setFonts] = useState<Partial<Record<AppearanceFontPairId, 'loading' | 'ready' | 'failed'>>>({});
  const [fontRetry, setFontRetry] = useState(0);
  const [fontReloading, setFontReloading] = useState(false);
  const runtime = useRef<OrganizationAppearanceController | null>(null);
  const latest = useRef(props); latest.current = props;
  const baseline = useRef<SavedAppearance | null>(null);
  const hadAdmin = useRef(false);
  if (view?.current) { baseline.current = view.current; if (view.current.canManage) hadAdmin.current = true; }
  const pending = view?.phase === 'saving' || view?.phase === 'checking';
  const unknown = view?.phase === 'unknown';
  const locked = pending || unknown;
  const loading = !view || view.phase === 'loading';
  const changedScopes = view?.choices && baseline.current ? (['internal', 'publication'] as const).filter(value => !same(view.choices![value], baseline.current![value])) : [];
  const dirty = changedScopes.length > 0;
  const member = !hadAdmin.current && (props.organization.role === 'member' || view?.current?.canManage === false);
  const deniedSave = !!view?.managementDenied || props.organization.role !== 'admin';
  const selected = view?.choices?.[scope];
  const scopeDirty = !!selected && !!baseline.current && !same(selected, baseline.current[scope]);
  const unavailableFonts = view?.choices ? (['internal', 'publication'] as const).filter(value => fonts[view.choices![value].fontPair] === 'failed') : [];
  const fontsReady = !!view?.choices && fonts[view.choices.internal.fontPair] === 'ready' && fonts[view.choices.publication.fontPair] === 'ready';
  const live = useRef({ locked, dirty }); live.current = { locked, dirty };

  useEffect(() => {
    const current = new OrganizationAppearanceController(props.organization.id, {
      actorId: () => latest.current.actorId,
      canRead: () => true,
      canManage: () => latest.current.organization.role === 'admin',
      online: () => navigator.onLine,
    }, () => setView({ ...current.view }));
    runtime.current = current; void current.load();
    return () => { current.dispose(); if (runtime.current === current) runtime.current = null; };
  }, [props.organization.id]);
  useEffect(() => { runtime.current?.contextChanged(); }, [props.organization.role, props.actorId]);
  useEffect(() => { if (view?.accessDenied) latest.current.onAccessLost(); }, [view?.accessDenied]);
  useEffect(() => {
    const change = () => { setOnline(navigator.onLine); runtime.current?.contextChanged(); if (!live.current.locked) void runtime.current?.load(); };
    const refresh = () => { if (!live.current.locked) void runtime.current?.load(); };
    window.addEventListener('online', change); window.addEventListener('offline', change); window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); window.removeEventListener('online', change); window.removeEventListener('offline', change); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    let active = true;
    const pairs = [...new Set([view?.choices?.internal.fontPair, view?.choices?.publication.fontPair].filter((value): value is AppearanceFontPairId => !!value))];
    if (!pairs.length) return;
    setFonts(previous => ({ ...previous, ...Object.fromEntries(pairs.map(pair => [pair, 'loading'])) }));
    void Promise.all(pairs.map(async pair => [pair, await loadAppearanceFontPair(pair) ? 'ready' : 'failed'] as const)).then(results => {
      if (active) setFonts(previous => ({ ...previous, ...Object.fromEntries(results) }));
    });
    return () => { active = false; };
  }, [view?.choices?.internal.fontPair, view?.choices?.publication.fontPair, fontRetry]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (live.current.locked) { event.preventDefault(); setNotice('Wait for the save or check its exact outcome before leaving.'); }
      else if (live.current.dirty) { event.preventDefault(); setNavigation((event as NavigationRequest).detail); }
    };
    const unload = (event: BeforeUnloadEvent) => { if (live.current.locked || live.current.dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener(beforeNavigateEvent, guard); window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener('beforeunload', unload); };
  }, []);
  useEffect(() => {
    if (notice !== 'Appearance saved.') return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function save(check = false) {
    setNotice('');
    if (!check && (!fontsReady || !online)) return;
    const receipt = await (check ? runtime.current?.check() : runtime.current?.save());
    // Session refresh applies the latest Organization choice, never an older recovered receipt.
    if (receipt) { setNotice('Appearance saved.'); latest.current.onSessionRefresh(); }
  }
  function stage(value: AppearanceChoice) { setNotice(''); runtime.current?.stage(scope, value); }
  function cancel() { setNotice(''); runtime.current?.cancel(); }
  async function retryFonts() {
    if (fontReloading || locked || !view?.choices) return;
    const pairs = [...new Set([view.choices.internal.fontPair, view.choices.publication.fontPair])];
    setFontReloading(true);
    setFonts(previous => ({ ...previous, ...Object.fromEntries(pairs.map(pair => [pair, 'loading'])) }));
    if (await retryAppearanceFontStyles()) setFontRetry(value => value + 1);
    else setFonts(previous => ({ ...previous, ...Object.fromEntries(pairs.map(pair => [pair, 'failed'])) }));
    setFontReloading(false);
  }
  const currentChoice = view?.current?.[scope];
  const status = locked ? unknown ? 'Save outcome is not confirmed. Check this exact operation before another save.' : view?.phase === 'checking' ? 'Checking the exact save outcome…' : 'Saving appearance… Current choices remain active until confirmation.'
    : view?.reviewRequired ? 'Your preview is retained; review the current saved choices before applying it.'
    : view?.error || (loading ? 'Loading saved appearance… Current appearance is not confirmed yet.' : '');
  // Keep a saved alias selected without duplicating its typography direction.
  const fontPairOptions = selectableAppearanceFontPairIds.map(pair => selected && appearanceFontPairs[pair].label === appearanceFontPairs[selected.fontPair].label ? selected.fontPair : pair);
  const saveHelp = !locked && !member && dirty ? deniedSave ? 'Saving requires an Organization Admin.' : !fontsReady && selected && !unavailableFonts.length ? 'Checking selected fonts before Save…' : '' : '';
  const fontFeedback = <>
    {unavailableFonts.length > 0 && <div className="appearance-status" role="alert" data-error="true"><p>Selected fonts did not load for {unavailableFonts.map(scopeName).join(' and ')}. The sample uses a system fallback. {member ? 'Retry fonts to view the saved pair.' : 'Choose an available pair or retry fonts before saving.'}</p><IconButton label="Retry fonts" variant="neutral" disabled={locked || fontReloading} onClick={() => void retryFonts()}><RefreshCw aria-hidden="true" /></IconButton></div>}
    {fontReloading && <p role="status">Reloading installed fonts… Your preview is preserved.</p>}
  </>;

  if (view?.accessDenied) return <section className="organization-appearance"><EmptyStateIllustration kind="permission" /><h1 className="workspace-page-title">Organization appearance is unavailable</h1><p>Your current access could not be confirmed.</p><IconButton label="Back to Projects" variant="neutral" onClick={props.onBack}><ArrowLeft aria-hidden="true" /></IconButton></section>;
  return <section className="organization-appearance" aria-label="Organization appearance" aria-busy={loading || pending}>
    <h1 className="workspace-page-title">Organization appearance</h1>
    {view?.current && <div className="appearance-current-cards" aria-label="Appearance choices"><AppearanceChoiceSummary scope="internal" saved={view.current.internal} choice={view.choices?.internal} /><AppearanceChoiceSummary scope="publication" saved={view.current.publication} choice={view.choices?.publication} /></div>}
    <div className="appearance-toolbar"><Tabs className="appearance-scope-tabs" value={scope} onValueChange={value => setScope(value === 'publication' ? 'publication' : 'internal')}>
      <TabsList aria-label="Appearance scope"><TabsTrigger value="internal">Internal app</TabsTrigger><TabsTrigger value="publication">Publication</TabsTrigger></TabsList>
    </Tabs>
      {!member && <IconButton label="Reset to defaults" variant="neutral" disabled={!selected || same(selected, defaultChoice) || locked || loading || deniedSave}
        aria-describedby={`${id}-reset-help`} onClick={() => stage(defaultChoice)}><RotateCcw aria-hidden="true" /></IconButton>}
      <span id={`${id}-reset-help`} className="sr-only">Restore Iris and Studio for {scopeName(scope)}. Review the preview, then save to apply.</span>
    </div>
    <p className="appearance-scope-description">{scope === 'internal' ? 'Set the mood for your team’s workspace, editor and extension.' : 'Give public Documents, Demos and embeds their own look. Your internal app stays separate.'}</p>
    {status && <div className="appearance-status" role={view?.error || unknown || view?.reviewRequired ? 'alert' : 'status'} data-error={!!view?.error}>
      <p>{status}</p>
      {unknown ? <IconButton label="Check status" disabled={!online} onClick={() => void save(true)}><RefreshCw aria-hidden="true" /></IconButton>
        : !locked && !loading && <IconButton label="Reload saved appearance" variant="neutral" onClick={() => void runtime.current?.load()}><RefreshCw aria-hidden="true" /></IconButton>}
      {!locked && view?.reviewRequired && view.current && <IconButton label="Review current choices" variant="neutral" onClick={() => runtime.current?.review()}><Eye aria-hidden="true" /></IconButton>}
    </div>}
    {!online && <p role="status">You’re offline. Reconnect to confirm or save appearance. Your preview is preserved.</p>}
    <p className="appearance-notice" role="status" aria-live="polite">{notice}</p>
    {deniedSave && !member && <div className="appearance-status"><p>Only an Organization Admin may save. Your preview is preserved.</p>{!locked && <IconButton label="Reload saved appearance" variant="neutral" onClick={() => void runtime.current?.load()}><RefreshCw aria-hidden="true" /></IconButton>}</div>}
    {member && view?.current ? <>
      <p>View only · Organization Member. Ask an Organization Admin to change these choices.</p>
      <AppearanceSurfacePreview key={scope} scope={scope} choice={view.current[scope]} />
      {fontFeedback}
      <p className="appearance-impact">Internal appearance styles the workspace, editor and extension. Publication appearance styles existing public Links and embeds without changing Publication content.</p>
      <IconButton label="Back to Projects" variant="neutral" onClick={props.onBack}><ArrowLeft aria-hidden="true" /></IconButton>
    </> : <>
      <div className="appearance-layout">
        <div className="appearance-picker" id={`${id}-themes`}>
          <div className="appearance-section-heading"><h2>Color theme</h2><span>6 curated looks</span><a className="appearance-preview-jump" href={`#${id}-preview`}>View preview ↓</a></div>
          {selected ? <AppearancePresetCards scope={scope} choice={selected} current={currentChoice} editable disabled={locked || loading || deniedSave} onSelect={stage} />
            : <div className="appearance-loading-grid" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <div className="appearance-skeleton" key={index} />)}</div>}
          <div className="appearance-font-field">
            <label id={`${id}-fonts-label`}>Typography</label><p id={`${id}-fonts-help`}>Four directions for your headings and everyday text. Your color theme stays the same.</p>
            <Select items={fontPairOptions.map(pair => ({ value: pair, label: `${appearanceFontPairs[pair].name} · ${appearanceFontPairs[pair].label}` }))} value={selected?.fontPair ?? null} disabled={!selected || locked || loading || deniedSave}
              onValueChange={value => { if (selected && appearanceFontPairIds.includes(value as AppearanceFontPairId)) stage({ ...selected, fontPair: value as AppearanceFontPairId }); }}>
              <SelectTrigger aria-labelledby={`${id}-fonts-label`} aria-describedby={`${id}-fonts-help${unavailableFonts.includes(scope) ? ` ${id}-fonts-error` : ''}`} aria-invalid={unavailableFonts.includes(scope) || undefined}><SelectValue placeholder="Confirm saved pair first" /></SelectTrigger>
              <SelectContent>{fontPairOptions.map(pair => <SelectItem key={pair} value={pair}><span className="appearance-font-option" data-ossie-font-pair={pair}><strong>{appearanceFontPairs[pair].name}</strong><span>{appearanceFontPairs[pair].label}</span><small>Client onboarding · Project decisions</small></span></SelectItem>)}</SelectContent>
            </Select>
            {unavailableFonts.includes(scope) && <p id={`${id}-fonts-error`} role="alert">{appearanceFontPairs[selected!.fontPair].label} did not load. The preview uses a system fallback, not the selected pair.</p>}
            {selected && <div className="appearance-type-specimen" data-ossie-font-pair={selected.fontPair}>
              <strong>Client onboarding</strong><p>Keep project decisions, conversations and the next steps together.</p><span>Ready for review · 0123456789</span>
            </div>}
          </div>
        </div>
        <div className="appearance-preview-column" id={`${id}-preview`}>
          <div className="appearance-section-heading"><h2>{selected ? `${scopeDirty ? 'Trying ' : ''}${appearancePresets[selected.preset].label}` : 'Preview'}</h2><span className="appearance-preview-state">{scopeDirty ? 'Not saved yet' : view?.current ? '✓ Saved look' : 'Current unconfirmed'}</span><a className="appearance-preview-jump" href={`#${id}-themes`}>Back to themes ↑</a></div>
          {selected ? <AppearanceSurfacePreview key={scope} scope={scope} choice={selected} /> : <section className="appearance-preview"><h3>Preview unavailable</h3><div className="appearance-skeleton" aria-hidden="true" /></section>}
          <p className="appearance-impact">{scope === 'internal' ? 'Saving internal appearance updates the workspace, editor and extension. Publication appearance keeps its separate choice.' : 'Saving publication appearance restyles existing public Links and embeds. Internal appearance keeps its separate choice. Publication content stays unchanged.'}</p>
          {currentChoice && <p className="appearance-metadata">{currentChoice.savedBy ? `Saved by ${currentChoice.savedBy.name}` : 'Initial Organization appearance'} · <time dateTime={currentChoice.savedAt}>{new Date(currentChoice.savedAt).toLocaleString()}</time></p>}
        </div>
      </div>
      {fontFeedback}
      {(dirty || locked) && <footer className="appearance-footer"><p role="status">{locked ? unknown ? 'Exact operation retained · Check before leaving.' : 'Current choices stay active until confirmation.' : `Unsaved changes · ${changedScopes.map(scopeName).join(' and ')}`}</p>
        <div className="appearance-footer-actions">
          {unknown ? <IconButton label="Check status" disabled={!online} onClick={() => void save(true)}><RefreshCw aria-hidden="true" /></IconButton> : <>
            {dirty && <IconButton label="Discard changes" variant="neutral" disabled={pending || loading || !view?.current} onClick={cancel}><Undo2 aria-hidden="true" /></IconButton>}
            {!member && <IconButton label={pending ? view?.phase === 'checking' ? 'Checking…' : 'Saving appearance…' : 'Save appearance'} disabled={pending || loading || deniedSave || !view?.current || !!view.reviewRequired || !dirty || !fontsReady || !online} onClick={() => void save()}><Save aria-hidden="true" /></IconButton>}
          </>}
        </div>
      </footer>}
      {saveHelp && <p className="field-help">{saveHelp}</p>}
    </>}
    <Dialog open={!!navigation} onOpenChange={open => { if (!open) setNavigation(null); }}><DialogContent className="appearance-discard-dialog"><header className="appearance-discard-header"><DialogTitle>Discard your appearance preview?</DialogTitle></header><div className="appearance-discard-body"><DialogDescription>Your unsaved choices will be cleared. Saved Organization appearance stays unchanged.</DialogDescription></div><footer className="appearance-discard-footer"><IconButton label="Keep editing" variant="neutral" onClick={() => setNavigation(null)}><ArrowLeft aria-hidden="true" /></IconButton><IconButton label="Discard preview" onClick={() => { const action = navigation?.proceed; setNavigation(null); action?.(); }}><Undo2 aria-hidden="true" /></IconButton></footer></DialogContent></Dialog>
  </section>;
}
