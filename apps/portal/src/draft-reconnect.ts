import type { HocuspocusProvider } from "@hocuspocus/provider";

const attempts = new WeakMap<HocuspocusProvider, Promise<void>>();

function closeSocket(provider: HocuspocusProvider): Promise<void> {
  const websocket = provider.configuration.websocketProvider;
  const socket = websocket.webSocket;
  if (!socket || socket.readyState === WebSocket.CLOSED) {
    provider.disconnect();
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      websocket.off("close", closed);
      if (error) reject(error);
      else resolve();
    };
    const closed = () => finish();
    const timer = setTimeout(() => finish(new Error("The previous Draft connection did not close. Retry connecting; your local changes remain here.")), 5_000);
    websocket.on("close", closed);
    // The provider keeps its Y.Doc. Its next state-vector handshake reconciles
    // batched/unacknowledged edits; never reset counters or replace local state.
    try { provider.disconnect(); }
    catch (error) { finish(error instanceof Error ? error : new Error("The Draft connection could not close.")); }
  });
}

/** One explicit recovery attempt per provider; retained authority guards survive closing. */
export function reconnectDraftProvider(
  provider: HocuspocusProvider,
  check: () => Promise<boolean>,
  current: () => boolean,
): Promise<void> {
  const existing = attempts.get(provider);
  if (existing) return existing;
  const attempt = (async () => {
    if (!(await check()) || !current()) return;
    const websocket = provider.configuration.websocketProvider;
    // A successful authority read may have resolved the only uncertainty. Do
    // not interrupt an already synchronized connection with no pending edits.
    if (websocket.status === "connected" && provider.isSynced && !provider.hasUnsyncedChanges) return;
    // connect() alone is a no-op on an open socket, even with missing ACKs.
    // Wait for close so old confirmations cannot confirm the new handshake.
    await closeSocket(provider);
    // Closing itself starts the room's access refresh. Confirm again after
    // that boundary; a stale/caught HTTP result is never authority to reopen.
    if (current() && await check() && current()) await provider.connect();
  })();
  attempts.set(provider, attempt);
  const clear = () => { if (attempts.get(provider) === attempt) attempts.delete(provider); };
  void attempt.then(clear, clear);
  return attempt;
}
