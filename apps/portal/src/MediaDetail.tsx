import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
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
  onSaved: (asset: MediaAsset) => void;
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
      callbacks.current.onSaved(value.asset);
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
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          className="media-detail-dialog"
          showCloseButton={!pending && !unknown}
          finalFocus={finalFocus}
        >
          <DialogTitle>
            {asset?.title || asset?.filename || "Media Asset"}
          </DialogTitle>
          <DialogDescription>
            {asset?.sourceType === "derivative"
              ? "Project-owned redacted copy."
              : "Project-owned original."}{" "}
            Metadata edits do not change its pixels.
          </DialogDescription>
          {loading && !asset && (
            <div
              className="collection-skeleton"
              role="status"
              aria-label="Loading media details"
            >
              <div />
              <div />
            </div>
          )}
          {authorityError && (
            <div className="ossie-alert" role="alert">
              Access refresh failed: {authorityError}. Changes are disabled.
              <Button variant="neutral" onClick={() => void load("background")}>
                Refresh media details
              </Button>
            </div>
          )}
          {error && (
            <p className="ossie-alert" role="alert">
              {error}
            </p>
          )}
          {asset && (
            <>
              <div className="media-detail-preview">
                {imageFailed ? (
                  <div>
                    <p>Preview could not load.</p>
                    <Button
                      variant="neutral"
                      onClick={() => {
                        setImageFailed(false);
                        setImageVersion((v) => v + 1);
                      }}
                    >
                      Retry preview
                    </Button>
                  </div>
                ) : (
                  <img
                    key={imageVersion}
                    src={`${path}/thumbnail?v=${imageVersion}`}
                    alt={asset.altText || asset.title || asset.filename}
                    onError={() => {
                      setImageFailed(true);
                      void callbacks.current.checkAuthority();
                    }}
                  />
                )}
              </div>
              <dl className="media-metadata">
                <div>
                  <dt>Dimensions</dt>
                  <dd>
                    {asset.width} × {asset.height} px
                  </dd>
                </div>
                <div>
                  <dt>
                    {asset.sourceType === "derivative" ? "File" : "Original"}
                  </dt>
                  <dd>
                    {asset.mimeType} · {mediaBytes(asset.byteSize)}
                  </dd>
                </div>
                <div>
                  <dt>Source</dt>
                  <dd>{mediaOrigin(asset.sourceType)}</dd>
                </div>
                <div>
                  <dt>Added by</dt>
                  <dd>
                    {asset.creator.name} ·{" "}
                    {new Date(asset.createdAt).toLocaleString()}
                  </dd>
                </div>
              </dl>
              {asset.sourceType === "derivative" && (
                <p className="content-note">
                  This is a separate redacted Media Asset.{" "}
                  {asset.source ? (
                    <>
                      <Button
                        variant="neutral"
                        disabled={
                          pending || !!unknown || !!authorityError || dirty
                        }
                        onClick={() => onOpenSource(asset.source!.id)}
                      >
                        View source image: {asset.source.title}
                      </Button>
                      {dirty && (
                        <small>
                          Save or discard these metadata changes before opening
                          the original.
                        </small>
                      )}
                    </>
                  ) : (
                    "The original source is no longer available."
                  )}{" "}
                  Other Steps and retained history keep their own image
                  references.
                </p>
              )}
              <p>Title and alt text edits leave the original file unchanged.</p>
              <Field id="media-title" label="Title" error={fields.title}>
                <Input
                  ref={title}
                  id="media-title"
                  value={proposal.title}
                  readOnly={pending || !!unknown}
                  aria-invalid={!!fields.title}
                  aria-describedby={fieldDescription(
                    "media-title",
                    undefined,
                    fields.title,
                  )}
                  onChange={(event) =>
                    setProposal({ ...proposal, title: event.target.value })
                  }
                />
              </Field>
              <Field id="media-altText" label="Alt text" error={fields.altText}>
                <Textarea
                  id="media-altText"
                  value={proposal.altText}
                  readOnly={pending || !!unknown}
                  aria-invalid={!!fields.altText}
                  aria-describedby={fieldDescription(
                    "media-altText",
                    undefined,
                    fields.altText,
                  )}
                  onChange={(event) =>
                    setProposal({ ...proposal, altText: event.target.value })
                  }
                />
              </Field>
              <p>
                {asset.usageCount
                  ? `Used in ${asset.usageCount} protected reference${asset.usageCount === 1 ? "" : "s"}. Referenced assets cannot be deleted.`
                  : "Unused · no protected references."}
              </p>
              {needsReview && (
                <section className="media-review">
                  <h3>Current saved metadata</h3>
                  <p>
                    Title: {asset.title} · Alt text: {asset.altText || "None"}
                  </p>
                  <div className="media-actions">
                    <Button
                      variant="neutral"
                      disabled={pending || !!unknown}
                      onClick={() => {
                        setProposal({
                          title: asset.title,
                          altText: asset.altText,
                        });
                        setNeedsReview(false);
                        setError("");
                      }}
                    >
                      Use current values
                    </Button>
                    <Button
                      variant="neutral"
                      disabled={pending || !!unknown}
                      onClick={() => {
                        setNeedsReview(false);
                        setError("");
                      }}
                    >
                      Keep my proposal for review
                    </Button>
                  </div>
                </section>
              )}
              <div className="media-actions">
                <Button
                  disabled={
                    pending ||
                    !!authorityError ||
                    !!unknown ||
                    needsReview ||
                    !dirty
                  }
                  onClick={() => void save()}
                >
                  Save details
                </Button>
                <a
                  className="media-download"
                  href={`${path}/original?download=1`}
                >
                  {asset.sourceType === "derivative"
                    ? "Download redacted copy"
                    : "Download original"}
                </a>
                {projectRole !== "member" && (
                  <Button
                    ref={deleteTrigger}
                    variant="danger"
                    disabled={
                      pending ||
                      !!authorityError ||
                      !!unknown ||
                      dirty ||
                      !canDelete
                    }
                    onClick={() => void load("delete-review")}
                  >
                    {canDelete ? "Delete asset" : "Delete unavailable"}
                  </Button>
                )}
              </div>
            </>
          )}
          {notice && <p role="status">{notice}</p>}
          {pending && <p role="status">Waiting for server confirmation…</p>}
          {unknown && (
            <Button disabled={pending} onClick={() => void load("check")}>
              {unknown === "metadata"
                ? "Check saved metadata"
                : "Check asset status"}
            </Button>
          )}
          {!asset && !loading && (
            <Button onClick={() => void load()}>Retry details</Button>
          )}
          <Button
            variant="neutral"
            disabled={pending || !!unknown}
            onClick={close}
          >
            Back to Media Library
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={deleting}
        onOpenChange={(open) => {
          if (!open && !pending && !unknown) setDeleting(false);
        }}
      >
        <DialogContent
          showCloseButton={!pending && !unknown}
          finalFocus={() =>
            deleteTrigger.current?.isConnected &&
            !deleteTrigger.current.disabled
              ? deleteTrigger.current
              : title.current
          }
        >
          <DialogTitle>Delete {asset?.title || asset?.filename}?</DialogTitle>
          <DialogDescription>
            This removes the unused asset and its original file. Deletion cannot
            be undone. Protected references are checked again by the server.
          </DialogDescription>
          {error && (
            <p className="ossie-alert" role="alert">
              {error}
            </p>
          )}
          {unknown && (
            <p>The result is unknown; the asset may already be unavailable.</p>
          )}
          <div className="media-actions">
            <Button
              variant="neutral"
              disabled={pending || !!unknown}
              onClick={() => setDeleting(false)}
            >
              Cancel
            </Button>
            {(unknown || needsReview) && (
              <Button disabled={pending} onClick={() => void load("check")}>
                Check asset status
              </Button>
            )}
            {!unknown && !needsReview && (
              <Button
                variant="danger"
                disabled={
                  pending ||
                  !!authorityError ||
                  !canDelete ||
                  projectRole === "member"
                }
                onClick={() => void remove()}
              >
                Delete asset
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent>
          <DialogTitle>Discard unsaved media details?</DialogTitle>
          <DialogDescription>
            Your title and alt text edits have not been saved.
          </DialogDescription>
          <div className="media-actions">
            <Button variant="neutral" onClick={() => setDiscard(false)}>
              Keep editing
            </Button>
            <Button
              onClick={() => {
                live.current.dirty = false;
                callbacks.current.onBusy(false);
                setDiscard(false);
                navigation.current?.();
              }}
            >
              Discard and leave
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
