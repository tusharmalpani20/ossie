import { ApiError, type api } from "./api";
import { demoPublicationRequest, type DemoPublicationRequest } from "./demo-publication-response";

export type LinkDuplicateRequestDeadline = (expire: () => void) => () => void;
const defaultDeadline: LinkDuplicateRequestDeadline = expire => {
  const timer = setTimeout(expire, 30_000);
  return () => clearTimeout(timer);
};

/** Duplicate requests retain the existing fixed-kind Create/status protocol. */
export function createLinkDuplicateRequest(
  request: DemoPublicationRequest = demoPublicationRequest,
  deadline: LinkDuplicateRequestDeadline = defaultDeadline,
): typeof api {
  return async <T>(path: string, body?: unknown): Promise<T> => {
    const controller = new AbortController();
    let expire!: (error: ApiError) => void;
    const timedOut = new Promise<never>((_, reject) => { expire = reject; });
    const cancelDeadline = deadline(() => {
      controller.abort();
      // A timed-out POST may have committed. Status zero preserves its UUID for GET recovery.
      expire(new ApiError("The Duplicate Link request timed out before its result could be confirmed."));
    });
    try {
      if (controller.signal.aborted) return await timedOut;
      return await Promise.race([
        request<T>(path, body, { signal: controller.signal }), timedOut,
      ]);
    }
    finally { cancelDeadline(); }
  };
}
