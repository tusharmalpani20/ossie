import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DocumentCrop } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowUpRight, Check, Plus, RefreshCw, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { CropStage } from "./CropStage";
import { beforeNavigateEvent } from "./navigation";
import type { MediaAsset } from "./media-types";
import { ProjectMediaRedactionController } from "./project-media-redaction-controller";
import "./media-redaction.css";

export function MediaRedactionDialog({ asset, authorityError, checkAuthority, onBusy, onClose, onOpenCopy, finalFocus, demo }: {
  asset: Pick<MediaAsset, "id" | "projectId" | "width" | "height" | "title" | "altText">;
  demo?: { unavailable: string; validCopy: (copy: MediaAsset) => boolean };
  authorityError: string;
  checkAuthority: () => Promise<boolean>;
  onBusy?: (busy: boolean) => void;
  onClose: () => void;
  onOpenCopy: (assetId: string, asset: MediaAsset) => void;
  finalFocus: () => HTMLElement | null | false;
}) {
  const [, redraw] = useState(0);
  const [region, setRegion] = useState<DocumentCrop | null>(null);
  const [discard, setDiscard] = useState(false);
  const [image, setImage] = useState({ version: 0, loaded: false, failed: false });
  const lastRegion = useRef<DocumentCrop | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const checkButton = useRef<HTMLButtonElement>(null);
  const controller = useRef<ProjectMediaRedactionController | null>(null);
  const callbacks = useRef({ checkAuthority, onBusy, onOpenCopy });
  callbacks.current = { checkAuthority, onBusy, onOpenCopy };
  const view = controller.current?.view;
  const blocked = !!controller.current?.blocked;
  const unknown = view?.phase === "unknown" || view?.phase === "checking";
  const disabled = blocked || !!authorityError || !!demo?.unavailable || !image.loaded;
  const reviewCopy = view?.phase === "saved" && demo?.validCopy(view.asset) ? view.asset : null;
  const unsavedArea = !!demo && !!region && view?.phase !== "saved";
  useEffect(() => {
    if (!unsavedArea) return;
    const guard = (event: Event) => {
      event.preventDefault();
      if (!controller.current?.blocked) setDiscard(true);
    };
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [unsavedArea]);
  useEffect(() => {
    if (reviewCopy) callbacks.current.onOpenCopy(reviewCopy.id, reviewCopy);
  }, [reviewCopy]);
  const source = `/api/projects/${encodeURIComponent(asset.projectId)}/media/${encodeURIComponent(asset.id)}/original?v=${image.version}`;

  useEffect(() => {
    const instance = new ProjectMediaRedactionController(asset.projectId, () => {
      callbacks.current.onBusy?.(instance.blocked);
      redraw(value => value + 1);
    });
    controller.current = instance;
    return () => {
      instance.destroy();
      controller.current = null;
      callbacks.current.onBusy?.(false);
    };
  }, [asset.projectId]);
  useLayoutEffect(() => {
    if (view?.phase === "unknown") checkButton.current?.focus({ preventScroll: true });
    else if (view?.phase) heading.current?.focus({ preventScroll: true });
  }, [view?.phase]);

  function close() {
    if (controller.current?.blocked) return;
    if (unsavedArea) setDiscard(true);
    else onClose();
  }

  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="media-detail-frame media-redaction-dialog sm:max-w-[48rem]" showCloseButton={!blocked}
      initialFocus={heading} finalFocus={finalFocus}>
      <header className="media-detail-header">
        <DialogTitle ref={heading} tabIndex={-1}>{view?.phase === "saved" ? "Redacted copy saved" : "Redact screenshot"}</DialogTitle>
        <DialogDescription>{view?.phase === "saved"
          ? demo ? "Review the redacted copy before applying it." : "The copy is in the Media Library. Use Replace screenshot in the editor to apply it."
          : "Draw over what you want to hide. The black area shows how the redacted copy will look."}</DialogDescription>
      </header>
      {view?.phase === "saved" && demo && !reviewCopy &&
        <p className="media-detail-body" role="alert">Couldn’t verify the saved copy. Your screen hasn’t changed. Close and check the Media Library.</p>}
      {view?.phase === "saved" && !demo && (
        <footer className="media-detail-footer media-redaction-actions">
          <IconButton label="Done" variant="neutral" onClick={close}><Check aria-hidden="true" /></IconButton>
          <IconButton label="Open redacted copy" onClick={() => onOpenCopy(view.asset.id, view.asset)}>
            <ArrowUpRight aria-hidden="true" />
          </IconButton>
        </footer>
      )}
      {view?.phase !== "saved" && <>
        <div className="media-detail-body">
          {authorityError && <p className="ossie-alert" role="alert">Couldn’t refresh Project access.</p>}
          {image.failed ? (
            <div className="media-detail-preview-error">
              <p role="alert">Couldn’t load the source image.</p>
              <IconButton label="Try again" variant="neutral" disabled={blocked} onClick={async () => {
                if (await callbacks.current.checkAuthority())
                  setImage(value => ({ version: value.version + 1, loaded: false, failed: false }));
              }}><RefreshCw aria-hidden="true" /></IconButton>
            </div>
          ) : (
            <div className="media-redaction-image" style={{ maxWidth: `calc(52dvh * ${asset.width / asset.height})` }}>
              <CropStage regionName="redaction area" opaqueRedaction src={source} altText={asset.altText || asset.title}
                annotations={[]} crop={region} source={asset} disabled={disabled}
                onBegin={() => { lastRegion.current = region; }}
                onChange={setRegion} onCommit={() => { lastRegion.current = null; }}
                onCancel={() => { setRegion(lastRegion.current); lastRegion.current = null; }}
                onLoaded={() => setImage(value => ({ ...value, loaded: true }))}
                onFailed={() => {
                  setImage(value => ({ ...value, loaded: false, failed: true }));
                  void callbacks.current.checkAuthority();
                }} />
            </div>
          )}
          {!blocked && <div className="media-redaction-area-actions">
            <IconButton label={region ? "Clear area" : "Add area"} variant="neutral" disabled={disabled}
              onClick={() => setRegion(region ? null : { x: 0.25, y: 0.25, width: 0.5, height: 0.5 })}>
              {region ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
            </IconButton>
          </div>}
          {demo ? <>
            <p>The original stays in the private Media Library and history. Other screens and existing shared versions won’t change.</p>
            {demo.unavailable && <p role="alert">{demo.unavailable}</p>}
          </> : <p>The Media Library keeps the original and the redacted copy.</p>}
          {view?.phase === "removed" && <p role="status">The redacted copy was removed. Review the area and try again.</p>}
          {unknown && <p role="status">Check whether the redacted copy was saved before trying again.</p>}
          {view?.phase === "absent" && <p role="status">The copy wasn’t saved. Review the area and try again.</p>}
          {view?.phase === "failed" && <p role="alert">Couldn’t save the copy. Check access or try again.</p>}
        </div>
        <footer className="media-detail-footer media-redaction-actions" data-alone={unknown || undefined}>
          {!unknown && <IconButton label="Cancel" variant="neutral" disabled={blocked} onClick={close}>
            <ArrowLeft aria-hidden="true" />
          </IconButton>}
          {unknown
            ? <IconButton ref={checkButton} label={view?.phase === "checking" ? "Checking…" : "Check if saved"}
                disabled={view?.phase === "checking"} onClick={() => void controller.current?.check()}>
                <RefreshCw aria-hidden="true" />
              </IconButton>
            : <IconButton label={view?.phase === "pending" ? "Saving…" : "Save redacted copy"} disabled={disabled || !region} onClick={() => {
                if (region) void controller.current?.create(asset.id, region);
              }}><Check aria-hidden="true" /></IconButton>}
        </footer>
      </>}
      {discard && !blocked && <Dialog open onOpenChange={open => { if (!open) setDiscard(false); }}>
        <DialogContent>
          <DialogTitle>Discard this redaction?</DialogTitle>
          <DialogDescription>The selected area will be lost. Your screenshot will stay unchanged.</DialogDescription>
          <div className="demo-dialog-actions">
            <Button variant="neutral" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button variant="danger" onClick={onClose}>Discard changes</Button>
          </div>
        </DialogContent>
      </Dialog>}
    </DialogContent>
  </Dialog>;
}
