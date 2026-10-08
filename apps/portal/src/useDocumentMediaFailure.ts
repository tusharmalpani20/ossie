import { useLayoutEffect, useRef } from "react";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";

type Inputs = {
  actorUserId: string;
  content: Pick<ContentReceipt["content"], "id" | "projectId" | "generation">;
  onAccessLost: () => void;
};

/** Image failures may finish after Back/reopen has replaced their editor. */
export function useDocumentMediaFailure({ actorUserId, content, onAccessLost }: Inputs) {
  const key = JSON.stringify([actorUserId, content.projectId, content.id, content.generation]);
  const binding = useRef({ key });
  if (binding.current.key !== key) binding.current = { key };
  const owner = binding.current;
  const lifetime = useRef({ live: true, epoch: 0 });
  const callback = useRef(onAccessLost);
  callback.current = onAccessLost;
  useLayoutEffect(() => {
    lifetime.current.live = true;
    // Retire during the unmount commit, before the parent can reopen an editor.
    return () => { lifetime.current.live = false; lifetime.current.epoch++; };
  }, []);

  return async function mediaFailure(reason: unknown): Promise<boolean> {
    const epoch = lifetime.current.epoch;
    const current = () => lifetime.current.live && lifetime.current.epoch === epoch && binding.current === owner;
    if (!current()) return false;
    if (reason instanceof ApiError && reason.status === 401) { callback.current(); return true; }
    try {
      await api<ContentReceipt>(`/api/contents/${encodeURIComponent(content.id)}`);
    } catch (authority) {
      if (!current()) return false;
      if (authority instanceof ApiError && [401, 403, 404, 410].includes(authority.status)) { callback.current(); return true; }
      throw authority;
    }
    // A permitted Content read leaves the image's existing retry state intact.
    return false;
  };
}
