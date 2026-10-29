import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { reconnectDraftProvider } from "./draft-reconnect";

function fixture() {
  const events = new EventEmitter();
  const socket = { readyState: WebSocket.OPEN as number };
  const calls: string[] = [];
  const websocket = { webSocket: socket as typeof socket | null, status: "connected", on: events.on.bind(events), off: events.off.bind(events) };
  const local = { pending: [new Uint8Array([1, 2])], document: {}, undo: [{}] };
  const state = {
    configuration: { websocketProvider: websocket },
    isSynced: true,
    hasUnsyncedChanges: true,
    disconnect() { calls.push("disconnect"); },
    async connect() { calls.push("connect"); },
    ...local,
  };
  const provider = state as unknown as HocuspocusProvider;
  const check = async () => { calls.push("authority"); return true; };
  const close = () => { socket.readyState = WebSocket.CLOSED; websocket.status = "disconnected"; events.emit("close"); };
  return { provider, state, socket, websocket, calls, check, close, events, local };
}

test("unconfirmed live connection closes before reconnect without replacing retained work", async () => {
  const f = fixture(), attempt = reconnectDraftProvider(f.provider, f.check, () => true);
  await Promise.resolve();
  expect(f.calls).toEqual(["authority", "disconnect"]);
  f.close(); await attempt;
  expect(f.calls).toEqual(["authority", "disconnect", "authority", "connect"]);
  expect(f.state.document).toBe(f.local.document);
  expect(f.state.pending).toBe(f.local.pending);
  expect(f.state.undo).toBe(f.local.undo);
  expect(f.events.listenerCount("close")).toBe(0);
});

test("a healthy saved connection is not interrupted after its authority check", async () => {
  const f = fixture(); f.state.hasUnsyncedChanges = false;
  await reconnectDraftProvider(f.provider, f.check, () => true);
  expect(f.calls).toEqual(["authority"]);
});

test("an open socket with incomplete sync also needs a fresh handshake", async () => {
  const f = fixture(); f.state.hasUnsyncedChanges = false; f.state.isSynced = false;
  const attempt = reconnectDraftProvider(f.provider, f.check, () => true);
  await Promise.resolve(); f.close(); await attempt;
  expect(f.calls).toEqual(["authority", "disconnect", "authority", "connect"]);
});

test("repeated clicks share one authority/close/connect attempt", async () => {
  const f = fixture();
  const first = reconnectDraftProvider(f.provider, f.check, () => true);
  const second = reconnectDraftProvider(f.provider, f.check, () => true);
  expect(second).toBe(first);
  await Promise.resolve(); f.close(); await Promise.all([first, second]);
  expect(f.calls).toEqual(["authority", "disconnect", "authority", "connect"]);
});

test("authority loss or replaced scope during check never closes or reconnects", async () => {
  const f = fixture();
  await reconnectDraftProvider(f.provider, f.check, () => false);
  expect(f.calls).toEqual(["authority"]);
});

test("a caught access-read failure resolving void cannot renew unconfirmed authority", async () => {
  const f = fixture(); let authorityConfirmed = true;
  const check = async () => {
    authorityConfirmed = false;
    try { throw new Error("network unavailable"); }
    catch { /* The room check retains an error and resolves without throwing. */ }
  };
  await reconnectDraftProvider(f.provider, async () => { await check(); return authorityConfirmed; }, () => true);
  expect(f.calls).toEqual([]);
  expect(f.state.pending).toBe(f.local.pending);
});

test("revocation or scope replacement while closing prevents a new connection", async () => {
  const f = fixture(); let current = true;
  const attempt = reconnectDraftProvider(f.provider, f.check, () => current);
  await Promise.resolve(); current = false; f.close(); await attempt;
  expect(f.calls).toEqual(["authority", "disconnect"]);
});

test("authority must be confirmed again after closing, not inherited from the first read", async () => {
  const f = fixture(); let reads = 0;
  const check = async () => { f.calls.push("authority"); return ++reads === 1; };
  const attempt = reconnectDraftProvider(f.provider, check, () => true);
  await Promise.resolve(); f.close(); await attempt;
  expect(f.calls).toEqual(["authority", "disconnect", "authority"]);
  expect(f.state.pending).toBe(f.local.pending);
});

test("disconnected transport cancels old retry scheduling before reconnect", async () => {
  const f = fixture(); f.websocket.webSocket = null; f.websocket.status = "disconnected";
  await reconnectDraftProvider(f.provider, f.check, () => true);
  expect(f.calls).toEqual(["authority", "disconnect", "authority", "connect"]);
});

test("failed authority checks release the attempt for a later explicit retry", async () => {
  const f = fixture();
  await expect(reconnectDraftProvider(f.provider, async () => { throw new Error("offline"); }, () => true)).rejects.toThrow("offline");
  expect(f.calls).toEqual([]);
  f.state.hasUnsyncedChanges = false;
  await reconnectDraftProvider(f.provider, f.check, () => true);
  expect(f.calls).toEqual(["authority"]);
});

test("a socket that will not close times out safely and can be retried", async () => {
  const f = fixture();
  await expect(reconnectDraftProvider(f.provider, f.check, () => true)).rejects.toThrow("did not close");
  expect(f.calls).toEqual(["authority", "disconnect"]);
  expect(f.events.listenerCount("close")).toBe(0);
  expect(f.state.pending).toBe(f.local.pending);
  const attempt = reconnectDraftProvider(f.provider, f.check, () => true);
  await Promise.resolve(); f.close(); await attempt;
  expect(f.calls).toEqual(["authority", "disconnect", "authority", "disconnect", "authority", "connect"]);
}, 10_000);
