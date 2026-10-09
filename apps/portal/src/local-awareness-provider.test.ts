import { expect, test } from 'bun:test';
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { LocalAwarenessProvider } from './local-awareness-provider';
import { IncomingMessage } from '@hocuspocus/server';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import * as Y from 'yjs';

function fixture(flushDelay: number | false = false) {
  const doc = new Y.Doc(), remoteDoc = new Y.Doc(), remote = new Awareness(remoteDoc);
  const frames: { id: number; clock: number; state: unknown }[][] = [];
  const websocket = new HocuspocusProviderWebsocket({ url: 'ws://127.0.0.1:1', autoConnect: false });
  const provider = new LocalAwarenessProvider({ name: 'owned-presence', document: doc, websocketProvider: websocket, flushDelay,
    onOutgoingMessage: ({ message }) => {
      const wire = new IncomingMessage(message.toUint8Array()); wire.readVarString();
      if (wire.readVarUint() !== 1) return;
      const payload = new IncomingMessage(wire.readVarUint8Array()), count = payload.readVarUint(), clients = [];
      for (let i = 0; i < count; i++) clients.push({ id: payload.readVarUint(), clock: payload.readVarUint(), state: JSON.parse(payload.readVarString()) });
      frames.push(clients);
    } });
  provider.attach();
  function receive() {
    remote.setLocalState({ user: 'remote', caret: { index: 7 } });
    applyAwarenessUpdate(provider.awareness!, encodeAwarenessUpdate(remote, [remoteDoc.clientID]), provider);
  }
  return { doc, remoteDoc, remote, provider, frames, receive,
    close() { provider.destroy(); websocket.destroy(); remote.destroy(); remoteDoc.destroy(); doc.destroy(); } };
}

test('foreign presence remains visible but its real timeout removal is never forwarded', () => {
  const f = fixture();
  try {
    f.receive(); expect(f.provider.awareness!.getStates().get(f.remoteDoc.clientID)).toEqual({ user: 'remote', caret: { index: 7 } });
    expect(f.frames).toEqual([]);
    removeAwarenessStates(f.provider.awareness!, [f.remoteDoc.clientID], 'timeout');
    expect(f.provider.awareness!.getStates().has(f.remoteDoc.clientID)).toBe(false);
    expect(f.frames).toEqual([]);
    f.provider.awareness!.setLocalState({ user: 'local' });
    expect(f.frames.at(-1)).toEqual([{ id: f.doc.clientID, clock: expect.any(Number), state: { user: 'local' } }]);
  } finally { f.close(); }
});

test('mixed updates and heartbeat/null frames carry only the local client, preserving origin', () => {
  const f = fixture();
  try {
    f.receive();
    f.provider.awareness!.setLocalState({ caret: { index: 3 } }); f.frames.length = 0;
    f.provider.awarenessUpdateHandler({ added: [f.remoteDoc.clientID], updated: [f.doc.clientID], removed: [f.remoteDoc.clientID] }, 'timeout');
    expect(f.frames).toEqual([[{ id: f.doc.clientID, clock: expect.any(Number), state: { caret: { index: 3 } } }]]);
    f.provider.awarenessUpdateHandler({ added: [], updated: [f.doc.clientID], removed: [] }, f.provider);
    expect(f.frames).toHaveLength(1);
    f.provider.awareness!.setLocalState({ caret: { index: 3 } });
    expect(f.frames.at(-1)?.[0]?.clock).toBeGreaterThan(f.frames[0]![0]!.clock);
    f.provider.awareness!.setLocalState(null);
    expect(f.frames.at(-1)).toEqual([{ id: f.doc.clientID, clock: expect.any(Number), state: null }]);
  } finally { f.close(); }
});

test('batched local presence and disposal retain owned frames without foreign IDs', async () => {
  const f = fixture(10);
  try {
    f.receive(); f.provider.awareness!.setLocalState({ user: 'local' });
    removeAwarenessStates(f.provider.awareness!, [f.remoteDoc.clientID], 'timeout');
    expect(f.frames).toEqual([]);
    await Bun.sleep(25);
    expect(f.frames).toEqual([[{ id: f.doc.clientID, clock: expect.any(Number), state: { user: 'local' } }]]);
    f.provider.destroy();
    expect(f.frames.at(-1)).toEqual([{ id: f.doc.clientID, clock: expect.any(Number), state: null }]);
    const count = f.frames.length; f.doc.getMap('after-disposal').set('value', 1);
    await Bun.sleep(25); expect(f.frames).toHaveLength(count);
  } finally { f.close(); }
});
