import { useEffect, useRef, useState } from 'react';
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
import { Input } from '@ossie/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { DocumentBodyEditor } from './DocumentBodyEditor';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { describeDemoGuideDestination, demoDestinationLabels } from './demo-guide-destination-description';
import type { StructureView } from './draft-structure-controller';
import './demo-card-insert-dialog.css';

const reviewKey = (draft: DemoDraft) => JSON.stringify(draft.chapters);
const sameGap = (a: DemoScreenPlacement, b: DemoScreenPlacement) => a.chapterId === b.chapterId && a.previousScreenId === b.previousScreenId && a.nextScreenId === b.nextScreenId;
const emptyBody: DraftBody = { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
function currentGap(draft: DemoDraft, placement: DemoScreenPlacement): DemoScreenPlacement | null {
  const chapter = draft.chapters.find(chapter => chapter.id === placement.chapterId);
  if (!chapter) return null;
  const at = placement.previousScreenId === null ? 0 : chapter.screens.findIndex(screen => screen.id === placement.previousScreenId) + 1;
  if (placement.previousScreenId !== null && at === 0) return null;
  return { chapterId: chapter.id, previousScreenId: chapter.screens[at - 1]?.id ?? null, nextScreenId: chapter.screens[at]?.id ?? null };
}

/** Card text lives in a detached document until one explicitly reviewed creation. */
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
    fragment.insert(0, [new Y.XmlElement('paragraph')]);
    const manager = new Y.UndoManager(fragment);
    // ProseMirror applies authored body transactions with this origin.
    manager.addTrackedOrigin(ySyncPluginKey);
    return { doc, fragment, manager };
  });
  const [body, setBody] = useState<DraftBody>(emptyBody), [bodyError, setBodyError] = useState('');
  const [title, setTitle] = useState(''), [actionTitle, setActionTitle] = useState(''), [accessible, setAccessible] = useState('');
  const [style, setStyle] = useState<'primary' | 'neutral'>('primary');
  const [destination, setDestination] = useState<DemoGuideDestination['type'] | null>(cardKind === 'finish' ? 'finish' : null);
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
  const heading = useRef<HTMLHeadingElement>(null), titleInput = useRef<HTMLInputElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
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

  useEffect(() => {
    alive.current = true;
    const update = () => {
      try { setBody(materializeDraftBody(local.fragment)); setBodyError(''); }
      catch { setBodyError('Use supported paragraphs, headings, lists and links within the body limits.'); }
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
  }, [locked, reviewing]);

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
        destinationError = resolved.error;
      }
    }
  } catch {
    if (destination === null) destinationError = 'Choose an explicit destination for this Welcome card.';
    else if ((destination === 'screen' || destination === 'chapter') && !target) destinationError = 'Choose an available target.';
    else if (destination === 'url') {
      try { validateDemoGuideDestination({ type: 'url', url: target }); }
      catch { destinationError = 'Use an absolute HTTPS URL, or HTTP on localhost, without credentials.'; }
    }
  }
  function focusError(field: string) {
    if (!isCurrentRender()) return;
    const sequence = epoch.current;
    setReviewing(false);
    requestAnimationFrame(() => {
      if (!alive.current || epoch.current !== sequence) return;
      const targetId = field === 'destination' ? destination === 'url' ? 'url' : destination === 'screen' || destination === 'chapter' ? 'target' : 'destination' : field;
      if (field === 'body') document.querySelector<HTMLElement>('#demo-card-body [role="textbox"]')?.focus();
      else document.getElementById(`demo-card-${targetId}`)?.focus();
    });
  }
  function validateFields() {
    const label = (value: string) => value.trim() && value.length <= 1000 && !value.includes('\0') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
    const next: Record<string, string> = {};
    if (!label(title)) next.title = 'Enter a card title using 1–1,000 valid characters.';
    if (!label(actionTitle)) next.action = 'Enter a button label using 1–1,000 valid characters.';
    if (!label(accessible)) next.accessible = 'Enter an accessible name using 1–1,000 valid characters.';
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
  async function prepare(refresh: boolean) {
    if (!isCurrentRender() || busy.current || disabled || !chosen || gapMissing || !validateFields()) return;
    const candidate = { ...(refresh ? freshGap! : chosen) }, sequence = epoch.current;
    busy.current = true; setWorking(true); setRevision(null); setError('');
    try {
      const result = await onPrepare(candidate);
      if (!alive.current) return;
      if (sequence !== epoch.current || !connected || stale) throw Error('The Draft context changed. Review the current card position again.');
      const exact = validateDemoScreenPlacement(result.placement), actual = currentGap(result.draft, exact);
      if (!Number.isSafeInteger(result.revision) || result.revision < 1 || result.revision > 2147483646 || !sameGap(exact, candidate) || !actual || !sameGap(actual, exact))
        throw Error('The exact Chapter and insertion position could not be reviewed.');
      setSnapshot(structuredClone(result.draft)); setChosen(exact); setReviewed(exact); setRevision(result.revision); setReviewing(true); setChangingGap(false); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : 'The card position could not be reviewed.'); }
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
  const previous = reviewedChapter?.screens.find(screen => screen.id === position?.previousScreenId), following = reviewedChapter?.screens.find(screen => screen.id === position?.nextScreenId);
  const fields = <div className="demo-card-fields">
    <Field id="demo-card-title" label="Card title (required)" error={errors.title}><Input id="demo-card-title" ref={titleInput} required maxLength={1000} disabled={disabled} value={title} aria-invalid={!!errors.title} aria-describedby={errors.title ? 'demo-card-title-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) setTitle(event.target.value); }} /></Field>
    <div id="demo-card-body" role="group" aria-label="Card body" aria-describedby={errors.body || bodyError ? 'demo-card-body-error' : undefined}><DocumentBodyEditor fragment={local.fragment} awareness={null} blockId={identity.current.screenId} caretsEnabled={false} manager={local.manager} disabled={disabled} focusInitially={false} accessibleLabel={`${kindName} card body`} helpText="Paragraphs, headings, lists and links. This body stays local until you add the card." onBoundary={() => { if (isCurrentRender()) local.manager.stopCapturing(); }} onFocus={() => {}} onUndo={() => { if (isCurrentRender() && !disabled && !busy.current) local.manager.undo(); }} onRedo={() => { if (isCurrentRender() && !disabled && !busy.current) local.manager.redo(); }} />
      {(errors.body || bodyError) && <p id="demo-card-body-error" className="form-error" role="alert">{errors.body || bodyError}</p>}</div>
    <Field id="demo-card-action" label="Button label (required)" error={errors.action}><Input id="demo-card-action" required maxLength={1000} disabled={disabled} value={actionTitle} aria-invalid={!!errors.action} aria-describedby={errors.action ? 'demo-card-action-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) setActionTitle(event.target.value); }} /></Field>
    <Field id="demo-card-accessible" label="Accessible name (required)" error={errors.accessible}><Input id="demo-card-accessible" required maxLength={1000} disabled={disabled} value={accessible} aria-invalid={!!errors.accessible} aria-describedby={errors.accessible ? 'demo-card-accessible-error' : undefined} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) setAccessible(event.target.value); }} /></Field>
    {cardKind === 'finish' ? <div className="demo-reviewed-gap"><strong>Explicit Finish action</strong><p>The viewer must activate this button to complete the Demo. Arriving at this card does not complete it.</p></div> : <Field id="demo-card-destination" label="Destination" error={errors.destination}>
      <Select items={Object.entries(demoDestinationLabels).map(([value, label]) => ({ value, label }))} value={destination} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && (value === 'next' || value === 'screen' || value === 'chapter' || value === 'url' || value === 'finish')) { setDestination(value); setTarget(''); } }}><SelectTrigger id="demo-card-destination" aria-invalid={!!errors.destination} aria-describedby={errors.destination ? 'demo-card-destination-error' : undefined}><SelectValue placeholder="Choose a destination" /></SelectTrigger><SelectContent>{Object.entries(demoDestinationLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
    </Field>}
    {(destination === 'screen' || destination === 'chapter') && <Field id="demo-card-target" label={destination === 'screen' ? 'Target Screen' : 'Target Chapter'} error={errors.destination}>
      <Select items={destination === 'screen' ? draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ value: screen.id, label: `${chapter.title} · ${screen.title}` }))) : draft.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={target} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current) setTarget(value ?? ''); }}><SelectTrigger id="demo-card-target" aria-invalid={!!errors.destination} aria-describedby={errors.destination ? "demo-card-target-error" : undefined}><SelectValue placeholder="Choose a target" /></SelectTrigger><SelectContent>{destination === 'screen' ? draft.chapters.flatMap(chapter => chapter.screens.map(screen => <SelectItem key={screen.id} value={screen.id}>{chapter.title} · {screen.title}</SelectItem>)) : draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}{!chapter.screens.length && ' · No Screens'}</SelectItem>)}</SelectContent></Select>
    </Field>}
    {destination === 'url' && <Field id="demo-card-url" label="External URL" error={errors.destination} help="Absolute HTTPS; HTTP on localhost is supported for testing."><Input id="demo-card-url" type="url" value={target} disabled={disabled} aria-invalid={!!errors.destination} aria-describedby={`demo-card-url-help${errors.destination ? ' demo-card-url-error' : ''}`} onChange={event => { if (isCurrentRender() && !disabled && !busy.current) setTarget(event.target.value); }} /></Field>}
    <Button className="demo-card-gap-fields-action" variant="neutral" disabled={disabled} onClick={openGap}>Change Chapter or position</Button>
    <label>Button style<Select items={[{ value: 'primary', label: 'Primary' }, { value: 'neutral', label: 'Neutral' }]} value={style} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && (value === 'primary' || value === 'neutral')) setStyle(value); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
  </div>;
  return <Dialog open onOpenChange={open => { if (isCurrentRender() && !open && !locked && !busy.current) onClose(); }}>
    <DialogContent className={`demo-card-insert-dialog${reviewing ? ' demo-card-reviewing' : ''}`} initialFocus={heading} showCloseButton={!locked} finalFocus={() => confirmed.current ? false : returnFocus ? returnFocus() : trigger.current?.isConnected ? trigger.current : document.getElementById('demo-selected-heading')}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? 'Card insertion not confirmed' : reviewing ? `Review ${kindName} card` : `Add ${kindName} card`}</DialogTitle><DialogDescription>Local proposal. Review the content, named position and action before adding.</DialogDescription></div>
      <div className="demo-card-insert-scroll" ref={scrollArea}>
        {Object.keys(errors).length > 1 && <div className="form-error" role="alert"><strong>Review these fields</strong><ul>{Object.entries(errors).map(([field, message]) => <li key={field}><a href={`#demo-card-${field}`} onClick={event => { event.preventDefault(); focusError(field); }}>{message}</a></li>)}</ul></div>}
        <div className="demo-card-insert-layout">{fields}<div className="demo-card-review">
          <div className="demo-reviewed-gap"><strong>{reviewing ? 'Reviewed' : 'Proposed'} Screen position</strong><p>{reviewedChapter?.title ?? 'Choose a Chapter'}</p><p>{previous ? `After “${previous.title}”` : 'At the start of the Chapter'}</p><p>{following ? `Before “${following.title}”` : 'At the end of the Chapter'}</p>
            {position && snapshot.chapters[0]?.id === position.chapterId && position.previousScreenId === null && <small>This card will be the first Screen and start the Demo.</small>}</div>
          <section className="demo-card-local-preview" aria-label="Local card preview"><h2>{title || `${kindName} card title`}</h2><DocumentBodyRenderer body={body} /><span className={`demo-card-action-preview ${buttonVariants({variant:style === 'neutral' ? 'neutral' : 'default'})}`} aria-hidden="true">{actionTitle || 'Button label'}</span></section>
          <div className="demo-reviewed-gap" role="status"><strong>{reviewing ? 'Reviewed' : 'Proposed'} destination</strong><p>{resolved ? `${resolved.choice} → ${resolved.target}` : 'Complete the fields and choose the action to preview its destination.'}</p>{destinationError && (reviewing || errors.destination) && <p className="form-error">{destinationError}</p>}<small>The viewer activates the button. There is no automatic advance.</small></div>
          <p><strong>Accessible name:</strong> {accessible || 'Enter the name readers will hear.'}</p>
          <Button variant="outline" disabled={disabled} onClick={openGap}>Change Chapter or position</Button>
        </div></div>
        {changingGap && <div className="demo-card-gap-fields"><label>Destination Chapter<Select items={draft.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={chapterChoice} disabled={disabled} onValueChange={value => { if (isCurrentRender() && !disabled && !busy.current && value) { setChapterChoice(value); chooseGap(null); } }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent></Select></label>
          <label>Insert position<Select items={gapOptions} value={chosenAt === null || chosenAt === undefined ? null : String(chosenAt)} disabled={disabled || !chosenChapter} onValueChange={value => { if (!isCurrentRender() || disabled || busy.current || value === null || !chosenChapter) return; const at = Number(value); chooseGap({ chapterId: chosenChapter.id, previousScreenId: chosenChapter.screens[at - 1]?.id ?? null, nextScreenId: chosenChapter.screens[at]?.id ?? null }); setSnapshot(structuredClone(draft)); }}><SelectTrigger><SelectValue placeholder="Choose an insertion position" /></SelectTrigger><SelectContent>{gapOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></label></div>}
        {(changed || state.conflict || gapMissing) && <div className="form-error" role="alert"><p>{gapMissing ? 'The Chapter or preceding Screen is unavailable. Choose a current Chapter and position.' : 'The Draft changed. Your card text is retained; explicitly review the current position and destination.'}</p>{!gapMissing && <Button variant="outline" disabled={disabled} onClick={() => void prepare(true)}>Review current position</Button>}</div>}
        {stale && <p role="status">This proposal belongs to an earlier Draft. Check any unknown outcome before reopening the current Draft.</p>}
        {!connected && <p role="status">Reconnect before reviewing or adding. Your local card is retained.</p>}
        <p>This card has no screenshot. Existing Screens, destinations and Publications stay unchanged.</p>
        {state.unknown && <><p role="status">Editing is paused. Check this exact attempt before adding another card.</p><Button disabled={state.pending} variant="neutral" onClick={() => { if (isCurrentRender() && !state.pending) onCheck(); }}>Check card outcome</Button></>}
        {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-card-insert-actions"><Button variant="outline" disabled={locked} onClick={() => { if (!isCurrentRender() || locked) return; if (reviewing && !state.unknown) setReviewing(false); else onClose(); }}>{reviewing && !state.unknown ? 'Back to fields' : 'Cancel'}</Button><Button disabled={disabled || gapMissing || (reviewing && (changed || state.conflict || revision === null || !resolved || !!destinationError))} onClick={reviewing ? submit : () => void prepare(false)}>{working || state.pending ? reviewing ? 'Adding card…' : 'Reviewing position…' : reviewing ? `Add ${kindName} card` : `Review ${kindName} card`}</Button></div>
    </DialogContent>
  </Dialog>;
}
