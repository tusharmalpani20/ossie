import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { DocumentCrop, DocumentRedactionStatus } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Check, Plus, RefreshCw, X } from "lucide-react";
import { AnnotationHistory } from "./annotation-history";
import { CropStage } from "./CropStage";
import { beforeNavigateEvent } from "./navigation";
import { RedactionSaveController } from "./redaction-save-controller";
import "./document-inline-redaction.css";

export function DocumentInlineRedaction({
  contentId,
  projectId,
  generation,
  stepId,
  connected,
  stale,
  authority,
  onDenied,
  onAccepted,
  onClose,
  onDone,
  onReconnect,
}: {
  contentId: string;
  projectId: string;
  generation: number;
  stepId: string;
  connected: boolean;
  stale: boolean;
  authority: () => Promise<"allowed" | "stale" | "denied">;
  onDenied: () => void;
  onAccepted: (result: DocumentRedactionStatus) => Promise<void>;
  onClose: () => void;
  onDone: () => void;
  onReconnect: () => void;
}) {
  const [, invalidate] = useState(0);
  const [imageVersion, setImageVersion] = useState(0);
  const [loadedSource, setLoadedSource] = useState("");
  const [failedSource, setFailedSource] = useState("");
  const [accessError, setAccessError] = useState("");
  const regionHistory = useRef(new AnnotationHistory<DocumentCrop | null>(null));
  const controller = useRef<RedactionSaveController | null>(null);
  const callbacks = useRef({ authority, onDenied, onAccepted, onDone, onReconnect });
  callbacks.current = { authority, onDenied, onAccepted, onDone, onReconnect };
  const view = controller.current?.view;
  const review = view?.review;
  const region = regionHistory.current.value;
  const blocked = !!controller.current?.blocked;
  const source = review
    ? `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(review.step.assetId)}/original?v=${imageVersion}`
    : "";
  const imageFailed = !!source && source === failedSource;
  const canEdit = connected && !stale && !accessError && !imageFailed && !!source &&
    source === loadedSource && view?.phase === "ready";

  useEffect(() => {
    let stopped = false;
    let authorityRead = 0;
    regionHistory.current = new AnnotationHistory<DocumentCrop | null>(null);
    setAccessError("");
    const instance = new RedactionSaveController(
      contentId,
      generation,
      stepId,
      () => invalidate(version => version + 1),
      () => callbacks.current.authority(),
      result => callbacks.current.onAccepted(result),
      undefined,
      () => callbacks.current.onDenied(),
    );
    controller.current = instance;
    void instance.review();
    const guard = (event: Event) => {
      if (instance.blocked) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!instance.blocked) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const refreshAccess = async () => {
      const sequence = ++authorityRead;
      try {
        const result = await callbacks.current.authority();
        if (stopped || sequence !== authorityRead) return;
        if (result === "denied") {
          instance.clear();
          callbacks.current.onDenied();
          return;
        }
        setAccessError(result === "stale" ? "The Draft changed. Reopen this screenshot to edit it." : "");
      } catch {
        if (!stopped && sequence === authorityRead) setAccessError("Could not verify access. Try again.");
      }
    };
    const timer = window.setInterval(() => void refreshAccess(), 30000);
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("focus", refreshAccess);
    return () => {
      stopped = true;
      instance.destroy();
      controller.current = null;
      window.clearInterval(timer);
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("focus", refreshAccess);
    };
  }, [contentId, generation, projectId, stepId]);

  async function finish(action: "save" | "check") {
    const current = controller.current;
    if (!current) return;
    if (action === "check") {
      await current.check();
    } else if (canEdit && review && region) {
      const { altText, decorative, title } = review.step;
      await current.save({
        region,
        altText: decorative || altText.trim() ? altText : title.trim() || "Redacted screenshot",
        decorative,
      });
    }
    if (controller.current === current && current.view.phase === "saved") {
      if (!current.view.currentMatches) callbacks.current.onReconnect();
      callbacks.current.onDone();
    }
  }

  function retry() {
    if (blocked) return;
    regionHistory.current = new AnnotationHistory<DocumentCrop | null>(null);
    setAccessError("");
    setImageVersion(version => version + 1);
    void controller.current?.review();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || blocked) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (canEdit && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) regionHistory.current.redo();
      else regionHistory.current.undo();
      invalidate(version => version + 1);
    }
  }

  function changeRegion(next: DocumentCrop | null) {
    if (!canEdit) return;
    regionHistory.current.change(next);
    invalidate(version => version + 1);
  }

  return <section className="document-inline-redaction" aria-label="Redact screenshot" onKeyDown={handleKeyDown}
    style={review ? { maxInlineSize: review.source.width + 2 } : undefined}>
    {review && !imageFailed && (view.phase !== "loading" || blocked) && (
      <div className="document-inline-redaction-stage">
        <CropStage key={source} src={source} altText={review.step.decorative ? "" : review.step.altText || review.step.title}
          source={review.source} annotations={[]} crop={region} disabled={!canEdit}
          regionName="redaction area" opaqueRedaction onBegin={() => regionHistory.current.begin()}
          onChange={changeRegion} onCommit={() => regionHistory.current.commit()}
          onCancel={() => {
            regionHistory.current.cancel();
            invalidate(version => version + 1);
          }} onLoaded={() => setLoadedSource(source)} onFailed={() => setFailedSource(source)} />
      </div>
    )}
    <div className="document-inline-redaction-actions">
      <div className="document-inline-redaction-status">
        {view?.phase === "pending" ? <span role="status">Saving redaction…</span>
          : view?.error || accessError || imageFailed ? <span role="alert">{view?.error || accessError || "Could not load the screenshot."}</span>
          : view?.phase === "loading" || review && source !== loadedSource ? <span role="status">Loading screenshot…</span>
          : !connected ? <span role="status">Reconnect to save.</span>
          : stale ? <span role="status">The Draft changed. Reopen this screenshot to edit it.</span>
          : region ? <span>Saving creates a redacted copy{review?.step.annotations.length ? " and clears this Step’s marks" : ""}. The original stays in the Media Library.</span>
          : <span>{review?.step.crop ? "Draw on the full screenshot. The saved crop stays in place." : "Drag over the area you want to redact."}</span>}
      </div>
      {!region && canEdit && <IconButton label="Add redaction area" variant="neutral" onClick={() => {
        regionHistory.current.begin();
        changeRegion({ x: .25, y: .25, width: .5, height: .5 });
        regionHistory.current.commit();
      }}><Plus aria-hidden="true" /></IconButton>}
      <IconButton label="Cancel redaction" variant="neutral" disabled={blocked} onClick={onClose}><X aria-hidden="true" /></IconButton>
      {view?.phase === "unknown" ? <IconButton label="Check redaction save" disabled={view.checking} onClick={() => void finish("check")}><RefreshCw aria-hidden="true" /></IconButton>
        : !connected && !blocked ? <IconButton label="Reconnect" onClick={onReconnect}><RefreshCw aria-hidden="true" /></IconButton>
        : !blocked && (view?.phase === "failed" || imageFailed || accessError) && !stale
          ? <IconButton label="Retry redaction review" onClick={retry}><RefreshCw aria-hidden="true" /></IconButton>
          : region && <IconButton label="Save redaction" disabled={!canEdit} onClick={() => void finish("save")}><Check aria-hidden="true" /></IconButton>}
    </div>
  </section>;
}
