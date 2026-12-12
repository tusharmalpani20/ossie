import "./demo-dialog-anatomy.css";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { useEffect, useRef, useState } from 'react';
import { demoNavigation, type DemoDraft, type DemoScreen, type DemoScreenshotScreen } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon, PreviewActionIcon, RefreshAnalyticsIcon } from '@ossie/ui/components/ossie-action-icons';
import { Check, Image } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Field } from '@ossie/ui/components/field';
import { Textarea } from '@ossie/ui/components/textarea';
import { RadioGroup, RadioGroupItem } from '@ossie/ui/components/radio-group';
import { ProjectMediaPicker } from './ProjectMediaPicker';
import { DemoScreenRedaction } from "./DemoScreenRedaction";
import { beforeNavigateEvent } from "./navigation";
import { DemoScreenStage } from './DemoScreenStage';
import { DemoNavigationIssues } from './DemoNavigationIssues';
import { DemoRetainedGuideReview } from './DemoRetainedGuideReview';
import { demoScreenDuplicationScreenName } from './demo-screen-duplication-review';
import { demoScreenReplacementAltError, demoScreenReplacementInbound, demoScreenReplacementPreview, demoScreenReplacementReviewKey } from './demo-screen-replacement-review';
import type { StructureView } from './draft-structure-controller';
import type { MediaAsset } from './media-types';
import './demo-screen-replacement.css';

export type DemoScreenReplacementReview = { draft: DemoDraft; screen: DemoScreen; revision: number };
export function DemoScreenReplaceDialog({ draft, projectId, screenId, state, stale, connected, onPrepare, onReplace, onCheck, onReview, onClose, onFailure, redact = false }: {
    redact?: boolean;
    draft: DemoDraft; projectId: string; screenId: string; state: StructureView; stale: boolean; connected: boolean;
    onPrepare: (screenId: string) => Promise<DemoScreenReplacementReview>;
    onReplace: (screenId: string, source: DemoScreen, replacement: {assetId: string; altText: string; keepGuides: boolean}, revision: number, dimensions: {width: number; height: number}) => Promise<void>;
    onCheck: () => void; onReview: () => void; onClose: () => void; onFailure: (reason: unknown) => Promise<boolean>;
}) {
    const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
    const [selected, setSelected] = useState<MediaAsset | null>(null), [reviewing, setReviewing] = useState(false);
    const [alt, setAlt] = useState(''), [keepGuides, setKeepGuides] = useState(true);
    const [discard, setDiscard] = useState<"close" | "choose" | null>(null);
    const [revision, setRevision] = useState<number | null>(null), [working, setWorking] = useState(false), [preparing, setPreparing] = useState(false);
    const [error, setError] = useState(''), [altError, setAltError] = useState(''), [readyAsset, setReadyAsset] = useState<string | null>(null);
    const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
    const heading = useRef<HTMLHeadingElement>(null), altInput = useRef<HTMLTextAreaElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
    const source = snapshot.chapters.flatMap(chapter => chapter.screens).find((screen): screen is DemoScreenshotScreen => screen.id === screenId && !("cardKind" in screen));
    const current = draft.chapters.flatMap(chapter => chapter.screens).find((screen): screen is DemoScreenshotScreen => screen.id === screenId && !("cardKind" in screen));
    const originalChanged = redact && (current?.assetId !== source?.assetId || current?.width !== source?.width || current?.height !== source?.height);
    const changed = demoScreenReplacementReviewKey(snapshot, screenId) !== demoScreenReplacementReviewKey(draft, screenId);
    const locked = working || state.pending || state.unknown, needsReview = changed || state.conflict || originalChanged;
    const destination = source && selected ? demoScreenReplacementPreview(source, {assetId:selected.id, altText:alt, width:selected.width, height:selected.height}, keepGuides) : null;
    // Source/alt/Guide changes must not discard an already loaded destination original.
    const destinationKey = selected ? `${selected.id}:${selected.width}:${selected.height}` : '';
    const requestedDraft = structuredClone(snapshot);
    if (destination) for (const chapter of requestedDraft.chapters) chapter.screens = chapter.screens.map(screen => screen.id === screenId ? destination : screen);
    const inbound = source ? demoScreenReplacementInbound(snapshot, source) : [];
    const editedDescription = !!selected && alt !== (redact ? '' : selected.altText);
    function leave(action: "close" | "choose", approved = false) {
        if (locked || busy.current) return;
        if (editedDescription && !approved) { setDiscard(action); return; }
        if (action === "close") { onClose(); return; }
        setDiscard(null); setReviewing(false); setRevision(null);
        setAlt(selected?.altText ?? ''); setAltError("");
    }
    useEffect(() => {
        if (!editedDescription) return;
        const guard = (event: Event) => { event.preventDefault(); if (!busy.current) setDiscard("close"); };
        const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener(beforeNavigateEvent, guard);
        window.addEventListener("beforeunload", unload);
        return () => {
            window.removeEventListener(beforeNavigateEvent, guard);
            window.removeEventListener("beforeunload", unload);
        };
    }, [editedDescription]);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { if (locked || reviewing) heading.current?.focus(); }, [locked, reviewing]);
    useEffect(() => { if (!connected && !locked) setRevision(null); }, [connected, locked]);
    function choose(asset: MediaAsset) {
        if (locked || stale || !current) return;
        setSelected(structuredClone(asset)); setAlt(asset.altText); setAltError(''); setError(''); setReadyAsset(null); setRevision(null); onReview();
    }
    async function prepare(image = selected) {
        if (busy.current || locked || stale || !connected || !current || !image || originalChanged) return;
        busy.current = true; setWorking(true); setPreparing(true); setError('');
        try {
            const result = await onPrepare(screenId);
            if (!alive.current) return;
            if (redact && ("cardKind" in result.screen || result.screen.assetId !== image.sourceAssetId ||
                result.screen.width !== image.width || result.screen.height !== image.height))
                throw new Error("The screenshot changed. Close and redact the current image.");
            setSnapshot(structuredClone(result.draft)); setRevision(result.revision); setReviewing(true); onReview();
        } catch (reason) { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The Screen could not be reviewed.'); } }
        finally { busy.current = false; if (alive.current) { setWorking(false); setPreparing(false); } }
    }
    function submit() {
        if (busy.current || locked || stale || !connected || needsReview || revision === null || !current || !source || !selected || readyAsset !== destinationKey || selected.id === source.assetId) return;
        const invalid = demoScreenReplacementAltError(alt);
        if (invalid) { setAltError(invalid); altInput.current?.focus(); return; }
        busy.current = true; setWorking(true); setError('');
        void onReplace(screenId, structuredClone(source), {assetId:selected.id, altText:alt, keepGuides}, revision, {width:selected.width,height:selected.height})
            .then(() => { if (alive.current) { confirmed.current = true; onClose(); } })
            .catch(reason => { if (alive.current) { setRevision(null); setError(reason instanceof Error ? reason.message : 'The screenshot could not be replaced.'); } })
            .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
    }
    function describe(value: DemoDraft, screen: DemoScreenshotScreen, label: string, destinationImage = false) {
        return <section className="demo-replacement-source"><h3>{label}</h3><p className="demo-guide-body"><strong>{demoScreenDuplicationScreenName(value, screen.id)}</strong></p>
            <DemoScreenStage projectId={projectId} screen={screen} resetKey={destinationImage ? destinationKey : JSON.stringify(screen)} onFailure={onFailure}
                onReady={destinationImage ? (_id, ready) => setReadyAsset(previous => ready ? destinationKey : previous === destinationKey ? null : previous) : undefined} />
            <p>{screen.width} × {screen.height} · Fit: contain</p><p><strong>Screenshot description:</strong> <span className="demo-guide-body">{screen.altText}</span></p>
            {screen.overlays.length ? <><strong>{screen.overlays.length} visible {screen.overlays.length === 1 ? 'Overlay' : 'Overlays'} in order</strong>
                <ol>{screen.overlays.map(guide => <li key={guide.id}><DemoRetainedGuideReview draft={value} guide={guide} /></li>)}</ol></> : <p>No visible Overlays.</p>}
        </section>;
    }
    if (redact && source && !selected) {
        const unavailable = stale || originalChanged ? 'The screenshot changed. Close and reopen to redact the current image.'
            : !connected ? 'Reconnect to save a redacted copy.' : '';
        return <DemoScreenRedaction source={source} projectId={projectId} unavailable={unavailable}
            finalFocus={() => demoDialogReturnFocus(trigger.current)} onFailure={onFailure} onClose={onClose}
            onReview={copy => {
                // The original alt text might contain precisely what the author is hiding.
                setSelected(copy); setAlt(''); setReviewing(true); void prepare(copy);
            }} />;
    }
    return <Dialog open onOpenChange={open => { if (!open) leave("close"); }}>
        <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-screen-replace-dialog" data-redaction={redact || undefined} initialFocus={heading} showCloseButton={!locked}
            finalFocus={() => confirmed.current ? false : demoDialogReturnFocus(trigger.current)}>
            <header className="demo-replacement-header">
            <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? 'Replacement not confirmed' : reviewing ? needsReview ? 'Screen changed' : redact ? 'Apply redaction?' : 'Replace this Screen’s screenshot?' : 'Select Project media'}</DialogTitle>
            <DialogDescription>{state.unknown ? 'This exact proposal may already be saved. Check its outcome before continuing.' : redact ? 'The copy is in the Media Library. Applying it only changes this draft screen.' : reviewing ? 'Review the replacement image and existing Overlays before saving.' : 'Choose an image from this Project.'}</DialogDescription>
            </header>
            <div className="demo-replacement-body" data-picker={!reviewing && !!source ? true : undefined}>
            {!reviewing && source ? <><ProjectMediaPicker projectId={projectId} currentAssetId={source?.assetId ?? null} selected={selected} onChoose={choose} onFailure={onFailure} targetName="Screen" />
                </> : source && destination && <>
                {redact ? <div className="demo-redaction-preview">
                    <DemoScreenStage projectId={projectId} screen={destination} resetKey={destinationKey} onFailure={onFailure}
                        onReady={(_id, ready) => setReadyAsset(ready ? destinationKey : null)} />
                </div> : <>
                <p className="demo-replacement-selection">Selected from Project Media Library: <strong>{selected!.filename}</strong> · {selected!.width} × {selected!.height}</p>
                <div className="demo-replacement-comparison">{describe(snapshot, source, state.unknown ? 'Frozen source screenshot' : 'Originally reviewed screenshot')}{describe(snapshot, destination, 'Requested replacement screenshot', true)}</div>
                {!locked && needsReview && current && describe(draft, current, 'Current Screen for fresh review')}
                </>}
                <Field id="demo-replacement-alt" label={redact ? "New image description (required)" : "Replacement screenshot description (required)"} error={altError} help={redact ? "Describe the new image without the hidden information." : "Describe this screenshot for readers who cannot see it."}>
                    <Textarea id="demo-replacement-alt" ref={altInput} value={alt} disabled={locked || stale} maxLength={1000} required aria-invalid={!!altError}
                        aria-describedby={`demo-replacement-alt-help${altError ? ' demo-replacement-alt-error' : ''}`} onChange={event => {setAlt(event.target.value);setAltError('');}} />
                </Field>
                {redact ? <p>Check labels and notes too. Redaction only hides pixels in the image.</p> : <>
                <fieldset disabled={locked || stale} className="demo-replacement-guide-choice"><legend>Existing visible Overlays</legend>
                    <RadioGroup value={keepGuides ? 'keep' : 'remove'} onValueChange={value => setKeepGuides(value === 'keep')}>
                        <label><RadioGroupItem value="keep" disabled={locked || stale} /><span>Keep {source.overlays.length} visible {source.overlays.length === 1 ? 'Overlay' : 'Overlays'} at their source positions</span></label>
                        <label><RadioGroupItem value="remove" disabled={locked || stale} /><span>Remove {source.overlays.length} visible {source.overlays.length === 1 ? 'Overlay' : 'Overlays'}, retaining them for Undo/history</span></label>
                    </RadioGroup>
                </fieldset>
                {keepGuides && source.overlays.some(overlay=>overlay.type==="guide") && <section className="demo-replacement-coordinates"><h3>Guide coordinate comparison</h3><ol>{source.overlays.filter(guide=>guide.type==="guide").map((guide,index) => <li key={guide.id}><strong>Guide {index + 1} · <span className="demo-guide-body">{guide.title}</span></strong><p>Source X {guide.point.x * 100}% · Y {guide.point.y * 100}%</p><p>Original pixels: X {(guide.point.x * source.width).toFixed(2)} · Y {(guide.point.y * source.height).toFixed(2)}</p><p>Replacement pixels: X {(guide.point.x * destination.width).toFixed(2)} · Y {(guide.point.y * destination.height).toFixed(2)}</p></li>)}</ol></section>}
                {keepGuides && source.overlays.some(overlay=>overlay.type==='cta'||overlay.type==='highlight') && <section className="demo-replacement-coordinates"><h3>Rectangle coordinate comparison</h3><ol>{source.overlays.filter(overlay=>overlay.type==='cta'||overlay.type==='highlight').map(cta=><li key={cta.id}><strong>{cta.type === "highlight" ? "Highlight" : "CTA"} · {cta.title}</strong><p>Source rectangle: X {cta.rect.x*100}% · Y {cta.rect.y*100}% · Width {cta.rect.width*100}% · Height {cta.rect.height*100}%</p><p>Original pixels: {(cta.rect.x*source.width).toFixed(2)}, {(cta.rect.y*source.height).toFixed(2)} · {(cta.rect.width*source.width).toFixed(2)} × {(cta.rect.height*source.height).toFixed(2)}</p><p>Replacement pixels: {(cta.rect.x*destination.width).toFixed(2)}, {(cta.rect.y*destination.height).toFixed(2)} · {(cta.rect.width*destination.width).toFixed(2)} × {(cta.rect.height*destination.height).toFixed(2)}</p></li>)}</ol></section>}
                {keepGuides ? <p>Overlay geometry stays at the same source percentages. Changed image dimensions move their pixel positions. Review each target against the replacement screenshot before confirming; correct targets afterward if needed.</p>
                    : <div className="demo-replacement-warning"><strong>{source.overlays.length} visible {source.overlays.length === 1 ? 'Overlay will' : 'Overlays will'} be removed from this Screen.</strong>
                        {inbound.length ? <><p>{inbound.length} existing explicit Screen {inbound.length === 1 ? 'destination still reaches' : 'destinations still reach'} this Screen:</p><ul>{inbound.map(link => <li key={link.guideId}>{demoScreenDuplicationScreenName(snapshot,link.screenId)} · <span className="demo-guide-body">{link.title}</span></li>)}</ul></> : <p>No other navigation actions explicitly link to this Screen.</p>}
                        <p>Removed Overlay visuals, instructions and actions will be unavailable on this Screen. Their full payloads remain retained for Undo/history.</p><DemoNavigationIssues draft={requestedDraft} issues={demoNavigation(requestedDraft).issues} /></div>}
                <p>Screen title, Chapter position and explicit destinations stay unchanged. Independently hidden Overlays remain hidden. Both original images stay in the Project Media Library; other uses and existing Publications remain unchanged.</p>
                </>}
                {!locked && originalChanged && <p role="alert">The screenshot changed. Close and redact the current image.</p>}
                {!locked && !originalChanged && (!current || needsReview || revision === null || selected!.id === current.assetId) && <div className="demo-move-stale-review">
                    <p>{!current ? 'This Screen is no longer available. Cancel and choose a visible Screen.' : 'Your original review and chosen image are retained. Review the current Screen before confirming.'}</p>
                    {current && <Button variant="neutral" disabled={stale || !connected || selected!.id === current.assetId} onClick={() => void prepare()}>Review current Screen</Button>}
                    {current && selected!.id === current.assetId && <p>The selected image is now the current screenshot. Choose a different image.</p>}
                </div>}
                {!locked && readyAsset !== destinationKey && !redact && <p role="status">The replacement original is not ready. Use its Retry action above. An unavailable current screenshot can still be repaired.</p>}

            </>}
            {!source && <p className="form-error" role="alert">Choose a screenshot Screen to replace its image. Cards have no screenshot.</p>}
            {!connected && <p role="status">Reconnect before reviewing or confirming. Your chosen image and description are retained.</p>}
            {stale && <p role="status">This review belongs to an earlier Draft. Resolve an unknown outcome with Check before reopening.</p>}
            {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
            </div>
            <footer className="demo-replacement-actions">
                <IconButton label="Cancel" variant="neutral" onClick={() => leave("close")} disabled={locked}><BackActionIcon /></IconButton>
                {!reviewing && source ? <IconButton label={preparing ? 'Reviewing Screen…' : 'Review selected image'}
                    disabled={locked || stale || !connected || !current || !selected || selected.id === current.assetId}
                    onClick={() => void prepare()}><PreviewActionIcon /></IconButton>
                : source && destination && <>
                    {!redact && <IconButton label="Choose another image" variant="neutral" disabled={locked || stale}
                        onClick={() => leave("choose")}><Image /></IconButton>}
                    {state.unknown ? <IconButton label="Check replacement status" disabled={state.pending} onClick={onCheck}><RefreshAnalyticsIcon /></IconButton>
                    : <IconButton label={state.pending || working ? 'Replacing screenshot…' : redact ? 'Apply redaction' : 'Replace screenshot'}
                        disabled={locked || stale || !connected || needsReview || !current || revision === null || readyAsset !== destinationKey || selected!.id === current.assetId}
                        onClick={submit}>{redact ? <Check aria-hidden="true" /> : <RefreshAnalyticsIcon />}</IconButton>}
                </>}
            </footer>
            {discard && <Dialog open onOpenChange={open => { if (!open) setDiscard(null); }}>
                <DialogContent>
                    <DialogTitle>Discard your image description?</DialogTitle>
                    <DialogDescription>{redact ? 'The redacted copy will stay in the Media Library. This screen will keep the original image.' : 'The screenshot and its description on this screen will stay unchanged.'}</DialogDescription>
                    <div className="demo-dialog-actions">
                        <Button variant="neutral" onClick={() => setDiscard(null)}>Keep editing</Button>
                        <Button variant="danger" disabled={locked} onClick={() => leave(discard, true)}>Discard changes</Button>
                    </div>
                </DialogContent>
            </Dialog>}
        </DialogContent>
    </Dialog>;
}
