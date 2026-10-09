import { HocuspocusProvider } from '@hocuspocus/provider';

type AwarenessChanges = { added: number[]; updated: number[]; removed: number[] };

/** Presence received from peers is readable, but only this client's presence is writable. */
export class LocalAwarenessProvider extends HocuspocusProvider {
  override awarenessUpdateHandler(changes: AwarenessChanges, origin: unknown) {
    // Yjs expiry also emits remote removals with origin 'timeout'. Forwarding those
    // impersonates another client and correctly fails the server's ownership gate.
    const local = this.document.clientID;
    const owned = {
      added: changes.added.filter(id => id === local),
      updated: changes.updated.filter(id => id === local),
      removed: changes.removed.filter(id => id === local),
    };
    if (!owned.added.length && !owned.updated.length && !owned.removed.length) return;
    super.awarenessUpdateHandler(owned, origin);
  }
}
