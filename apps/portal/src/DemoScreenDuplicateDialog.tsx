import { useEffect, useRef, useState } from 'react';
import { createId, demoNavigation, demoScreenPlacement, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { DemoScreenStage } from './DemoScreenStage';
import { DemoRetainedGuideReview } from './DemoRetainedGuideReview';
import { DemoNavigationIssues } from './DemoNavigationIssues';
import { currentDemoScreenDuplicationGap, demoScreenDuplicationGap, demoScreenDuplicationPreview, demoScreenDuplicationReviewKey, demoScreenDuplicationScreenName } from './demo-screen-duplication-review';
import type { StructureView } from './draft-structure-controller';
export type DemoScreenDuplicationReview = { draft: DemoDraft; screen: DemoScreen; placement: DemoScreenPlacement; revision: number };

export function DemoScreenDuplicateDialog({ projectId, draft, screenId, state, stale, connected, onPrepare, onDuplicate, onFailure, onCheck, onReview, onClose }: {
    projectId: string; draft: DemoDraft; screenId: string; state: StructureView; stale: boolean; connected: boolean;
    onPrepare: (screenId: string, placement: DemoScreenPlacement) => Promise<DemoScreenDuplicationReview>;
    onDuplicate: (review: DemoScreenDuplicationReview) => Promise<void>;
    onFailure: (reason: unknown) => Promise<boolean>;
    onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
    const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
    const [to, setTo] = useState<DemoScreenPlacement>(() => {
        const source = demoScreenPlacement(draft, screenId);
        return { chapterId: source.chapterId, previousScreenId: screenId, nextScreenId: source.nextScreenId };
    });
    const [revision, setRevision] = useState<number | null>(null), [working, setWorking] = useState(false), [preparing, setPreparing] = useState(false), [error, setError] = useState('');
    const [loadedKey, setLoadedKey] = useState<string | null>(null);
    const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
    const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
    const previewIds = useRef({ screen: createId(), guides: [] as string[] });
    const selected = snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId)!;
    const cardKind = 'cardKind' in selected ? selected.cardKind : null;
    const current = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId);
    const changed = demoScreenDuplicationReviewKey(snapshot, screenId) !== demoScreenDuplicationReviewKey(draft, screenId);
    const locked = working || state.pending || state.unknown, needsReview = changed || state.conflict;
    const candidate = currentDemoScreenDuplicationGap(draft, to), unavailable = !current || !candidate;
    const destination = snapshot.chapters.find(chapter => chapter.id === to.chapterId)!;
    const index = to.nextScreenId === null ? destination.screens.length : destination.screens.findIndex(screen => screen.id === to.nextScreenId);
    const options = Array.from({ length: destination.screens.length + 1 }, (_, i) => ({ value: String(i), label: `${i + 1} of ${destination.screens.length + 1} · ${i === 0 ? 'At the start' : `After ${demoScreenDuplicationScreenName(snapshot, destination.screens[i - 1]!.id)}`}` }));
    const sourceKey = JSON.stringify(selected), mediaReady = loadedKey === sourceKey;
    while (previewIds.current.guides.length < selected.overlays.length) previewIds.current.guides.push(createId());
    const preview = demoScreenDuplicationPreview(snapshot, screenId, to, previewIds.current.screen, previewIds.current.guides.slice(0, selected.overlays.length));
    const before = demoNavigation(snapshot), after = demoNavigation(preview);
    const copy = preview.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === previewIds.current.screen)!;
    const copiedNext = copy.overlays.flatMap(guide => (guide.type === 'guide' || guide.type === 'cta') && guide.destination.type === 'next'
        ? [{ id: guide.id, title: guide.title, targetScreenId: after.next.find(next => next.overlayId === guide.id)!.targetScreenId }] : []);
    const nextChanges = before.next.flatMap(previous => {
        const target = after.next.find(next => next.overlayId === previous.overlayId)!.targetScreenId;
        return target === previous.targetScreenId ? [] : [{ ...previous, afterScreenId: target }];
    });
    const name = (value: DemoDraft, id: string | null) => `${demoScreenDuplicationScreenName(value, id)}${id === previewIds.current.screen ? ' (new copy)' : ''}`;
    function describeGap(value: DemoDraft, placement: DemoScreenPlacement, label: string) {
        const chapter = value.chapters.find(chapter => chapter.id === placement.chapterId);
        return <div className="demo-reviewed-gap"><strong>{label}</strong><p>{chapter?.title ?? 'Unavailable Chapter'}</p>
            <p>{placement.previousScreenId ? `After ${name(value, placement.previousScreenId)}` : 'At the Chapter start'}{placement.nextScreenId ? ` · Before ${name(value, placement.nextScreenId)}` : ' · At the Chapter end'}</p></div>;
    }
    function describeSource(value: DemoDraft, screen: DemoScreen, label: string, trackReady: boolean) {
        const key = JSON.stringify(screen);
        return <div className="demo-reviewed-gap demo-deletion-snapshot"><strong>{label}</strong><h3 className="demo-guide-body">{screen.title}</h3>
            <div className="demo-deletion-media"><DemoScreenStage projectId={projectId} screen={screen} resetKey={key} onFailure={onFailure}
                onReady={trackReady ? (_id, ready) => setLoadedKey(previous => ready ? key : previous === key ? null : previous) : undefined} />
                {!("cardKind" in screen) && <div><p>Same original image · {screen.width} × {screen.height} · Fit: contain</p><p><strong>Screenshot description:</strong> <span className="demo-guide-body">{screen.altText}</span></p></div>}</div>
            {screen.overlays.length ? <><strong>{screen.overlays.length} visible {screen.overlays.length === 1 ? 'Overlay' : 'Overlays'}, copied in order</strong>
                <ol>{screen.overlays.map(guide => <li key={guide.id}><DemoRetainedGuideReview draft={value} guide={guide} cardAction={"cardKind" in screen} /></li>)}</ol></> : <p>No visible Overlays to copy. The new Screen will contain the screenshot only.</p>}
        </div>;
    }
    async function prepare(refresh: boolean) {
        if (busy.current || state.pending || state.unknown || stale || !connected || (refresh && unavailable)) return;
        busy.current = true; setWorking(true); setPreparing(true); setError('');
        try {
            const result = await onPrepare(screenId, { ...(refresh ? candidate! : to) });
            if (!alive.current) return;
            setSnapshot(structuredClone(result.draft)); setTo({ ...result.placement }); setRevision(result.revision); onReview();
        } catch (reason) { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The source and position could not be reviewed.'); } }
        finally { busy.current = false; if (alive.current) { setWorking(false); setPreparing(false); } }
    }
    useEffect(() => { alive.current = true; void prepare(false); return () => { alive.current = false; }; }, []);
    useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
    useEffect(() => { if (!connected && !locked) setRevision(null); }, [connected, locked]);
    function submit() {
        if (busy.current || locked || stale || !connected || needsReview || revision === null || unavailable || !mediaReady) return;
        busy.current = true; setWorking(true); setError('');
        void onDuplicate({ draft: structuredClone(snapshot), screen: structuredClone(selected), placement: { ...to }, revision }).then(() => {
            if (alive.current) { confirmed.current = true; onClose(); }
        }).catch(reason => { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The Screen could not be duplicated.'); } })
            .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
    }
    function choose(placement: DemoScreenPlacement) { setTo(placement); setRevision(null); setError(''); onReview(); }
    return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
        <DialogContent className="demo-screen-move-dialog demo-screen-delete-dialog demo-lifecycle-dialog" initialFocus={heading} showCloseButton={!locked}
            finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById('demo-selected-heading')}>
            <div className="demo-lifecycle-header">
              <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? 'Copy not confirmed' : needsReview ? 'Source or position changed' : cardKind?`Duplicate ${cardKind === 'welcome' ? 'Welcome' : 'Finish'} card?`:'Duplicate Screen?'}</DialogTitle>
              <DialogDescription>{state.unknown ? 'The retained proposal may already be saved. Check its exact outcome before continuing.' : cardKind?'Copy this card and its owned action into a reviewed Chapter position.':'Copy this Screen and its visible Overlays into a reviewed Chapter position.'}</DialogDescription>
            </div>
            <div className="demo-lifecycle-scroll">
            <div className="demo-move-positions">{describeGap(snapshot, to, 'Reviewed destination')}{!locked && needsReview && candidate && describeGap(draft, candidate, 'Current position for fresh review')}</div>
            <div className="demo-move-controls"><label>Destination Chapter<Select value={to.chapterId} items={snapshot.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))}
                disabled={locked || stale || needsReview || !connected} onValueChange={id => { if (id) choose(demoScreenDuplicationGap(snapshot, id, 0)); }}>
                <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{snapshot.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent>
            </Select></label><label>Insert position<Select value={String(index)} items={options} disabled={locked || stale || needsReview || !connected}
                onValueChange={value => { if (value !== null) choose(demoScreenDuplicationGap(snapshot, to.chapterId, Number(value))); }}>
                <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select></label></div>
            <div className={`demo-deletion-snapshots${!locked && needsReview && current ? ' demo-deletion-comparing' : ''}`}>
                {describeSource(snapshot, selected, state.unknown ? 'Frozen source to copy' : 'Originally reviewed source', true)}
                {!locked && needsReview && current && describeSource(draft, current, 'Current source for fresh review', false)}
            </div>
            <div className="demo-reviewed-gap"><strong>Navigation after duplication</strong>
                {nextChanges.length ? <ul>{nextChanges.map(change => <li key={change.overlayId}>{name(snapshot, change.screenId)} · Overlay “{snapshot.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from {name(snapshot, change.targetScreenId)} to {name(preview, change.afterScreenId)}.</li>)}</ul> : <p>Existing navigation actions keep their resolved Next targets.</p>}
                {copiedNext.map(guide => <p key={guide.id}>Copied Overlay “{guide.title}”: Next resolves to {name(preview, guide.targetScreenId)}.</p>)}
                <p>{before.startScreenId === after.startScreenId ? `Demo start stays ${name(snapshot, before.startScreenId)}.` : `Demo start changes from ${name(snapshot, before.startScreenId)} to ${name(preview, after.startScreenId)}.`}</p>
                <DemoNavigationIssues draft={preview} issues={after.issues} />
            </div>
            <p>{cardKind?"The source stays in order. The copy keeps its exact title, rich body and owned button labels, style and action in independent records.":"The source stays in order. The copy keeps its exact title and visible Overlay names, text, geometry, appearance and actions. Independently hidden Overlays are excluded."}</p>
            <p>{cardKind?"This card uses no image. Explicit self-Screen actions point to the copy.":"The copy shares the same immutable original image; no new file is created. Explicit self-Screen links point to the copy."} Other explicit destinations, inbound source links and Publications stay unchanged.</p>
            {!locked && unavailable && <p className="form-error" role="alert">The source, destination Chapter or position anchor is unavailable. Cancel and choose again.</p>}
            {!locked && !unavailable && (needsReview || revision === null) && <div className="demo-move-stale-review"><p>{needsReview ? 'Your original source and position remain above. Review the current source and position before confirming.' : 'Review the full source and this adjacent position before duplicating.'}</p>
                <Button variant="neutral" disabled={stale || !connected} onClick={() => void prepare(needsReview)}>Review current source and position</Button></div>}
            {!connected && <p role="status">Reconnect before reviewing or duplicating. Any unknown outcome keeps its exact Check recovery.</p>}
            {!mediaReady && !locked && <p role="status">{cardKind?"Waiting for the full card preview before duplicating.":"The original screenshot is not ready. Use its Retry action above; duplication needs an available image."}</p>}
            {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
            {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
            </div>
            <div className="demo-dialog-actions demo-lifecycle-actions">
                {state.unknown && <Button className="demo-lifecycle-check" disabled={state.pending} onClick={onCheck}>Check duplication status</Button>}
              <Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
                <Button disabled={locked || stale || !connected || needsReview || revision === null || unavailable || !mediaReady} onClick={submit}>{preparing ? 'Reviewing source…' : state.unknown ? state.pending ? 'Checking duplication…' : cardKind?'Duplicate card':'Duplicate Screen' : state.pending || working ? cardKind?'Duplicating card…':'Duplicating Screen…' : cardKind?'Duplicate card':'Duplicate Screen'}</Button></div>
        </DialogContent>
    </Dialog>;
}
