import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { ContentReceipt } from "./content-types";
import { navigate, useBrowserLocation } from "./navigation";
import { createDemoPreviewSnapshotController, type DemoPreviewSnapshotState } from "./demo-preview-snapshot";

/** Keep the editor runtime mounted; only the private viewer snapshot is disposable. */
export function useDemoPreview({ receipt, eligible, canEnter, onDenied, onGenerationChanged, boundary }: {
  receipt: ContentReceipt; eligible: boolean; canEnter: () => boolean; onDenied: () => void; onGenerationChanged: () => void; boundary: () => void;
}) {
  const route = useBrowserLocation();
  const params = new URLSearchParams(route.split("?")[1]);
  const requested = params.get("contentId") === receipt.content.id && params.get("demoPreview") === "1";
  const [state, setState] = useState<DemoPreviewSnapshotState>({ status: "idle" });
  const callbacks = useRef({ eligible, canEnter, onDenied, onGenerationChanged, boundary });
  callbacks.current = { eligible, canEnter, onDenied, onGenerationChanged, boundary };
  const handled = useRef(false);
  const alive = useRef(true);
  const currentController = useRef<ReturnType<typeof createDemoPreviewSnapshotController> | null>(null);
  const controller: ReturnType<typeof createDemoPreviewSnapshotController> = useMemo(() => createDemoPreviewSnapshotController({
    identity: { contentId: receipt.content.id, projectId: receipt.content.projectId, generation: receipt.content.generation },
    load: () => api<ContentReceipt>(`/api/contents/${encodeURIComponent(receipt.content.id)}`),
    canEnter: () => isCurrent() && callbacks.current.eligible && callbacks.current.canEnter(),
    onState: next => { if (!isCurrent()) return; setState(next); if (next.status === "stale") callbacks.current.onGenerationChanged(); },
    onDenied: () => { if (isCurrent()) callbacks.current.onDenied(); },
  }), [receipt.content.id, receipt.content.projectId, receipt.content.generation]);
  currentController.current = controller;
  // Parent actor/Project keys retire the hook. Held callbacks must not restart
  // its canceled controller or navigate the replacement editor's current URL.
  function isCurrent() { return alive.current && currentController.current === controller; }
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; controller.cancel(); };
  }, [controller]);
  useEffect(() => {
    if (!requested) { handled.current = false; controller.cancel(); return; }
    // A direct private URL waits for the authenticated room's initial sync.
    if (eligible && !handled.current) {
      handled.current = true;
      callbacks.current.boundary();
      void controller.load();
    }
  }, [requested, eligible, controller]);
  function changeRoute(open: boolean) {
    const url = new URL(location.href);
    // Preview-only deep links also return to the editor after closing Preview.
    url.searchParams.set("contentEdit", "1");
    if (open) url.searchParams.set("demoPreview", "1");
    else url.searchParams.delete("demoPreview");
    navigate(url.pathname + url.search);
  }
  return {
    requested, state,
    open() { if (isCurrent() && callbacks.current.eligible) { callbacks.current.boundary(); changeRoute(true); } },
    close() { if (!isCurrent()) return; controller.cancel(); changeRoute(false); },
    reload() { if (!isCurrent()) return Promise.resolve(); callbacks.current.boundary(); return controller.load(); },
  };
}
