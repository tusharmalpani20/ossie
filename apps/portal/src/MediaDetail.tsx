import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, Check, Download, EyeOff, Image as ImageIcon, RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import "./media-detail.css";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { api, ApiError, formErrorMessage } from "./api";
import { beforeNavigateEvent, type NavigationRequest } from "./navigation";
import { MediaRedactionDialog } from "./MediaRedactionDialog";
import {
  mediaBytes,
  mediaOrigin,
  mediaError,
  mediaUnknown,
  type MediaAsset,
} from "./media-types";
export function MediaDetail({
  projectId,
  assetId,
  projectRole,
  authorityError,
  onClose,
  onOpenSource,
  onBusy,
  onSaved,
  onUnavailable,
  checkAuthority,
  finalFocus,
}: {
  projectId: string;
  assetId: string;
  projectRole: string;
  authorityError: string;
  onClose: () => void;
  onOpenSource: (id: string) => void;
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
  onUnavailable: () => void;
  checkAuthority: () => Promise<boolean>;
  finalFocus: () => HTMLElement | null;
}) {
  const path = `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}`;
  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [canDelete, setCanDelete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [proposal, setProposal] = useState({ title: "", altText: "" });
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState<"metadata" | "delete" | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [redacting, setRedacting] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageVersion, setImageVersion] = useState(0);
  const alive = useRef(false);
  const epoch = useRef(0);
  const read = useRef(0);
  const locked = useRef(false);
  const dirty =
    !!asset &&
    (proposal.title !== asset.title || proposal.altText !== asset.altText);
  const live = useRef({ dirty, proposal, unknown, asset });
  live.current = { dirty, proposal, unknown, asset };
  const navigation = useRef<(() => void) | null>(null);
  const attempt = useRef<{ title: string; altText: string } | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const redactTrigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const callbacks = useRef({ onBusy, onSaved, onUnavailable, checkAuthority });
  callbacks.current = { onBusy, onSaved, onUnavailable, checkAuthority };
  function busy(value: boolean) {
    locked.current = value;
    callbacks.current.onBusy(value || live.current.dirty);
  }
  useEffect(() => {
    callbacks.current.onBusy(locked.current || dirty || !!unknown);
  }, [dirty, unknown]);
  function unavailable() {
    locked.current = false;
    live.current.dirty = false;
    live.current.unknown = null;
    busy(false);
    callbacks.current.onUnavailable();
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      read.current++;
    };
  }, []);
  async function load(
    kind: "initial" | "background" | "check" | "delete-review" = "initial",
  ) {
    if (kind === "background" && locked.current) {
      await callbacks.current.checkAuthority();
      return;
    }
    if ((kind === "check" || kind === "delete-review") && pending) return;
    const sequence = ++read.current,
      generation = epoch.current;
    const resolving = kind === "check" || kind === "delete-review";
    if (resolving) {
      busy(true);
      setPending(true);
    } else setLoading(true);
    setError("");
    let unresolved = !!live.current.unknown;
    try {
      // A target 404 alone cannot distinguish deletion from loss of Project authority.
      if (!(await callbacks.current.checkAuthority())) {
        if (alive.current)
          setError(
            "Project access could not be refreshed. Retry before making changes.",
          );
        return;
      }
      const value = await api<{ asset: MediaAsset; canDelete: boolean }>(path);
      if (
        !alive.current ||
        sequence !== read.current ||
        generation !== epoch.current
      )
        return;
      const old = { ...live.current };
      setAsset(value.asset);
      setCanDelete(value.canDelete);
      if (kind === "initial" || (!old.dirty && !old.unknown)) {
        setProposal({ title: value.asset.title, altText: value.asset.altText });
        setNeedsReview(false);
      } else if (
        kind === "background" &&
        old.asset &&
        value.asset.revision !== old.asset.revision
      ) {
        setNeedsReview(true);
        setNotice(
          "Newer saved metadata is available. Your proposal is preserved.",
        );
      }
      if (kind === "check") {
        unresolved = false;
        live.current.unknown = null;
        setUnknown(null);
        setFields({});
        if (
          old.unknown === "metadata" &&
          attempt.current &&
          value.asset.title === attempt.current.title &&
          value.asset.altText === attempt.current.altText
        ) {
          setProposal({
            title: value.asset.title,
            altText: value.asset.altText,
          });
          setNeedsReview(false);
          setNotice("The current saved metadata matches your proposal.");
        } else if (old.unknown === "metadata") {
          setNeedsReview(true);
          setNotice(
            "The saved metadata differs from your proposal. Review both before retrying.",
          );
        } else {
          setNotice(
            "This asset still exists. Review its current usage before retrying deletion.",
          );
          setDeleting(false);
          setNeedsReview(false);
        }
      }
      if (kind === "delete-review") {
        setDeleting(value.canDelete && projectRole !== "member");
        if (!value.canDelete || projectRole === "member")
          setError(
            "Deletion is unavailable for this asset or your current role.",
          );
      }
    } catch (failure) {
      if (
        !alive.current ||
        sequence !== read.current ||
        generation !== epoch.current
      )
        return;
      if (failure instanceof ApiError && failure.status === 404) {
        if (await callbacks.current.checkAuthority()) {
          unresolved = false;
          unavailable();
          return;
        }
      } else if (
        failure instanceof ApiError &&
        [401, 403].includes(failure.status)
      )
        await callbacks.current.checkAuthority();
      if (alive.current) setError(mediaError(failure));
    } finally {
      if (
        alive.current &&
        sequence === read.current &&
        generation === epoch.current
      ) {
        setLoading(false);
        if (resolving) {
          setPending(false);
          busy(unresolved);
        }
      }
    }
  }
  useEffect(() => {
    void load();
  }, [path]);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const fresh = () => {
      if (document.visibilityState === "visible")
        void loader.current("background");
    };
    window.addEventListener("focus", fresh);
    const timer = setInterval(fresh, 30000);
    return () => {
      window.removeEventListener("focus", fresh);
      clearInterval(timer);
    };
  }, [path]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (locked.current || live.current.unknown) {
        event.preventDefault();
        setNotice("Check the asset result before leaving.");
      } else if (live.current.dirty) {
        event.preventDefault();
        navigation.current = (event as NavigationRequest).detail.proceed;
        setDiscard(true);
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (locked.current || live.current.unknown || live.current.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  async function save() {
    if (
      !asset ||
      authorityError ||
      locked.current ||
      unknown ||
      needsReview ||
      !dirty
    )
      return;
    epoch.current++;
    read.current++;
    const generation = epoch.current;
    busy(true);
    setPending(true);
    setError("");
    setNotice("");
    setFields({});
    attempt.current = { ...proposal };
    let unresolved = false;
    try {
      const value = await api<{ asset: MediaAsset }>(`${path}/metadata`, {
        revision: asset.revision,
        ...proposal,
      });
      if (!alive.current || epoch.current !== generation) return;
      setAsset(value.asset);
      setProposal({ title: value.asset.title, altText: value.asset.altText });
      callbacks.current.onSaved();
      setNotice("Media details saved. Original pixels are unchanged.");
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      unresolved = mediaUnknown(failure);
      if (unresolved) {
        setUnknown("metadata");
        live.current.unknown = "metadata";
      }
      if (failure instanceof ApiError) {
        setFields(failure.fields);
        if (failure.status === 409 && failure.data.asset) {
          setAsset(failure.data.asset as MediaAsset);
          setNeedsReview(true);
        }
        if ([401, 403, 404].includes(failure.status))
          await callbacks.current.checkAuthority();
        const field = Object.keys(failure.fields)[0];
        if (field)
          requestAnimationFrame(() =>
            document.getElementById(`media-${field}`)?.focus(),
          );
      }
      if (alive.current)
        setError(
          unresolved
            ? "The save result is unconfirmed. Check saved metadata before retrying."
            : failure instanceof ApiError ? formErrorMessage(failure) : mediaError(failure),
        );
    } finally {
      if (alive.current && epoch.current === generation) {
        setPending(false);
        busy(unresolved);
      }
    }
  }
  async function remove() {
    if (
      !asset ||
      locked.current ||
      unknown ||
      !canDelete ||
      !!authorityError ||
      projectRole === "member"
    )
      return;
    epoch.current++;
    read.current++;
    const generation = epoch.current;
    busy(true);
    setPending(true);
    setError("");
    let unresolved = false;
    try {
      await api(`${path}/delete`, { revision: asset.revision });
      if (!alive.current || epoch.current !== generation) return;
      unavailable();
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      unresolved = mediaUnknown(failure);
      if (unresolved) {
        setUnknown("delete");
        live.current.unknown = "delete";
      } else if (
        failure instanceof ApiError &&
        [409, 404].includes(failure.status)
      ) {
        setNeedsReview(true);
      }
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        await callbacks.current.checkAuthority();
      if (alive.current)
        setError(
          unresolved
            ? "Deletion is unconfirmed. Check asset status before retrying."
            : mediaError(failure),
        );
    } finally {
      if (alive.current && epoch.current === generation) {
        setPending(false);
        busy(unresolved);
      }
    }
  }
  function close() {
    if (locked.current || unknown) return;
    if (dirty) {
      navigation.current = onClose;
      setDiscard(true);
    } else {
      callbacks.current.onBusy(false);
      onClose();
    }
  }
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="media-detail-dialog media-detail-frame" showCloseButton={!pending && !unknown} finalFocus={finalFocus}>
          <header className="media-detail-header">
            <DialogTitle>{asset?.title || asset?.filename || "Media Asset"}</DialogTitle>
            <DialogDescription>Update the title and alt text without changing the image.</DialogDescription>
          </header>
          <div className="media-detail-body">
            {loading && !asset && <div className="collection-skeleton" role="status" aria-label="Loading media details"><div /><div /></div>}
            {authorityError && <div className="ossie-alert" role="alert">Access refresh failed: {authorityError}. Changes are disabled.</div>}
            {error && <p className="ossie-alert" role="alert">{error}</p>}
            {asset && <>
              <div className="media-detail-preview">
                {imageFailed ? <div className="media-detail-preview-error"><p>Preview could not load.</p>
                  <IconButton label="Retry preview" variant="neutral" onClick={() => { setImageFailed(false); setImageVersion((v) => v + 1); }}><RefreshCw aria-hidden="true" /></IconButton>
                </div> : <img key={imageVersion} src={`${path}/thumbnail?v=${imageVersion}`} alt={asset.altText || asset.title || asset.filename}
                  onError={() => { setImageFailed(true); void callbacks.current.checkAuthority(); }} />}
              </div>
              <p className="media-detail-file">{asset.width} × {asset.height} px · {asset.mimeType.replace(/^image\//, "").toUpperCase()} · {mediaBytes(asset.byteSize)}{asset.sourceType === "derivative" && " · Redacted copy"}</p>
              <details className="media-detail-provenance"><summary>Image information</summary>
                <dl><div><dt>Filename</dt><dd>{asset.filename}</dd></div>
                  <div><dt>Source</dt><dd>{mediaOrigin(asset.sourceType)}</dd></div>
                  <div><dt>Added by</dt><dd>{asset.creator.name} · {new Date(asset.createdAt).toLocaleString()}</dd></div></dl>
                {asset.sourceType === "derivative" && <div className="media-detail-source">
                  {asset.source ? <>
                    <span>Original: {asset.source.title}</span>
                    <IconButton label={`View source image: ${asset.source.title}`} variant="neutral" disabled={pending || !!unknown || !!authorityError || dirty}
                      onClick={() => onOpenSource(asset.source!.id)}><ImageIcon aria-hidden="true" /></IconButton>
                    {dirty && <small>Save or discard these metadata changes before opening the original.</small>}
                  </> : <p>The original source is no longer available.</p>}
                  <p>This redacted copy is separate. Other Steps and retained history keep their own image references.</p>
                </div>}
              </details>
              <Field id="media-title" label="Title" error={fields.title}>
                <Input ref={title} id="media-title" value={proposal.title} readOnly={pending || !!unknown} aria-invalid={!!fields.title}
                  aria-describedby={fieldDescription("media-title", undefined, fields.title)} onChange={(event) => setProposal({ ...proposal, title: event.target.value })} />
              </Field>
              <Field id="media-altText" label="Alt text" error={fields.altText}>
                <Textarea id="media-altText" value={proposal.altText} readOnly={pending || !!unknown} aria-invalid={!!fields.altText}
                  aria-describedby={fieldDescription("media-altText", undefined, fields.altText)} onChange={(event) => setProposal({ ...proposal, altText: event.target.value })} />
              </Field>
              <p className="media-detail-usage">{asset.usageCount
                ? `Used in ${asset.usageCount} protected reference${asset.usageCount === 1 ? "" : "s"}. Referenced assets cannot be deleted.`
                : "Unused · no protected references."}</p>
              {needsReview && <section className="media-review"><h3>Current saved metadata</h3><p>Title: {asset.title} · Alt text: {asset.altText || "None"}</p></section>}
            </>}
            {notice && <p role="status">{notice}</p>}
            {pending && <p role="status">Waiting for server confirmation…</p>}
          </div>
          <footer className="media-detail-footer">
            <IconButton label="Back to Media Library" variant="neutral" disabled={pending || !!unknown} onClick={close}><ArrowLeft aria-hidden="true" /></IconButton>
            {authorityError && <IconButton label="Refresh media details" variant="neutral" onClick={() => void load("background")}><RefreshCw aria-hidden="true" /></IconButton>}
            {!asset && !loading && <IconButton label="Retry details" onClick={() => void load()}><RefreshCw aria-hidden="true" /></IconButton>}
            {unknown && <IconButton label={unknown === "metadata" ? "Check saved metadata" : "Check asset status"} disabled={pending} onClick={() => void load("check")}><RefreshCw aria-hidden="true" /></IconButton>}
            {asset && <>
              <IconButton ref={redactTrigger} label="Redact screenshot" variant="neutral"
                disabled={pending || !!authorityError || !!unknown || dirty || imageFailed} onClick={() => setRedacting(true)}><EyeOff aria-hidden="true" /></IconButton>
              <IconButton label={asset.sourceType === "derivative" ? "Download redacted copy" : "Download original"} variant="neutral" nativeButton={false} role="link"
                render={<a className="media-download" href={`${path}/original?download=1`} />}><Download aria-hidden="true" /><span className="sr-only">{asset.sourceType === "derivative" ? "Download redacted copy" : "Download original"}</span></IconButton>
              {projectRole !== "member" && <IconButton ref={deleteTrigger} label={canDelete ? "Delete asset" : "Delete unavailable"} variant="danger"
                disabled={pending || !!authorityError || !!unknown || dirty || !canDelete} onClick={() => void load("delete-review")}><Trash2 aria-hidden="true" /></IconButton>}
              {needsReview && <>
                <IconButton label="Use current values" variant="neutral" disabled={pending || !!unknown} onClick={() => {
                  setProposal({ title: asset.title, altText: asset.altText }); setNeedsReview(false); setError("");
                }}><RotateCcw aria-hidden="true" /></IconButton>
                <IconButton label="Keep my proposal for review" variant="neutral" disabled={pending || !!unknown} onClick={() => { setNeedsReview(false); setError(""); }}><Check aria-hidden="true" /></IconButton>
              </>}
              <IconButton label="Save details" disabled={pending || !!authorityError || !!unknown || needsReview || !dirty} onClick={() => void save()}><Save aria-hidden="true" /></IconButton>
            </>}
          </footer>
        </DialogContent>
      </Dialog>
      {redacting && asset && <MediaRedactionDialog key={asset.id} asset={asset} authorityError={authorityError}
        checkAuthority={checkAuthority} onBusy={busy} onClose={() => setRedacting(false)}
        onOpenCopy={id => onOpenSource(id)} finalFocus={() => redactTrigger.current} />}
      <Dialog open={deleting} onOpenChange={(open) => { if (!open && !pending && !unknown) setDeleting(false); }}>
        <DialogContent className="media-detail-confirmation media-detail-frame" showCloseButton={!pending && !unknown} finalFocus={() =>
          deleteTrigger.current?.isConnected && !deleteTrigger.current.disabled ? deleteTrigger.current : title.current}>
          <header className="media-detail-header"><DialogTitle>Delete {asset?.title || asset?.filename}?</DialogTitle></header>
          <div className="media-detail-body">
            <DialogDescription>This permanently deletes the unused asset and its original file. Protected references are checked again by the server.</DialogDescription>
            {error && <p className="ossie-alert" role="alert">{error}</p>}
            {unknown && <p>The result is unknown; the asset may already be unavailable.</p>}
          </div>
          <footer className="media-detail-footer">
            <IconButton label="Cancel" variant="neutral" disabled={pending || !!unknown} onClick={() => setDeleting(false)}><ArrowLeft aria-hidden="true" /></IconButton>
            {(unknown || needsReview) && <IconButton label="Check asset status" disabled={pending} onClick={() => void load("check")}><RefreshCw aria-hidden="true" /></IconButton>}
            {!unknown && !needsReview && <IconButton label="Delete asset" variant="danger" disabled={pending || !!authorityError || !canDelete || projectRole === "member"} onClick={() => void remove()}><Trash2 aria-hidden="true" /></IconButton>}
          </footer>
        </DialogContent>
      </Dialog>
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent className="media-detail-confirmation media-detail-frame">
          <header className="media-detail-header"><DialogTitle>Discard unsaved media details?</DialogTitle></header>
          <div className="media-detail-body"><DialogDescription>Your title and alt text edits have not been saved.</DialogDescription></div>
          <footer className="media-detail-footer">
            <IconButton label="Keep editing" variant="neutral" onClick={() => setDiscard(false)}><ArrowLeft aria-hidden="true" /></IconButton>
            <IconButton label="Discard and leave" onClick={() => { live.current.dirty = false; callbacks.current.onBusy(false); setDiscard(false); navigation.current?.(); }}><Trash2 aria-hidden="true" /></IconButton>
          </footer>
        </DialogContent>
      </Dialog>
    </>
  );
}
