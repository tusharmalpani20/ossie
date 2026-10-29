import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DocumentLinkCreateProposal,
  DocumentLinkRevokeProposal,
  DocumentLinkRenameProposal,
  DocumentLinkOperation, DemoLinkOperation,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { contentError } from "./content-types";
import { beforeNavigateEvent } from "./navigation";
import {
  type LinkController, type LinkContext, type LinkView,
} from "./link-operation-controller";
const initial = <T extends DocumentLinkOperation | DemoLinkOperation>(): LinkView<T> => ({
  phase: "idle",
  proposal: null,
  operation: null,
  managementDenied: false,
  accessDenied: false,
  absent: false,
  tombstoned: false,
  error: "",
  slugConflict: null,
});
type Runtime<T extends DocumentLinkOperation | DemoLinkOperation> = {
  contentId: string;
  projectId: string;
  controller: LinkController<T>;
  refresh(): Promise<void>;
  manageable: boolean;
  readable: boolean;
};
export type ContentLinksInputs = {
  contentId: string;
  projectId: string;
  open: boolean;
  onAccessLost(): void;
  onBusyChange?(busy: boolean): void;
};
export type ContentLinksAdapter<
  T extends DocumentLinkOperation | DemoLinkOperation,
  R extends { canManage: boolean },
> = {
  createController(contentId: string, projectId: string, context: LinkContext, changed: () => void): LinkController<T>;
  validateReview(raw: unknown, contentId: string, projectId: string): R;
};

/** The controller stays mounted when the Dialog closes, including an exact uncertain UUID. */
export function useContentLinks<
  T extends DocumentLinkOperation | DemoLinkOperation,
  R extends { canManage: boolean },
>(inputs: ContentLinksInputs, adapter: ContentLinksAdapter<T, R>) {
  const callbacks = useRef(inputs);
  callbacks.current = inputs;
  const [online, setOnline] = useState(() => navigator.onLine);
  const network = useRef(online);
  network.current = online;
  const [review, setReview] = useState<R | null>(null);
  const [view, setView] = useState<LinkView<T>>(initial<T>);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [currentVerified, setVerified] = useState(false);
  const runtime = useRef<Runtime<T> | null>(null);
  useEffect(() => {
    const update = () => {
      network.current = navigator.onLine;
      setOnline(navigator.onLine);
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    let alive = true,
      sequence = 0,
      notified = false;
    const belongs = () =>
      alive &&
      callbacks.current.contentId === inputs.contentId &&
      callbacks.current.projectId === inputs.projectId;
    const accessLost = () => {
      if (!belongs()) return;
      current.readable = false;
      current.manageable = false;
      sequence++;
      setReview(null);
      setVerified(false);
      setLoading(false);
      setError("");
      controller.contextChanged();
      if (!notified) {
        notified = true;
        callbacks.current.onAccessLost();
      }
    };
    const controller = adapter.createController(
      inputs.contentId,
      inputs.projectId,
      {
        canRead: () => belongs() && current.readable,
        canManage: () => belongs() && current.manageable,
        online: () => network.current,
      },
      () => {
        if (!belongs()) return;
        setView({ ...controller.view });
        if (controller.view.accessDenied && current.readable) accessLost();
      },
    );
    const current: Runtime<T> = {
      contentId: inputs.contentId,
      projectId: inputs.projectId,
      controller,
      manageable: false,
      readable: true,
      refresh: async () => {
        if (!belongs() || !current.readable) return;
        const attempt = ++sequence;
        setLoading(true);
        setError("");
        try {
          const raw = await api<unknown>(
            `/api/contents/${encodeURIComponent(inputs.contentId)}/links`,
          );
          if (!belongs() || attempt !== sequence) return;
          const next = adapter.validateReview(
            raw,
            inputs.contentId,
            inputs.projectId,
          );
          current.manageable = next.canManage;
          setReview(next);
          setVerified(true);
          controller.permissionsReviewed();
        } catch (failure) {
          if (!belongs() || attempt !== sequence) return;
          setVerified(false);
          if (
            failure instanceof ApiError &&
            [401, 404].includes(failure.status)
          )
            accessLost();
          else {
            if (failure instanceof ApiError && failure.status === 403) {
              current.manageable = false;
              controller.contextChanged();
            }
            setError(contentError(failure));
          }
        } finally {
          if (belongs() && attempt === sequence) setLoading(false);
        }
      },
    };
    runtime.current = current;
    setReview(null);
    setView(initial<T>());
    setVerified(false);
    setError("");
    setLoading(false);
    const blocked = () =>
      ["pending", "unknown"].includes(controller.view.phase);
    const guard = (event: Event) => {
      if (blocked()) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (blocked()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive = false;
      sequence++;
      controller.destroy();
      if (runtime.current === current) runtime.current = null;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [inputs.contentId, inputs.projectId, adapter]);
  const refresh = useCallback(async () => {
    await runtime.current?.refresh();
  }, []);
  useEffect(() => {
    if (inputs.open) void refresh();
  }, [inputs.open, inputs.contentId, inputs.projectId, refresh]);
  const busy = view.phase === "pending" || view.phase === "unknown";
  useEffect(() => {
    callbacks.current.onBusyChange?.(busy);
  }, [busy]);
  useEffect(() => () => callbacks.current.onBusyChange?.(false), []);
  const mutate = async (
    action: "create" | "revoke" | "rename" | "check",
    value?: DocumentLinkCreateProposal | DocumentLinkRevokeProposal | DocumentLinkRenameProposal,
  ) => {
    const current = runtime.current;
    if (!current || (action !== "check" && (!currentVerified || loading)))
      return;
    // A rename/revoke may reveal a newer Link revision. Require a fresh list before
    // its previous reviewed state can authorize another mutation.
    if (action === "revoke" || action === "rename") setVerified(false);
    const result =
      action === "create"
        ? await current.controller.create(value as DocumentLinkCreateProposal)
        : action === "revoke"
          ? await current.controller.revoke(value as DocumentLinkRevokeProposal)
          : action === "rename"
            ? await current.controller.rename(value as DocumentLinkRenameProposal)
            : await current.controller.check();
    if (runtime.current !== current || !current.readable) return;
    if (result) {
      setVerified(false);
      await current.refresh();
    } else if (action === "revoke" || action === "rename") {
      setVerified(false);
    }
  };
  const matching =
    runtime.current?.contentId === inputs.contentId &&
    runtime.current?.projectId === inputs.projectId;
  return {
    review: matching ? review : null,
    view: matching ? view : initial<T>(),
    online,
    loading,
    error,
    currentVerified,
    busy,
    refresh,
    canManage:
      matching &&
      !!review?.canManage &&
      currentVerified &&
      !loading &&
      !view.managementDenied &&
      !view.accessDenied &&
      !view.tombstoned,
    create: (value: DocumentLinkCreateProposal) => mutate("create", value),
    revoke: (value: DocumentLinkRevokeProposal) => mutate("revoke", value),
    rename: (value: DocumentLinkRenameProposal) => mutate("rename", value),
    check: () => mutate("check"),
    dismiss: () => runtime.current?.controller.dismissError(),
  };
}
