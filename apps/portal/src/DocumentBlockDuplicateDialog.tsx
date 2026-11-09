import './document-option-dialog.css';
import { ArrowLeft, RefreshCw, CopyPlus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { useEffect, useRef, useState } from 'react';
import { documentBlockPlacement, type DocumentBlock, type DocumentBlockPlacement, type DocumentDraft } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { documentBlockName } from './document-block-name';
import { DocumentBlockDuplicationSnapshot } from './DocumentBlockDuplicationSnapshot';
import { currentDocumentBlockDuplicationGap, documentBlockDuplicationGap, documentBlockDuplicationReviewKey, documentBlockKindName, type DocumentBlockDuplicationReview } from './document-block-duplication-review';
import type { StructureView } from './draft-structure-controller';
import './document-block-duplicate.css';

export function DocumentBlockDuplicateDialog({ projectId, draft, initialDraft = draft, blockId, kind, state, stale, connected, trigger, onPrepare, onDuplicate, onCheck, onReview, onMediaFailure, onDone, onClose }: {
  projectId: string; draft: DocumentDraft; initialDraft?: DocumentDraft; blockId: string; kind: DocumentBlock['type']; state: StructureView;
  stale: boolean; connected: boolean; trigger: HTMLElement | null;
  onPrepare: (placement: DocumentBlockPlacement) => Promise<DocumentBlockDuplicationReview>;
  onDuplicate: (review: DocumentBlockDuplicationReview) => Promise<string>;
  onCheck: () => void; onReview: () => void; onMediaFailure: () => void; onDone: (id: string) => void; onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => structuredClone(initialDraft));
  const [to, setTo] = useState<DocumentBlockPlacement>(() => { const source = documentBlockPlacement(initialDraft, blockId); return { sectionId: source.sectionId, previousBlockId: blockId, nextBlockId: source.nextBlockId }; });
  const [revision, setRevision] = useState<number | null>(null), [working, setWorking] = useState(false), [preparing, setPreparing] = useState(false), [error, setError] = useState('');
  const [loadedKey, setLoadedKey] = useState<string | null>(null), [confirmedId, setConfirmedId] = useState<string | null>(null);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false), heading = useRef<HTMLHeadingElement>(null);
  const source = snapshot.sections.flatMap(section => section.blocks).find(block => block.id === blockId)!;
  const current = draft.sections.flatMap(section => section.blocks).find(block => block.id === blockId);
  const copy = confirmedId ? draft.sections.flatMap(section => section.blocks).find(block => block.id === confirmedId) : null;
  const changed = documentBlockDuplicationReviewKey(snapshot, blockId) !== documentBlockDuplicationReviewKey(draft, blockId);
  const candidate = currentDocumentBlockDuplicationGap(draft, to), missing = !current || current.type !== kind || !candidate;
  const locked = working || state.pending || state.unknown, needsReview = changed || state.conflict;
  const destination = snapshot.sections.find(section => section.id === to.sectionId)!;
  const index = to.nextBlockId === null ? destination.blocks.length : destination.blocks.findIndex(block => block.id === to.nextBlockId);
  const options = Array.from({ length: destination.blocks.length + 1 }, (_, i) => ({ value: String(i), label: `${i + 1} of ${destination.blocks.length + 1} · ${i === 0 ? 'At the start' : `After ${documentBlockName(destination.blocks[i - 1]!)}`}` }));
  const name = documentBlockKindName(kind), sourceKey = JSON.stringify(source), mediaReady = loadedKey === sourceKey;
  function gap(value: DocumentDraft, placement: DocumentBlockPlacement, label: string) {
    const section = value.sections.find(section => section.id === placement.sectionId);
    const previous = section?.blocks.find(block => block.id === placement.previousBlockId), next = section?.blocks.find(block => block.id === placement.nextBlockId);
    return <div className="document-block-duplicate-gap"><strong>{label}</strong><p>{section?.title ?? 'Unavailable Section'}</p>
      <p>{previous ? `After ${documentBlockName(previous)}` : 'At the Section start'}</p><p>{next ? `Before ${documentBlockName(next)}` : 'At the Section end'}</p></div>;
  }
  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale || !connected || (refresh && missing)) return;
    busy.current = true; setWorking(true); setPreparing(true); setError('');
    try {
      const result = await onPrepare({ ...(refresh ? candidate! : to) });
      if (!alive.current) return;
      setSnapshot(structuredClone(result.draft)); setTo({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The source and position could not be reviewed.'); } }
    finally { busy.current = false; if (alive.current) { setWorking(false); setPreparing(false); } }
  }
  useEffect(() => { alive.current = true; void prepare(false); return () => { alive.current = false; }; }, []);
  useEffect(() => { if (locked || confirmedId) heading.current?.focus(); }, [locked, confirmedId]);
  useEffect(() => { if (!connected && !locked) setRevision(null); }, [connected, locked]);
  function choose(placement: DocumentBlockPlacement) {
    if (busy.current || locked || stale || needsReview || !connected || confirmedId) return;
    setTo(placement); setRevision(null); setError(''); onReview();
  }
  function close() {
    if (busy.current || locked) return;
    if (confirmedId) onDone(confirmedId); else onClose();
  }
  function submit() {
    if (busy.current || locked || stale || !connected || needsReview || missing || revision === null || !mediaReady) return;
    busy.current = true; setWorking(true); setError('');
    void onDuplicate(structuredClone({ draft: snapshot, block: source, placement: to, revision })).then(id => {
      if (alive.current) { confirmed.current = true; setConfirmedId(id); }
    }).catch(reason => { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The block could not be duplicated.'); } })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="document-block-duplicate-dialog document-option-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected && trigger.getClientRects().length ? trigger : document.getElementById('draft-selected-heading')}>
      <header className="document-option-header"><DialogTitle ref={heading} tabIndex={-1}>{confirmedId ? `${name} duplicated` : state.unknown ? 'Duplicate result unconfirmed' : needsReview ? `Review changed ${name} and position` : preparing ? `Reviewing ${name}…` : locked ? `Duplicating ${name}…` : `Duplicate ${name}?`}</DialogTitle>
      <DialogDescription>{confirmedId ? 'The copy is saved. The source and new block can be edited independently.' : state.unknown ? 'This block may already have been copied. Check this attempt before duplicating again or leaving.' : 'Copy the exact reviewed content into a named Section position.'}</DialogDescription>
      </header>
      <div className="document-option-body">
      <div className="document-block-duplicate-columns"><section><h3>{confirmedId ? 'Original source' : state.unknown ? 'Frozen source to copy' : 'Reviewed source'}</h3>
        <DocumentBlockDuplicationSnapshot key={`source:${sourceKey}`} block={source} projectId={projectId} onMediaFailure={onMediaFailure}
          disabled={locked} onReady={ready => setLoadedKey(previous => ready ? sourceKey : previous === sourceKey ? null : previous)} />
      </section><section>
        {confirmedId ? <><h3>New {name}</h3>{copy ? <DocumentBlockDuplicationSnapshot key={`copy:${JSON.stringify(copy)}`} block={copy} projectId={projectId} onMediaFailure={onMediaFailure} /> : <p>The copy was confirmed but is no longer visible in the current Draft.</p>}{gap(snapshot, to, 'Saved destination')}</>
          : <><h3>Destination</h3><div className="document-block-duplicate-controls">
            <label>Target Section<Select value={to.sectionId} items={snapshot.sections.map(section => ({ value: section.id, label: section.title }))}
              disabled={locked || stale || needsReview || !connected} onValueChange={id => { if (id) choose(documentBlockDuplicationGap(snapshot, id, 0)); }}>
              <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{snapshot.sections.map(section => <SelectItem key={section.id} value={section.id}>{section.title}</SelectItem>)}</SelectContent>
            </Select></label><label>Exact position<Select value={String(index)} items={options} disabled={locked || stale || needsReview || !connected}
              onValueChange={value => { if (value !== null) choose(documentBlockDuplicationGap(snapshot, to.sectionId, Number(value))); }}>
              <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select></label></div>{gap(snapshot, to, 'Reviewed gap')}
            {!locked && needsReview && current?.type === kind && <><h3>Current source for fresh review</h3><DocumentBlockDuplicationSnapshot key={`current:${JSON.stringify(current)}`} block={current} projectId={projectId} onMediaFailure={onMediaFailure} />{candidate && gap(draft, candidate, 'Current gap for fresh review')}</>}
          </>}
      </section></div>
      <p>{confirmedId ? 'Your Undo can hide this retained copy and Redo can restore the same block.' : 'The copy retains the title, rich content, source, image description, Crop and ordered marks that this block supports. It uses the same protected Project image, with independent edits and marks.'}</p>
      {state.unknown && <p role="status">Duplication and dismissal are paused until this attempt’s status is confirmed.</p>}
      {!confirmedId && !locked && missing && <p className="form-error" role="alert">The source, destination Section or anchor is unavailable. Cancel and choose again.</p>}
      {!confirmedId && !locked && !missing && (needsReview || revision === null) && <div><p>{needsReview ? 'The source or order changed. Review the current full source and exact gap before confirming.' : 'Review this source and position before duplicating.'}</p>
        <Button variant="neutral" disabled={stale || !connected} onClick={() => void prepare(needsReview)}>Review current source and gap</Button></div>}
      {!connected && <p role="status">Reconnect before reviewing or duplicating. An unknown outcome keeps its exact status check.</p>}
      {!confirmedId && !mediaReady && !locked && <p role="status">Wait for the image preview or use Retry image before duplicating.</p>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve an unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <div className="document-dialog-actions document-option-footer">
        {confirmedId ? <IconButton disabled={locked} onClick={close} label={"Done · Return to editor"}><ArrowLeft aria-hidden="true" /></IconButton> : <>
          <IconButton variant="neutral" disabled={locked} onClick={close} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || stale || !connected || needsReview || missing || revision === null || !mediaReady} onClick={submit} label={preparing ? 'Reviewing source…' : state.pending && state.unknown ? 'Checking duplication…' : locked && !state.unknown ? `Duplicating ${name}…` : `Duplicate ${name}`}><CopyPlus aria-hidden="true" /></IconButton>
          {state.unknown && <IconButton disabled={state.pending} onClick={onCheck} label={"Check duplication status"}><RefreshCw aria-hidden="true" /></IconButton>}
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
