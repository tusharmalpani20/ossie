import { ArrowLeft, Check, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  canonicalCaptureRedactionProposal, validateCaptureRedactionOperation,
  type CaptureRedactionOperation,
} from "@ossie/shared";
import { CropStage } from "@ossie/ui/components/crop-stage";
import { IconButton } from "@ossie/ui/components/icon-button";
import { annotationImageMatchesSource } from "@ossie/ui/lib/annotation-geometry";
import { connectionStatus } from "./extension-types";
import { request } from "./runtime-client";
import type { CaptureSnapshot, CaptureState } from "./capture-ui-types";
import "./capture-redaction.css";

type Dimensions = { width: number; height: number };
type Props = {
  binding: string;
  capture: CaptureSnapshot;
  action: { actionId: string; sourceAssetId: string; altText: string };
  original: { dataUrl: string; source: Dimensions; previewDimensions: Dimensions } | null;
  disabled: boolean;
  initialReceipt?: CaptureRedactionOperation | null;
  onState: (state: CaptureSnapshot) => void;
  onSelect: (receipt: CaptureRedactionOperation) => void;
  onCancel: () => void;
  onAccessLost?: () => void;
};
type Recovery = { binding: string; receipt: CaptureRedactionOperation | null };
type Preview = { binding: string; operationId: string; dataUrl: string };

/** Present only copies and pending checks created by an earlier extension version. */
export function CaptureRedaction({ binding, capture, action, original, disabled, initialReceipt, onState, onSelect, onCancel, onAccessLost }: Props) {
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [deniedFor, setDeniedFor] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const liveBinding = useRef<string | null>(null);
  const busy = useRef(false);
  const deniedBinding = useRef<string | null>(null);
  const current = useRef({ binding, disabled }); current.current = { binding, disabled };
  const renderToken = {}, render = useRef(renderToken); render.current = renderToken;
  const sessionId = capture.session?.id;
  const denied = deniedFor === binding;
  const pending = capture.redaction?.pending;
  const pendingMatches = pending?.proposal.actionId === action.actionId && pending.proposal.sourceAssetId === action.sourceAssetId;
  const known = initialReceipt && capture.redaction?.results.find(row => JSON.stringify(row) === JSON.stringify(initialReceipt));
  const checkedRecovery = recovery?.binding === binding ? recovery : null;
  const receipt = !pending && !denied && !disabled ? checkedReceipt(checkedRecovery ? checkedRecovery.receipt : known) : null;
  const currentPreview = preview?.binding === binding && preview.operationId === receipt?.operationId ? preview : null;

  function live() {
    return liveBinding.current === binding && current.current.binding === binding && !current.current.disabled && deniedBinding.current !== binding;
  }
  function control() { return live() && render.current === renderToken; }
  function matchesCapture(value: CaptureState): value is CaptureSnapshot {
    return !!value && value.session?.id === sessionId && JSON.stringify(value.scope) === JSON.stringify(capture.scope);
  }
  function checkedReceipt(value: CaptureRedactionOperation | null | undefined, operationId?: string, digest?: string) {
    if (!sessionId || !value) return null;
    const checked = validateCaptureRedactionOperation(value, {
      operationId: operationId ?? value.operationId, captureSessionId: sessionId,
      actionId: action.actionId, sourceAssetId: action.sourceAssetId, proposalDigest: digest ?? value.proposalDigest,
    });
    if (!checked || original && (checked.width !== original.source.width || checked.height !== original.source.height)) return null;
    return checked;
  }
  function accessLost(failure: unknown) {
    if (![401, 403].includes(connectionStatus(failure) ?? 0)) return false;
    if (!live()) return true;
    deniedBinding.current = binding;
    setDeniedFor(binding); setPreview(null); setLoaded(null);
    setError("Sign back in to the original instance to continue.");
    void (async () => {
      try {
        const value = await request<CaptureState>("captureState");
        if (liveBinding.current === binding && matchesCapture(value)) onState(value);
      } catch { /* Retain the last recoverable state if it cannot be read. */ }
      if (liveBinding.current === binding) onAccessLost?.();
    })();
    return true;
  }
  useEffect(() => {
    liveBinding.current = binding;
    deniedBinding.current = null;
    busy.current = false;
    setRecovery(null); setPreview(null); setLoaded(null); setError("");
    setWorking(false); setDeniedFor(null);
    return () => { liveBinding.current = null; };
  }, [binding]);
  useEffect(() => {
    let active = true;
    setPreview(null); setLoaded(null);
    if (!receipt || disabled || !sessionId) return;
    void request<{ dataUrl: string; source?: Dimensions }>("capturePreview", {
      captureSessionId: sessionId, actionId: action.actionId, redactionOperationId: receipt.operationId,
    }).then(value => {
      if (!active || !live()) return;
      if (!/^data:image\/(png|webp|jpeg);base64,/.test(value.dataUrl) || value.dataUrl.length > 2_000_000
        || value.source?.width !== receipt.width || value.source.height !== receipt.height)
        throw new Error("The preview does not match this copy.");
      setPreview({ binding, operationId: receipt.operationId, dataUrl: value.dataUrl });
    }).catch(failure => {
      if (active && !accessLost(failure) && live())
        setError("The copy preview couldn’t load. Retry the preview or keep the original.");
    });
    return () => { active = false; };
  }, [binding, receipt?.operationId, disabled, retry]);
  async function check() {
    if (!control() || busy.current || !sessionId || !pending || !pendingMatches) return;
    const previous = structuredClone(pending);
    busy.current = true; setWorking(true); setError("");
    try {
      const value = await request<CaptureState>("captureCheckRedaction", { captureSessionId: sessionId });
      if (!live()) return;
      if (!matchesCapture(value) || value.redaction?.pending) throw new Error("This copy is still pending.");
      const row = value.redaction?.results.find(item => item.operationId === previous.operationId);
      const raw = canonicalCaptureRedactionProposal({ captureSessionId: sessionId, ...previous.proposal });
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
      const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
      if (!live()) return;
      const checked = checkedReceipt(row, previous.operationId, digest);
      if (row && !checked) throw new Error("This result does not match the original copy.");
      setRecovery({ binding, receipt: checked });
      onState(value);
    } catch (failure) {
      if (!accessLost(failure) && live()) setError("Ossie couldn’t check the copy. Try checking again.");
    } finally {
      if (liveBinding.current === binding) { busy.current = false; setWorking(false); }
    }
  }

  const title = denied ? "Capture access lost" : receipt ? "Redacted copy ready" : working
    ? "Checking redaction status…" : pending ? "Check redaction status"
      : checkedRecovery ? "Copy wasn’t created" : "Redacted copy unavailable";
  useEffect(() => { heading.current?.focus(); }, [binding, title]);
  return <section className="capture-redaction" aria-label="Screenshot redaction recovery">
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {!denied && (receipt ? <>
      <p>Check the redacted area before using this copy. The original stays in the Media Library.</p>
      {currentPreview ? <img className="capture-redaction-preview" src={currentPreview.dataUrl} alt={action.altText || "Redacted screenshot"}
        onLoad={event => {
          if (!control()) return;
          const dimensions = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
          if (annotationImageMatchesSource(receipt, dimensions, dimensions)) {
            setLoaded(receipt.operationId); setError("");
          } else {
            setLoaded(null); setError("The copy preview couldn’t load. Retry the preview or keep the original.");
          }
        }} onError={() => { if (control()) { setLoaded(null); setError("The copy preview couldn’t load. Retry the preview or keep the original."); } }} />
        : !error && <p role="status">Loading redacted copy…</p>}
    </> : pending ? <>
      {!working && <p>{pendingMatches ? "Check whether your redacted copy was saved." : "Open the screenshot you were redacting to check its copy."}</p>}
      {!disabled && pendingMatches && original && <CropStage src={original.dataUrl} altText={action.altText || "Captured screenshot"}
        annotations={[]} source={original.source} previewDimensions={original.previewDimensions} crop={pending.proposal.region}
        regionName="redaction area" opaqueRedaction disabled onBegin={() => {}} onChange={() => {}}
        onCommit={() => {}} onCancel={() => {}} onFailed={() => {}} />}
    </> : <p>Save the draft and open it in Ossie to redact this screenshot.</p>)}
    {error && <p className="field-error" role="alert">{error}</p>}
    {!denied && <div className="capture-redaction-actions">
      {!pending && <IconButton variant="neutral" disabled={disabled || working} onClick={() => { if (control()) onCancel(); }}
        label={receipt ? "Keep original" : "Back to review"}>{receipt ? <X aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}</IconButton>}
      <div className="capture-redaction-next">
        {pending && <IconButton disabled={disabled || working || !pendingMatches} onClick={() => void check()} label="Check redaction status"><RefreshCw aria-hidden="true" /></IconButton>}
        {receipt && <>
          {error && loaded !== receipt.operationId && <IconButton variant="neutral" disabled={disabled || working} onClick={() => {
            if (control()) { setError(""); setRetry(value => value + 1); }
          }} label="Retry copy preview"><RefreshCw aria-hidden="true" /></IconButton>}
          <IconButton disabled={disabled || working || !currentPreview || loaded !== receipt.operationId} onClick={() => {
            if (control() && currentPreview && loaded === receipt.operationId) onSelect(structuredClone(receipt));
          }} label="Use redacted copy"><Check aria-hidden="true" /></IconButton>
        </>}
      </div>
    </div>}
  </section>;
}
