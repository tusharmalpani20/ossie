import "./demo-dialog-anatomy.css";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { useEffect, useRef, useState } from 'react';
import { demoScreenPlacement, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from '@ossie/shared';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { DuplicateActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { Button } from '@ossie/ui/components/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { currentDemoScreenDuplicationGap, demoScreenDuplicationGap, demoScreenDuplicationReviewKey } from './demo-screen-duplication-review';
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
    const [loadedKey, setLoadedKey] = useState<string | null>(null), [failedKey, setFailedKey] = useState<string | null>(null), [imageRetry, setImageRetry] = useState(0);
    const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
    const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
    const selected = snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId)!;
    const cardKind = 'cardKind' in selected ? selected.cardKind : null;
    const current = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId);
    const changed = demoScreenDuplicationReviewKey(snapshot, screenId) !== demoScreenDuplicationReviewKey(draft, screenId);
    const locked = working || state.pending || state.unknown, needsReview = changed || state.conflict;
    const candidate = currentDemoScreenDuplicationGap(draft, to), unavailable = !current || !candidate;
    const sourceKey = JSON.stringify([selected, imageRetry]), mediaReady = !!cardKind || loadedKey === sourceKey;
    const destination = snapshot.chapters.find(chapter => chapter.id === to.chapterId)!;
    const index = to.nextScreenId === null ? destination.screens.length : destination.screens.findIndex(screen => screen.id === to.nextScreenId);
    const positions = Array.from({ length: destination.screens.length + 1 }, (_, i) => ({
        value: String(i), label: i === 0 ? 'At the start' : `After screen ${i} · ${destination.screens[i - 1]!.title}`,
    }));
    async function prepare(refresh: boolean, placement = to) {
        if (busy.current || state.pending || state.unknown || stale || !connected || (refresh && unavailable)) return;
        busy.current = true; setWorking(true); setPreparing(true); setError('');
        try {
            const result = await onPrepare(screenId, { ...(refresh ? candidate! : placement) });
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
    function choose(placement: DemoScreenPlacement) {
        if (busy.current || locked) return;
        setTo(placement); setRevision(null); setError('');
        void prepare(false, placement);
    }
    return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
        <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-screen-delete-dialog demo-lifecycle-dialog demo-duplicate-dialog" initialFocus={heading} showCloseButton={!locked}
            finalFocus={() => confirmed.current ? false : demoDialogReturnFocus(trigger.current)}>
            <div className="demo-lifecycle-header">
              <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? 'Copy not confirmed' : needsReview ? 'Source or position changed' : cardKind ? 'Duplicate card?' : 'Duplicate screen?'}</DialogTitle>
              <DialogDescription className={state.unknown ? undefined : "sr-only"}>{state.unknown ? 'The copy may already be saved. Check its status before trying again.' : 'Choose where to place the copy.'}</DialogDescription>
            </div>
            <div className="demo-lifecycle-scroll">
            <p className="demo-duplicate-source-name"><strong>{selected.title}</strong></p>
            <div className="demo-move-controls">
                <label>Chapter<Select value={to.chapterId} items={snapshot.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))}
                    disabled={locked || stale || needsReview || !connected} onValueChange={id => { if (id) choose(demoScreenDuplicationGap(snapshot, id, 0)); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{snapshot.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent>
                </Select></label>
                <label>Position<Select value={String(index)} items={positions} disabled={locked || stale || needsReview || !connected}
                    onValueChange={value => { if (value !== null) choose(demoScreenDuplicationGap(snapshot, to.chapterId, Number(value))); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{positions.map(position => <SelectItem key={position.value} value={position.value}>{position.label}</SelectItem>)}</SelectContent>
                </Select></label>
            </div>
            {!('cardKind' in selected) && <img key={sourceKey} className="demo-duplicate-thumbnail" src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(selected.assetId)}/original?retry=${imageRetry}`}
                alt="" referrerPolicy="no-referrer" onLoad={() => { setLoadedKey(sourceKey); setFailedKey(null); }}
                onError={() => { setLoadedKey(null); setFailedKey(sourceKey); void onFailure(new Error('The screenshot is unavailable.')).catch(() => {}); }} />}
            {!locked && unavailable && <p className="form-error" role="alert">This screen or its position is no longer available. Close and try again.</p>}
            {!locked && !unavailable && !preparing && (needsReview || revision === null) && <div className="demo-move-stale-review"><p>{needsReview ? 'The source or position changed. Refresh before copying.' : 'Refresh the source before copying.'}</p>
                <Button variant="neutral" disabled={stale || !connected} onClick={() => void prepare(needsReview)}>Refresh source</Button></div>}
            {!connected && <p role="status">Reconnect to continue.</p>}
            {!mediaReady && !locked && <div role="status">{failedKey === sourceKey ? <><p>Screenshot unavailable.</p><Button variant="neutral" onClick={() => setImageRetry(value => value + 1)}>Retry image</Button></> : <p>Loading screenshot…</p>}</div>}
            {stale && <p role="status">The draft changed. Close and try again after checking any pending copy.</p>}
            {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
            </div>
            <div className="demo-dialog-actions demo-lifecycle-actions">
                {state.unknown && <IconButton label="Check duplication status" variant="neutral" disabled={state.pending} onClick={onCheck}><RefreshCw aria-hidden="true" /></IconButton>}
                <IconButton label="Cancel duplication" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft aria-hidden="true" /></IconButton>
                <IconButton label={preparing ? 'Preparing copy' : state.pending || working ? 'Duplicating' : cardKind ? 'Duplicate card' : 'Duplicate Screen'} disabled={locked || stale || !connected || needsReview || revision === null || unavailable || !mediaReady} onClick={submit}><DuplicateActionIcon /></IconButton>
            </div>
        </DialogContent>
    </Dialog>;
}
