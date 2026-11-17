import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, RefreshCw as CaptureRefreshCwIcon, Plus as CapturePlusIcon, Pencil as CapturePencilIcon, Square as CaptureSquareIcon, Image as CaptureImageIcon } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import {
  canonicalCaptureRedactionProposal, validateCaptureRedactionOperation,
  validateCaptureRedactionProposal, type CaptureRedactionOperation,
  type CaptureRedactionProposal, type DocumentCrop,
} from '@ossie/shared';
import { CropStage } from '@ossie/ui/components/crop-stage';
import { annotationImageMatchesSource } from '@ossie/ui/lib/annotation-geometry';
import { connectionStatus } from './extension-types';
import { request } from './runtime-client';
import type { CaptureSnapshot, CaptureState } from './capture-ui-types';
import './capture-redaction.css';

type Original = { dataUrl: string; source: { width: number; height: number }; previewDimensions: { width: number; height: number } };
type Props = {
  /** Includes original instance, actor, capture, action and image context. */
  binding: string;
  capture: CaptureSnapshot;
  action: { actionId: string; sourceAssetId: string; altText: string };
  original: Original | null;
  disabled: boolean;
  initialReceipt?: CaptureRedactionOperation | null;
  onState: (state: CaptureSnapshot) => void;
  onSelect: (receipt: CaptureRedactionOperation) => void;
  onCancel: () => void;
  onAccessLost?: (message: string) => void;
};
type Derived = { operationId: string; dataUrl: string; source: { width: number; height: number } };

/** A copy is created, inspected and selected in three separate user actions. */
export function CaptureRedaction({ binding, capture, action, original, disabled, initialReceipt, onState, onSelect, onCancel, onAccessLost }: Props) {
  const [snapshot, setSnapshot] = useState({ binding, value: capture });
  const [regionState, setRegionState] = useState<{ binding: string; value: DocumentCrop | null }>({ binding, value: null });
  const [confirmation, setConfirmation] = useState<{ binding: string; proposal: CaptureRedactionProposal } | null>(null);
  const [receiptState, setReceiptState] = useState<{ binding: string; value: CaptureRedactionOperation } | null>(null);
  const [derived, setDerived] = useState<{ binding: string; value: Derived } | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [originalLoaded, setOriginalLoaded] = useState<string | null>(null);
  const [errorState, setErrorState] = useState({ binding, message: '' });
  const [busyState, setBusyState] = useState<string | null>(null);
  // If both the command and recovery read fail, absence remains unconfirmed.
  const [uncertainState, setUncertainState] = useState<string | null>(null);
  const [absentState, setAbsentState] = useState<string | null>(null);
  const [deniedState, setDeniedState] = useState<string | null>(null);
  const deniedBinding = useRef<string | null>(null);
  const [previewRetry, setPreviewRetry] = useState(0);
  const attempt = useRef<{ binding: string; proposal: CaptureRedactionProposal; priorOperationIds: string[] } | null>(null);
  const alive = useRef(false), busy = useRef(false), previewRead = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null), gesture = useRef<DocumentCrop | null>(null);
  const current = useRef({ binding, disabled }); current.current = { binding, disabled };
  const renderToken = {}, render = useRef(renderToken); render.current = renderToken;
  const sessionId = capture.session?.id;
  const currentSnapshot = snapshot.binding === binding ? snapshot.value : capture;
  const pending = currentSnapshot.redaction?.pending;
  const pendingMatches = !!pending && pending.proposal.actionId === action.actionId && pending.proposal.sourceAssetId === action.sourceAssetId;
  const uncertain = uncertainState === binding;
  const working = busyState === binding;
  const denied = deniedState === binding;
  const locked = denied || disabled || working || !!pending || uncertain;
  const sourceKey = JSON.stringify([binding, original?.dataUrl, original?.source, original?.previewDimensions]);
  const sourceReady = !!original && originalLoaded === sourceKey;
  const region = pendingMatches ? pending!.proposal.region : regionState.binding === binding ? regionState.value : null;
  const receipt = receiptState?.binding === binding ? receiptState.value : null;
  const preview = derived?.binding === binding && derived.value.operationId === receipt?.operationId ? derived.value : null;
  const error = errorState.binding === binding ? errorState.message : '';
  const confirmed = confirmation?.binding === binding ? confirmation.proposal : null;
  const absent = absentState === binding;
  function live() { return alive.current && current.current.binding === binding && !current.current.disabled && deniedBinding.current !== binding; }
  function control() { return live() && render.current === renderToken; }
  function accessLost(failure: unknown) {
    if (![401, 403].includes(connectionStatus(failure) ?? 0)) return false;
    if (alive.current && current.current.binding === binding && deniedBinding.current !== binding) {
      deniedBinding.current = binding; setDeniedState(binding); previewRead.current++;
      setDerived(null); setLoaded(null); setOriginalLoaded(null); setConfirmation(null);
      fail('Access to this capture was lost. Private previews are hidden. Restore access before checking the original attempt.');
      // Device recovery is metadata only. Publish it before asking the parent
      // to retire this private view; a denied response never proves absence.
      void (async () => {
        try {
          const value = await request<CaptureState>('captureState');
          if (alive.current && current.current.binding === binding && sameCapture(value)) onState(value);
        } catch { /* Retain the last immutable recovery when its read fails. */ }
        if (alive.current && current.current.binding === binding)
          onAccessLost?.('Access to this capture was lost. Refresh the original connection.');
      })();
    }
    return true;
  }
  function fail(message: string) { setErrorState({ binding, message }); }
  function sameCapture(value: CaptureState): value is CaptureSnapshot {
    return !!value && value.session?.id === sessionId && JSON.stringify(value.scope) === JSON.stringify(capture.scope);
  }
  function checkedReceipt(value: CaptureRedactionOperation, digest?: string, operationId?: string) {
    if (!sessionId) return null;
    const checked = validateCaptureRedactionOperation(value, {
      operationId: operationId ?? value.operationId, captureSessionId: sessionId,
      actionId: action.actionId, sourceAssetId: action.sourceAssetId, proposalDigest: digest ?? value.proposalDigest,
    });
    if (!checked || original && (checked.width !== original.source.width || checked.height !== original.source.height)) return null;
    return checked;
  }
  useEffect(() => {
    alive.current = true;
    setSnapshot({ binding, value: capture }); setRegionState({ binding, value: null });
    setConfirmation(null); setReceiptState(null); setDerived(null); setLoaded(null);
    setOriginalLoaded(null); setDeniedState(null); deniedBinding.current = null; setErrorState({ binding, message: '' });
    setBusyState(null); setUncertainState(null); setAbsentState(null); busy.current = false; attempt.current = null;
    heading.current?.focus();
    return () => { alive.current = false; previewRead.current++; };
  }, [binding]);
  useEffect(() => {
    if (current.current.binding !== binding) return;
    setSnapshot({ binding, value: capture });
    const known = initialReceipt && capture.redaction?.results.find(row => JSON.stringify(row) === JSON.stringify(initialReceipt));
    if (known) {
      const checked = checkedReceipt(known);
      if (checked) setReceiptState({ binding, value: checked });
      else fail('This redacted copy does not match the original screenshot.');
    }
  }, [capture, binding, initialReceipt]);
  useEffect(() => {
    const sequence = ++previewRead.current;
    setDerived(null); setLoaded(null);
    if (!receipt || denied || disabled || pending || uncertain || !sessionId) return;
    void request<{ dataUrl: string; source?: { width: number; height: number } }>('capturePreview', {
      captureSessionId: sessionId, actionId: action.actionId, redactionOperationId: receipt.operationId,
    }).then(value => {
      if (!live() || sequence !== previewRead.current) return;
      if (!/^data:image\/(png|webp|jpeg);base64,/.test(value.dataUrl) || value.dataUrl.length > 2_000_000
        || value.source?.width !== receipt.width || value.source.height !== receipt.height)
        throw new Error('The redacted preview dimensions or bytes could not be confirmed.');
      setDerived({ binding, value: { operationId: receipt.operationId, dataUrl: value.dataUrl, source: value.source } });
    }).catch(failure => {
      if (sequence !== previewRead.current || accessLost(failure)) return;
      if (live() && sequence === previewRead.current) fail('The redacted preview could not be confirmed. Keep the original or retry its preview.');
    });
    return () => { previewRead.current++; };
  }, [binding, receipt?.operationId, disabled, !!pending, uncertain, previewRetry, denied]);
  async function digest(proposal: CaptureRedactionProposal) {
    const bytes = new TextEncoder().encode(canonicalCaptureRedactionProposal({ captureSessionId: sessionId!, ...proposal }));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  async function accept(value: CaptureState, proposal: CaptureRedactionProposal | null, operationId?: string) {
    if (!live()) return;
    if (!sameCapture(value)) throw new Error('The original capture changed before its result was confirmed.');
    const expectedDigest = proposal ? await digest(proposal) : undefined;
    if (!live()) return;
    const nextPending = value.redaction?.pending;
    if (nextPending) {
      const frozen = validateCaptureRedactionProposal(nextPending.proposal);
      if (frozen.actionId !== action.actionId || frozen.sourceAssetId !== action.sourceAssetId
        || expectedDigest && await digest(frozen) !== expectedDigest || operationId && nextPending.operationId !== operationId)
        throw new Error('The pending attempt does not match this frozen redaction.');
      if (!live()) return;
      // An older same-area receipt never resolves a newer pending UUID.
      setSnapshot({ binding, value }); setUncertainState(null); setConfirmation(null);
      setReceiptState(null); setDerived(null); setLoaded(null);
      setRegionState({ binding, value: structuredClone(frozen.region) });
      fail('The copy outcome is still unconfirmed. Check this exact attempt.'); onState(value); return;
    }
    const prior = !operationId && attempt.current?.binding === binding ? attempt.current.priorOperationIds : [];
    const matching = value.redaction?.results.find(row => row.actionId === action.actionId && row.sourceAssetId === action.sourceAssetId
      && !prior.includes(row.operationId) && (!expectedDigest || row.proposalDigest === expectedDigest) && (!operationId || row.operationId === operationId));
    const checked = matching ? checkedReceipt(matching, expectedDigest, operationId) : null;
    if (matching && !checked) throw new Error('The redacted receipt does not match the original screenshot.');
    if (value.redaction?.pending && (value.redaction.pending.proposal.actionId !== action.actionId
      || value.redaction.pending.proposal.sourceAssetId !== action.sourceAssetId))
      throw new Error('Check the screenshot belonging to the pending redaction.');
    setSnapshot({ binding, value }); setUncertainState(null); setConfirmation(null);
    if (proposal) setRegionState({ binding, value: structuredClone(proposal.region) });
    if (checked) { setReceiptState({ binding, value: checked }); setAbsentState(null); fail(''); }
    else if (!value.redaction?.pending) { setAbsentState(binding); fail('This redaction was not created. Review the area before another explicit Create.'); }
    else fail('The copy outcome is still unconfirmed. Check this exact attempt.');
    onState(value);
  }
  async function run(kind: 'create' | 'check') {
    if (!control() || busy.current || !sessionId || kind === 'create' && (locked || !sourceReady || !confirmed)
      || kind === 'check' && !pending && !uncertain) return;
    if (pending && !pendingMatches) return;
    const proposal = kind === 'create' ? structuredClone(confirmed!) : pendingMatches ? structuredClone(pending!.proposal) : attempt.current?.binding === binding ? structuredClone(attempt.current.proposal) : null;
    if (kind === 'create') attempt.current = { binding, proposal: proposal!, priorOperationIds: currentSnapshot.redaction?.results.map(row => row.operationId) ?? [] };
    const operationId = pending?.operationId;
    busy.current = true; setBusyState(binding); setUncertainState(binding); fail('');
    try {
      // A failed local recovery read never permits a changed/new POST.
      if (kind === 'check' && !pending) {
        const value = await request<CaptureState>('captureState');
        if (!live()) return;
        await accept(value, proposal);
        return;
      }
      const value = await request<CaptureState>(kind === 'create' ? 'captureCreateRedaction' : 'captureCheckRedaction', {
        captureSessionId: sessionId, ...(kind === 'create' ? { proposal } : {}),
      });
      if (live()) await accept(value, proposal, operationId);
    } catch (failure) {
      if (accessLost(failure) || !live()) return;
      try {
        const value = await request<CaptureState>('captureState');
        if (live()) await accept(value, proposal, operationId);
      } catch (failure) {
        if (!accessLost(failure) && live()) fail('The copy outcome could not be confirmed. Check this capture again; another copy will not be submitted.');
      }
    } finally {
      if (alive.current && current.current.binding === binding) { busy.current = false; setBusyState(null); }
    }
  }
  function review() {
    if (!control() || locked || !sourceReady || !region || receipt) return;
    try { setConfirmation({ binding, proposal: validateCaptureRedactionProposal({ actionId: action.actionId, sourceAssetId: action.sourceAssetId, region, confirmation: true }) }); }
    catch { fail('Select a valid area inside the original screenshot.'); }
  }
  function cancel() { if (control() && !locked) onCancel(); }
  // Percentage formatting is display only; protocol geometry remains exact.
  const percent = (value: number) => `${Number((value * 100).toFixed(3))}%`;
  const title = denied ? 'Capture access lost' : receipt ? 'Redacted copy created' : pending || uncertain ? 'Copy outcome unconfirmed' : confirmed ? 'Create a redacted copy?' : absent ? 'Could not create the copy' : 'True Redaction';
  useEffect(() => {
    // Focus distinct outcomes, never thumbnail loads or repeated outcome polls.
    if (alive.current && current.current.binding === binding) heading.current?.focus();
  }, [binding, title]);
  return <section className="capture-redaction" aria-label="True Redaction for captured screenshot">
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {denied ? <p>Private screenshot previews and redaction controls are unavailable. The original upload and any pending device recovery remain retained.</p> : receipt ? <>
      <p>The new copy has black pixels in the selected area. It has not been selected by creating it.</p>
      {preview ? <img className="capture-redaction-preview" src={preview.dataUrl} alt={action.altText || 'Redacted captured screenshot'}
        onLoad={event => {
          if (!control() || locked || preview.operationId !== receipt.operationId) return;
          const dimensions = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
          if (!annotationImageMatchesSource({ width: receipt.width, height: receipt.height }, dimensions, dimensions)) {
            setLoaded(null); fail('The redacted image geometry does not match its receipt.');
          } else { setLoaded(receipt.operationId); fail(''); }
        }} onError={() => { if (control()) { setLoaded(null); fail('The redacted copy could not be loaded.'); } }} /> : <p role="status">Loading the confirmed redacted copy…</p>}
      <p className="capture-redaction-notice">The original upload remains. Keeping the original does not delete the new copy. Blur retains pixels.</p>
      <p>Choose Use redacted copy. Finish will use only the selected derivative for this step.</p>
    </> : <>
      <p>{pending || uncertain ? 'The request was for a new black-pixel copy. Its result must be checked before continuing.' : 'Draw an area or add one, then review it before creating a new image with opaque black pixels.'}</p>
      {original ? <CropStage src={original.dataUrl} altText={action.altText || 'Original captured screenshot'} annotations={[]}
        source={original.source} previewDimensions={original.previewDimensions} crop={region} regionName="redaction area"
        disabled={locked || !sourceReady || !!confirmed}
        onLoaded={() => { if (control()) setOriginalLoaded(sourceKey); }}
        onFailed={() => { if (control()) { setOriginalLoaded(null); fail('The original screenshot geometry could not be confirmed. Cancel and reload its preview.'); } }}
        onBegin={() => { if (control() && !locked && !confirmed) gesture.current = region ? { ...region } : null; }}
        onChange={value => { if (control() && !locked && !confirmed) { setRegionState({ binding, value }); setAbsentState(null); fail(''); } }}
        onCommit={() => { if (control() && !locked) gesture.current = null; }}
        onCancel={() => { if (control() && !locked && !confirmed) setRegionState({ binding, value: gesture.current }); }} />
        : <p>The original preview is unavailable. Exact outcome Check does not require downloading it.</p>}
      {region && <p className="capture-redaction-area">{pending || uncertain ? 'Area locked' : 'Selected area'} (approx.) · x {percent(region.x)}, y {percent(region.y)}, width {percent(region.width)}, height {percent(region.height)}</p>}
      {pending || uncertain ? <>
        <p className="capture-redaction-notice">The area, closing, and Finish are locked until this exact attempt is checked. Check only reads its result; it does not create another copy.</p>
        <p>Original upload remains. Whole-capture Discard is separate, works offline, and does not erase confirmed uploads.</p>
        {!pendingMatches && pending && <p className="field-error" role="alert">This pending redaction belongs to another screenshot. Return to its original capture context.</p>}
      </> : <>
        <p className="capture-redaction-notice">The original upload remains in Project Media Library and may remain in history. Blur retains the original pixels.</p>
        {confirmed && <p>Creating a copy does not select it or finish the capture.</p>}
        {!confirmed && <p>Arrow keys move the area by one source pixel; Shift uses ten. Alt and arrows resize.</p>}
      </>}
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
    {working && <p role="status">{pending || uncertain ? 'Confirming this exact attempt…' : 'Creating the redacted copy…'}</p>}
    {!denied && <div className="capture-redaction-actions">
      {pending || uncertain ? <IconButton disabled={disabled || working || !!pending && !pendingMatches} onClick={() => void run('check')} label="Check exact attempt"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
        : receipt ? <>
          <IconButton variant="neutral" disabled={locked} onClick={cancel} label="Keep original"><CaptureImageIcon aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || !preview || loaded !== receipt.operationId} onClick={() => {
            if (control() && !locked && preview && loaded === receipt.operationId) onSelect(structuredClone(receipt));
          }} label="Use redacted copy"><CaptureSquareIcon aria-hidden="true" /></IconButton>
          {error && loaded !== receipt.operationId && <IconButton variant="neutral" disabled={locked} onClick={() => {
            if (control() && !locked) setPreviewRetry(value => value + 1);
          }} label="Retry copy preview"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>}
        </> : confirmed ? <>
          <IconButton variant="neutral" disabled={locked} onClick={() => { if (control() && !locked) setConfirmation(null); }} label="Edit area"><CapturePencilIcon aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || !sourceReady} onClick={() => void run('create')} label="Create redacted copy"><CaptureSquareIcon aria-hidden="true" /></IconButton>
          <IconButton variant="neutral" disabled={locked} onClick={cancel} label="Cancel"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
        </> : <>
          <IconButton variant="neutral" disabled={locked || !sourceReady} onClick={() => {
            if (control() && !locked && sourceReady) { setRegionState({ binding, value: { x: .2, y: .2, width: .3, height: .2 } }); setAbsentState(null); fail(''); }
          }} label="Add area"><CapturePlusIcon aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || !sourceReady || !region} onClick={review} label={absent ? 'Review retry' : 'Review redaction'}><CaptureSquareIcon aria-hidden="true" /></IconButton>
          <IconButton variant="neutral" disabled={locked} onClick={cancel} label="Cancel"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
        </>}
    </div>}
  </section>;
}
