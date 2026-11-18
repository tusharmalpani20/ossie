const pollIntervalMs = 2_000;
const keepAliveMs = 4_000;
const stalledStreamMs = 30_000;
const encoder = new TextEncoder();

type ToolListStream = { response: Response; notify(): void; close(): void | Promise<void> };

const sessionIdleMs = 30 * 60_000;
const sessionLimit = 1024;
const sessionLimitPerAccount = 32;

export function legacyToolSessions() {
  const sessions = new Map<string, {
    accountId: string; authorizationId: string; connectionId: string; abort: AbortController; expiresAt: number;
  }>();
  function remove(id: string) {
    sessions.get(id)?.abort.abort();
    sessions.delete(id);
  }
  return {
    issue(accountId: string, connectionId: string, authorizationId: string) {
      const now = Date.now();
      let own = 0;
      for (const [id, session] of sessions) {
        if (session.expiresAt <= now) remove(id);
        else if (session.accountId === accountId) own++;
      }
      if (sessions.size >= sessionLimit || own >= sessionLimitPerAccount) return;
      const id = crypto.randomUUID();
      sessions.set(id, { accountId, connectionId, authorizationId, abort: new AbortController(), expiresAt: now + sessionIdleMs });
      return id;
    },
    get(id: string, connectionId: string, authorizationId: string) {
      const session = sessions.get(id);
      if (session?.connectionId !== connectionId || session.authorizationId !== authorizationId) return;
      if (session.expiresAt <= Date.now()) { remove(id); return; }
      session.expiresAt = Date.now() + sessionIdleMs;
      return session.abort.signal;
    },
    remove,
    close() {
      for (const id of sessions.keys()) remove(id);
    },
  };
}

export function legacyToolListStream(): ToolListStream {
  let send: ((frame: string) => void) | undefined;
  let timer: ReturnType<typeof setInterval>;
  const close = () => { clearInterval(timer); send = undefined; };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      send = frame => controller.enqueue(encoder.encode(frame));
      send(": connected\n\n");
      timer = setInterval(() => send?.(": keepalive\n\n"), keepAliveMs);
    },
    cancel: close,
  });
  return {
    response: new Response(body, { headers: { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } }),
    notify: () => send?.('event: message\ndata: {"jsonrpc":"2.0","method":"notifications/tools/list_changed"}\n\n'),
    close,
  };
}

export async function monitorToolList(
  source: ToolListStream, initial: string, read: () => Promise<string>,
  signal: AbortSignal, release: () => void,
) {
  const { response } = source;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store, no-transform");
  if (!response.body || !response.headers.get("Content-Type")?.startsWith("text/event-stream")) {
    await source.close();
    release();
    return new Response(response.body, { status: response.status, headers });
  }
  const reader = response.body.getReader();
  let closed = false;
  let checking = false;
  let catalogue = initial;
  let lastDelivery = Date.now();
  let stop: () => void;
  let timer: ReturnType<typeof setInterval> | undefined;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    signal.removeEventListener("abort", stop);
    void reader.cancel().catch(() => {});
    void Promise.resolve(source.close()).catch(() => {});
    release();
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stop = () => {
        if (closed) return;
        controller.close();
        cleanup();
      };
      if (signal.aborted) { stop(); return; }
      signal.addEventListener("abort", stop, { once: true });
      timer = setInterval(async () => {
        if (Date.now() - lastDelivery > stalledStreamMs) { stop(); return; }
        if (checking) return;
        checking = true;
        try {
          const current = await read();
          if (closed || current === catalogue) return;
          catalogue = current;
          source.notify();
        } catch {
          // Expired or revoked bearers must open a fresh authenticated stream.
          stop();
        } finally {
          checking = false;
        }
      }, pollIntervalMs);
    },
    async pull(controller) {
      try {
        const next = await reader.read();
        if (closed) return;
        if (next.done) { stop(); return; }
        lastDelivery = Date.now();
        controller.enqueue(next.value);
      } catch {
        stop();
      }
    },
    cancel: cleanup,
  }, { highWaterMark: 0 });
  headers.delete("Content-Length");
  return new Response(body, { status: response.status, headers });
}
