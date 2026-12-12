import "./demo-dialog-anatomy.css";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, Plus, Eye, Settings2, MapPin, ChevronDown, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import { demoCardPositionLabels } from './insertion-position-copy';
import * as Y from 'yjs';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import {
  createId, initialDemoCard, materializeDraftBody, validateDemoCardInput,
  validateDemoGuideDestination, validateDemoScreenPlacement,
  type DemoCardInput, type DemoCardKind, type DemoDraft, type DemoGuideDestination,
  type DemoScreenPlacement, type DraftBody,
} from '@ossie/shared';
import { Button, buttonVariants } from '@ossie/ui/components/button';
import { Field } from '@ossie/ui/components/field';
import { beforeNavigateEvent } from './navigation';
import { Textarea } from '@ossie/ui/components/textarea';
import { Input } from '@ossie/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { DocumentBodyEditor } from './DocumentBodyEditor';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { describeDemoGuideDestination, demoCtaDestinationLabels } from './demo-guide-destination-description';
import type { StructureView } from './draft-structure-controller';
import './demo-card-insert-dialog.css';

const reviewKey = (draft: DemoDraft) => JSON.stringify(draft.chapters);
const sameGap = (a: DemoScreenPlacement, b: DemoScreenPlacement) => a.chapterId === b.chapterId && a.previousScreenId === b.previousScreenId && a.nextScreenId === b.nextScreenId;
const emptyBody: DraftBody = { type: 'doc', content: [{ type: 'markdown', text: '' }] };
function currentGap(draft: DemoDraft, placement: DemoScreenPlacement): DemoScreenPlacement | null {
  const chapter = draft.chapters.find(chapter => chapter.id === placement.chapterId);
  if (!chapter) return null;
  const at = placement.previousScreenId === null ? 0 : chapter.screens.findIndex(screen => screen.id === placement.previousScreenId) + 1;
  if (placement.previousScreenId !== null && at === 0) return null;
  return { chapterId: chapter.id, previousScreenId: chapter.screens[at - 1]?.id ?? null, nextScreenId: chapter.screens[at]?.id ?? null };
}

/** Card text lives in a detached document until the author adds the card at its verified position. */
export function DemoCardInsertDialog({ draft, cardKind, placement, state, stale, connected, onPrepare, onCreate, onCheck, onReview, onClose, returnFocus }: {
  draft: DemoDraft; cardKind: DemoCardKind; placement: DemoScreenPlacement;
  state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (placement: DemoScreenPlacement) => Promise<{ draft: DemoDraft; placement: DemoScreenPlacement; revision: number }>;
  onCreate: (input: DemoCardInput, placement: DemoScreenPlacement, revision: number) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
  returnFocus?: () => HTMLElement | null;
}) {
  const [local] = useState(() => {
    const doc = new Y.Doc(), fragment = doc.getXmlFragment('body');
    fragment.insert(0, [new Y.XmlElement('markdown')]);
    const manager = new Y.UndoManager(fragment);
    // ProseMirror applies authored body transactions with this origin.
    manager.addTrackedOrigin(ySyncPluginKey);
    return { doc, fragment, manager };
  });
  const [body, setBody] = useState<DraftBody>(emptyBody), [bodyError, setBodyError] = useState('');
  const [title, setTitle] = useState('');
  const defaultLabel = cardKind === 'welcome' ? 'Get started' : 'Finish';
  const defaultDestination = cardKind === 'welcome' ? 'next' : 'finish';
  const [actionTitle, setActionTitle] = useState(defaultLabel);
  const [discard, setDiscard] = useState(false);
  const [customName, setCustomName] = useState('');
  const accessible = customName.trim() ? customName : actionTitle;
  const [settings, setSettings] = useState(false);
  const [style, setStyle] = useState<'primary' | 'neutral'>('primary');
  const [destination, setDestination] = useState<Exclude<DemoGuideDestination['type'],'none'>>(defaultDestination);
  const [target, setTarget] = useState('');
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [chosen, setChosen] = useState<DemoScreenPlacement | null>(() => ({ ...placement }));
  const [chapterChoice, setChapterChoice] = useState(placement.chapterId), [changingGap, setChangingGap] = useState(false);
  const [reviewed, setReviewed] = useState<DemoScreenPlacement>(() => ({ ...placement }));
  const [revision, setRevision] = useState<number | null>(null), [reviewing, setReviewing] = useState(false), [working, setWorking] = useState(false);
  const [error, setError] = useState(''), [errors, setErrors] = useState<Record<string, string>>({});
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false), epoch = useRef(0);
  // Retained UI handlers must not start work in a later render or retired dialog.
  const renderBinding = {};
  const activeRender = useRef(renderBinding); activeRender.current = renderBinding;
  const isCurrentRender = () => alive.current && activeRender.current === renderBinding;
  const identity = useRef({ screenId: createId(), actionId: createId(), cardKind });
  const heading = useRef<HTMLHeadingElement>(null), titleInput = useRef<HTMLTextAreaElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const key = reviewKey(draft), nextContext = JSON.stringify({ key, connected, stale, cardKind, chosen });
  const latest = useRef(nextContext);
  if (latest.current !== nextContext) epoch.current++;
  latest.current = nextContext;
  const locked = working || state.pending || state.unknown;
  const disabled = locked || stale || !connected || cardKind !== identity.current.cardKind;
  const changed = reviewKey(snapshot) !== key;
  const freshGap = chosen ? currentGap(draft, chosen) : null;
  const gapMissing = !freshGap;
  const kindName = cardKind === 'welcome' ? 'Welcome' : 'Finish';

  const dirty = !!(title || bodyError || customName || target || actionTitle !== defaultLabel ||
    style !== 'primary' || destination !== defaultDestination || JSON.stringify(body) !== JSON.stringify(emptyBody));
  function leave() {
    if (!isCurrentRender() || locked || busy.current) return;
    if (dirty) setDiscard(true);
    else onClose();
  }
  useEffect(() => {
    if (!dirty && !locked) return;
    const guard = (event: Event) => {
      event.preventDefault();
      if (!locked) setDiscard(true);
    };
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener('beforeunload', unload);
    };
  }, [dirty, locked]);

  useEffect(() => {
    alive.current = true;
    const update = () => {
      try { setBody(materializeDraftBody(local.fragment)); setBodyError(''); }
      catch { setBodyError('Keep Markdown within the body limits.'); }
    };
    local.fragment.observeDeep(update); update();
    return () => {
      alive.current = false; local.fragment.unobserveDeep(update);
      // StrictMode replays setup/cleanup before any user edit. Dispose after
      // that replay, while a real unmount still destroys the private resources.
      queueMicrotask(() => { if (!alive.current) { local.manager.destroy(); local.doc.destroy(); } });
    };
  }, [local]);
  useEffect(() => { if (!connected && !locked) setRevision(null); }, [connected, locked]);
  useEffect(() => {
    if (locked || reviewing) {
      scrollArea.current?.scrollTo({top:0});
      heading.current?.focus({preventScroll:true});
    }
  }, [locked, reviewing, state.unknown]);

  let resolved: ReturnType<typeof describeDemoGuideDestination> | null = null, destinationError = '';
  let input: DemoCardInput | null = null;
  try {
    const actionDestination = validateDemoGuideDestination(destination === 'screen' ? { type: 'screen', screenId: target }
      : destination === 'chapter' ? { type: 'chapter', chapterId: target }
      : destination === 'url' ? { type: 'url', url: target } : { type: destination });
    input = validateDemoCardInput({ cardKind, title, body, action: { title: actionTitle, accessibleText: accessible, style, destination: actionDestination } });
    const position = reviewing ? reviewed : chosen;
    if (position) {
      const proposed = structuredClone(snapshot), chapter = proposed.chapters.find(chapter => chapter.id === position.chapterId);
      const at = position.nextScreenId === null ? chapter?.screens.length : chapter?.screens.findIndex(screen => screen.id === position.nextScreenId);
      if (chapter && at !== undefined && at >= 0 && (chapter.screens[at - 1]?.id ?? null) === position.previousScreenId) {
        const card = initialDemoCard(identity.current.screenId, identity.current.actionId, input);
        chapter.screens.splice(at, 0, card);
        resolved = describeDemoGuideDestination(proposed, identity.current.actionId);
        // A draft can start with Welcome. The shared navigation validator still
        // blocks publication until another screen resolves this relative action.
        destinationError = resolved.route.issue === 'terminal-next' ? '' : resolved.error;
      }
    }
  } catch {
    if ((destination === 'screen' || destination === 'chapter') && !target) destinationError = 'Choose an available target.';
    else if (destination === 'url') {
      try { validateDemoGuideDestination({ type: 'url', url: target }); }
      catch { destinationError = 'Use an absolute HTTPS URL, or HTTP on localhost, without credentials.'; }
    }
  }
  function focusError(field: string) {
    if (!isCurrentRender()) return;
    const sequence = epoch.current;
    setReviewing(false);
    if (field === 'destination' || field === 'accessible') setSettings(true);
    requestAnimationFrame(() => {
      if (!alive.current || epoch.current !== sequence) return;
      const targetId = field === 'destination' ? destination === 'url' ? 'url' : destination === 'screen' || destination === 'chapter' ? 'target' : 'destination' : field;
      if (field === 'body') document.querySelector<HTMLElement>('#demo-card-body [role="textbox"]')?.focus();
      else document.getElementById(`demo-card-${targetId}`)?.focus();
    });
  }
  function clearError(field: string) {
    setErrors(previous => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }
  function validateFields() {
    const label = (value: string) => value.trim() && value.length <= 1000 && !value.includes('\0') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
    const next: Record<string, string> = {};
    if (!label(title)) next.title = 'Enter a card title using 1–1,000 valid characters.';
    if (!label(actionTitle)) next.action = 'Enter a button label using 1–1,000 valid characters.';
    if (customName.trim() && !label(accessible)) next.accessible = 'Enter an accessible name using 1–1,000 valid characters.';
    if (bodyError) next.body = bodyError;
    if (destinationError) next.destination = destinationError;
    if (!input && !Object.keys(next).length) next.body = 'Review the card body and action before continuing.';
    setErrors(next);
    if (Object.keys(next).length) {
      setReviewing(false);
      focusError(Object.keys(next)[0]!);
      return false;
    }
    return true;
  }
  async function prepare(refresh: boolean, add = false) {
    if (!isCurrentRender() || busy.current || disabled || !chosen || gapMissing || !validateFields()) return;
    if (add && (changed || state.conflict || !resolved || !input)) return;
    const candidate = { ...(refresh ? freshGap! : chosen) }, sequence = epoch.current;
    busy.current = true; setWorking(true); setRevision(null); setError('');
    try {
      const result = await onPrepare(candidate);
      if (!alive.current) return;
      if (sequence !== epoch.current || !connected || stale) throw Error('The Draft context changed. Review the current card position again.');
      const exact = validateDemoScreenPlacement(result.placement), actual = currentGap(result.draft, exact);
      if (!Number.isSafeInteger(result.revision) || result.revision < 1 || result.revision > 2147483646 || !sameGap(exact, candidate) || !actual || !sameGap(actual, exact))
        throw Error('The exact Chapter and insertion position could not be reviewed.');
      // The ordinary Add path still checks the exact gap and saved revision.
      // When another author changed the route, show the new preview first.
      if (add && input && reviewKey(result.draft) === key) {
        local.manager.stopCapturing();
        await onCreate(structuredClone(input), exact, result.revision);
        if (alive.current) { confirmed.current = true; onClose(); }
        return;
      }
      setSnapshot(structuredClone(result.draft)); setChosen(exact); setReviewed(exact); setRevision(result.revision); setReviewing(true); setChangingGap(false); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : 'Check the card position and try again.'); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  function submit() {
    if (!isCurrentRender() || busy.current || disabled || changed || state.conflict || revision === null || gapMissing || !validateFields() || !input || !resolved || destinationError) return;
    const frozenInput = structuredClone(input), gap = { ...reviewed }, sourceRevision = revision;
    busy.current = true; setWorking(true); setError(''); local.manager.stopCapturing();
    void onCreate(frozenInput, gap, sourceRevision).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : 'The card could not be added.'); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  function openGap() { if (!isCurrentRender() || disabled || busy.current) return; setChangingGap(value => !value); setReviewing(false); setRevision(null); }
  function chooseGap(value: DemoScreenPlacement | null) { if (!isCurrentRender() || disabled || busy.current) return; setChosen(value); setRevision(null); setReviewing(false); setError(''); onReview(); }
  const chosenChapter = draft.chapters.find(chapter => chapter.id === chapterChoice);
  const gapOptions = chosenChapter ? Array.from({ length: chosenChapter.screens.length + 1 }, (_, at) => ({ value: String(at), label: at === 0 ? 'At the start' : `After “${chosenChapter.screens[at - 1]!.title}”` })) : [];
  const chosenAt = chosen && chosen.chapterId === chapterChoice ? chosen.nextScreenId === null ? chosenChapter?.screens.length : chosenChapter?.screens.findIndex(screen => screen.id === chosen.nextScreenId) : null;
  const position = reviewing ? reviewed : chosen;
  const reviewedChapter = snapshot.chapters.find(chapter => chapter.id === position?.chapterId);
  const positionLabels = demoCardPositionLabels(reviewedChapter, position);
  const positionLabel = reviewing ? positionLabels.join(' · ') : positionLabels[0];
  const pendingNext = resolved?.route.issue === 'terminal-next';
  const showPreview = reviewing || state.unknown;
  const destinationLabel = pendingNext ? 'Add a screen after this card before publishing.'
    : resolved && !resolved.error ? resolved.target
    : demoCtaDestinationLabels[destination];

  return <Dialog open onOpenChange={open => { if (!open) leave(); }}>
    <DialogContent className="demo-dialog-anatomy demo-card-insert-dialog" initialFocus={titleInput} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : returnFocus ? returnFocus() : trigger.current?.isConnected ? trigger.current : document.getElementById('demo-selected-heading')}>
      <div className="demo-ordering-heading">
        <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? 'Card insertion not confirmed' : reviewing ? `Review ${kindName} card` : `Add ${kindName} card`}</DialogTitle>
        <DialogDescription className="sr-only">{state.unknown ? 'Check whether this card was added to your draft.' : 'Edit the title, optional description and button. Add saves this card to your draft.'}</DialogDescription>
      </div>
      <div className="demo-card-insert-scroll" ref={scrollArea}>
        <div className="demo-card-position">
          <MapPin size={16} aria-hidden="true" />
          <span>{reviewedChapter ? `${reviewedChapter.title} · ${positionLabel}` : 'Choose a position'}</span>
          {!state.unknown && <IconButton label="Change Chapter or position" density="compact" variant="neutral" disabled={disabled} aria-expanded={changingGap} onClick={openGap}><ChevronDown /></IconButton>}
        </div>
        {changingGap && !state.unknown && <div className="demo-card-gap-fields"><label>Destination Chapter<Select items={draft.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={chapterChoice} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && value) { setChapterChoice(value); chooseGap(null); } }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent></Select></label>
          <label>Insert position<Select items={gapOptions} value={chosenAt === null || chosenAt === undefined ? null : String(chosenAt)} disabled={disabled || !chosenChapter} onValueChange={value => { if (!isCurrentRender() || disabled || busy.current || value === null || !chosenChapter) return; const at = Number(value); chooseGap({ chapterId: chosenChapter.id, previousScreenId: chosenChapter.screens[at - 1]?.id ?? null, nextScreenId: chosenChapter.screens[at]?.id ?? null }); setSnapshot(structuredClone(draft)); }}><SelectTrigger><SelectValue placeholder="Choose an insertion position" /></SelectTrigger><SelectContent>{gapOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></label></div>}
        {showPreview && <section className="demo-card-local-preview" aria-label="Local card preview">
          <h2>{title}</h2><DocumentBodyRenderer body={body} />
          <span className={buttonVariants({variant:style === 'neutral' ? 'neutral' : 'default'})} aria-hidden="true">{actionTitle}</span>
        </section>}
        <div className="demo-card-fields" hidden={showPreview}>
          <div className="demo-card-title-field">
            <Field id="demo-card-title" label="Card title (required)" error={errors.title}><Textarea rows={1} id="demo-card-title" ref={titleInput} placeholder={cardKind === 'welcome' ? 'Welcome to your Demo' : 'You’re all done!'} required maxLength={1000} disabled={disabled} value={title} aria-invalid={!!errors.title} aria-describedby={errors.title ? 'demo-card-title-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) { setTitle(event.target.value.replace(/[\r\n]+/g, " ")); clearError('title'); } }} /></Field>
          </div>
          <div id="demo-card-body" role="group" aria-label="Card body" aria-describedby={errors.body || bodyError ? 'demo-card-body-error' : undefined}><DocumentBodyEditor fragment={local.fragment} awareness={null} blockId={identity.current.screenId} caretsEnabled={false} manager={local.manager} disabled={disabled} focusInitially={false} accessibleLabel={`${kindName} card body`} onBoundary={() => { if (isCurrentRender()) local.manager.stopCapturing(); }} onFocus={() => {}} onUndo={() => { if (isCurrentRender() && !disabled && !busy.current) local.manager.undo(); }} onRedo={() => { if (isCurrentRender() && !disabled && !busy.current) local.manager.redo(); }} />
      {(errors.body || bodyError) && <p id="demo-card-body-error" className="form-error" role="alert">{errors.body || bodyError}</p>}</div>
          <div className="demo-card-button-field" data-style={style}>
            <Field id="demo-card-action" label="Button label (required)" error={errors.action}>
              <div className="demo-card-button-input">
                <Input id="demo-card-action" required maxLength={1000} disabled={disabled} value={actionTitle} aria-invalid={!!errors.action} aria-describedby={errors.action ? 'demo-card-action-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) { setActionTitle(event.target.value); clearError('action'); } }} />
                <Pencil aria-hidden="true" size={15} />
              </div>
            </Field>
          </div>
        </div>
        <div className="demo-card-action-summary">
          {showPreview ? <strong>{resolved?.choice}</strong> :
            <IconButton label="Button settings" density="compact" variant="neutral" aria-expanded={settings}
              disabled={disabled} onClick={() => setSettings(value => !value)}><Settings2 /></IconButton>}
          <span>{destinationLabel}</span>
        </div>
        {showPreview && customName.trim() && <p>Screen reader label · {accessible}</p>}
        {!showPreview && settings && <div className="demo-card-settings">
          {cardKind === 'welcome' && <Field id="demo-card-destination" label="On click" error={errors.destination}>
      <Select items={Object.entries(demoCtaDestinationLabels).map(([value, label]) => ({ value, label }))} value={destination} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && (value === 'next' || value === 'screen' || value === 'chapter' || value === 'url' || value === 'finish')) { setDestination(value); setTarget(''); clearError('destination'); } }}><SelectTrigger id="demo-card-destination" aria-invalid={!!errors.destination} aria-describedby={errors.destination ? 'demo-card-destination-error' : undefined}><SelectValue placeholder="Choose a destination" /></SelectTrigger><SelectContent>{Object.entries(demoCtaDestinationLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
    </Field>}
    {(destination === 'screen' || destination === 'chapter') && <Field id="demo-card-target" label={destination === 'screen' ? 'Target Screen' : 'Target Chapter'} error={errors.destination}>
      <Select items={destination === 'screen' ? draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ value: screen.id, label: `${chapter.title} · ${screen.title}` }))) : draft.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={target} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current) { setTarget(value ?? ''); clearError('destination'); } }}><SelectTrigger id="demo-card-target" aria-invalid={!!errors.destination} aria-describedby={errors.destination ? "demo-card-target-error" : undefined}><SelectValue placeholder="Choose a target" /></SelectTrigger><SelectContent>{destination === 'screen' ? draft.chapters.flatMap(chapter => chapter.screens.map(screen => <SelectItem key={screen.id} value={screen.id}>{chapter.title} · {screen.title}</SelectItem>)) : draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}{!chapter.screens.length && ' · No Screens'}</SelectItem>)}</SelectContent></Select>
    </Field>}
    {destination === 'url' && <Field id="demo-card-url" label="External URL" error={errors.destination} help="Absolute HTTPS; HTTP on localhost is supported for testing."><Input id="demo-card-url" type="url" value={target} disabled={disabled} aria-invalid={!!errors.destination} aria-describedby={`demo-card-url-help${errors.destination ? ' demo-card-url-error' : ''}`} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) { setTarget(event.target.value); clearError('destination'); } }} /></Field>}
    <label>Button style<Select items={[{ value: 'primary', label: 'Primary' }, { value: 'neutral', label: 'Neutral' }]} value={style} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && (value === 'primary' || value === 'neutral')) setStyle(value); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
          <Field id="demo-card-accessible" label="Screen reader label" error={errors.accessible}><Input id="demo-card-accessible" placeholder={actionTitle} maxLength={1000} disabled={disabled} value={customName} aria-invalid={!!errors.accessible} aria-describedby={errors.accessible ? 'demo-card-accessible-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) { setCustomName(event.target.value); clearError('accessible'); } }} /></Field>
        </div>}
        {!state.unknown && (changed || state.conflict || gapMissing) && <div className="form-error" role="alert"><p>{gapMissing ? 'The Chapter or preceding Screen is unavailable. Choose a current Chapter and position.' : 'The Demo changed. Your text is here. Check where the card will go.'}</p>{!gapMissing && <Button variant="outline" disabled={disabled} onClick={() => void prepare(true)}>Review current position</Button>}</div>}
        {!state.unknown && stale && <p role="status">This proposal belongs to an earlier Draft. Check any unknown outcome before reopening the current Draft.</p>}
        {!state.unknown && !connected && <p role="status">Reconnect before reviewing or adding. Your local card is retained.</p>}
        {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-card-insert-actions">
        {state.unknown ? <Button disabled={state.pending} onClick={() => { if (isCurrentRender() && !state.pending) onCheck(); }}>
          {state.pending ? 'Checking…' : 'Check card outcome'}
        </Button> : <>
          <IconButton label={reviewing ? 'Back to fields' : 'Cancel'} variant="neutral" disabled={locked}
            onClick={() => { if (!isCurrentRender() || locked) return; if (reviewing) setReviewing(false); else leave(); }}>
            <ArrowLeft />
          </IconButton>
          {!reviewing && <IconButton label={`Review ${kindName} card`} variant="neutral" disabled={disabled || gapMissing || changed || state.conflict} onClick={() => void prepare(false)}><Eye /></IconButton>}
          <Button aria-label={working || state.pending ? 'Checking card…' : `Add ${kindName} card`}
            disabled={disabled || gapMissing || changed || state.conflict || (reviewing && (revision === null || !resolved || !!destinationError))}
            onClick={reviewing ? submit : () => void prepare(false, true)}>
            <Plus aria-hidden="true" />{working || state.pending ? 'Checking…' : 'Add'}
          </Button>
        </>}
      </div>
      {discard && <Dialog open onOpenChange={open => { if (!open) setDiscard(false); }}>
        <DialogContent>
          <DialogTitle>Discard this card?</DialogTitle>
          <DialogDescription>You haven’t added it to your Demo yet.</DialogDescription>
          <div className="demo-dialog-actions">
            <Button variant="neutral" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button disabled={locked} onClick={() => { if (isCurrentRender() && !locked && !busy.current) onClose(); }}>Discard changes</Button>
          </div>
        </DialogContent>
      </Dialog>}
    </DialogContent>
  </Dialog>;
}
