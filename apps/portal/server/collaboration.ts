import { validateCaptureDestination, type CaptureBatchProposal } from '@ossie/shared';
import { prepareStepScreenshotCaptureTarget } from './step-screenshot-capture-target';
import { prepareStepScreenshotCaptureAttachment } from './step-screenshot-capture-return';
import { captureReadNotAborted } from './capture-destination-source';
import { commitExistingCaptureFinish } from './capture-existing-finish';
import { captureBatchProposal, commitCaptureBatchOperation, readCaptureBatchOperation, readCaptureBatchSource } from './capture-batch-operations';
import type {DemoTextNoteSaveProposal} from '@ossie/shared';
import {readDemoTextNoteSaveOperation,commitDemoTextNoteSaveOperation} from './demo-text-note-saves';
import type {DemoTextNoteProposal} from '@ossie/shared';
import {readDemoTextNoteOperation,commitDemoTextNoteOperation} from './demo-text-note-operations';
import type {DemoHighlightSaveProposal} from '@ossie/shared';
import {readDemoHighlightSaveOperation,commitDemoHighlightSaveOperation} from './demo-highlight-saves';
import type {DemoHighlightProposal} from '@ossie/shared';
import {readDemoHighlightOperation,commitDemoHighlightOperation} from './demo-highlight-operations';
import type {DemoCtaSaveProposal} from '@ossie/shared';
import {readDemoCtaSaveOperation,commitDemoCtaSaveOperation} from './demo-cta-saves';
import { readDemoScreenReplacementOperation, commitDemoScreenReplacementOperation } from './demo-screen-replacements';
import { readDemoScreenCropOperation, commitDemoScreenCropOperation } from './demo-screen-crops';
import type { DemoScreenCropProposal } from '@ossie/shared';
import { readContentRecoveryCollection } from './content-recovery-store';
import { reviewContentDuplicate, readContentDuplicateOperation, commitContentDuplicate } from './content-duplication-store';
import { contentDuplicateProposal, type ContentDuplicateProposal } from './content-duplication-validation';
import type { ContentRecoveryQuery } from '@ossie/shared';
import type { DemoScreenReplacementProposal } from '@ossie/shared';
import type {DemoGuideProposal} from '@ossie/shared';
import {readDemoGuideOperation,commitDemoGuideOperation} from './demo-guide-operations';
import type {DemoCtaProposal} from '@ossie/shared';
import {readDemoCtaOperation,commitDemoCtaOperation} from './demo-cta-operations';
import {readDemoGuideDestinationOperation,commitDemoGuideDestinationOperation} from './demo-guide-destinations';
import type {DemoGuideDestinationProposal} from '@ossie/shared';
import type {DemoChapterMoveProposal} from '@ossie/shared';
import {readDemoChapterMoveOperation,commitDemoChapterMoveOperation} from './demo-chapter-moves';
import {readDemoScreenMoveOperation,commitDemoScreenMoveOperation} from './demo-screen-moves';
import type {DemoScreenMoveProposal} from '@ossie/shared';
import {readDemoChapterOperation,commitDemoChapterOperation} from './demo-chapter-operations';
import type {DemoChapterProposal} from '@ossie/shared';
import {readDemoScreenOperation,commitDemoScreenOperation} from "./demo-screen-operations";
import type {DemoScreenProposal} from "@ossie/shared";
import { readDocumentGifOperation, commitDocumentGifOperation } from "./document-gif-operations";
import type { DocumentGifProposal } from "@ossie/shared";
import { readDocumentDividerOperation, commitDocumentDividerOperation } from "./document-divider-operations";
import type { DocumentDividerProposal } from "@ossie/shared";
import { readDocumentHeaderOperation, commitDocumentHeaderOperation } from "./document-header-operations";
import type { DocumentHeaderProposal } from "@ossie/shared";
import { readDocumentStepOperation, commitDocumentStepOperation } from "./document-step-operations";
import type { DocumentStepProposal } from "@ossie/shared";
import { readDocumentCalloutOperation, commitDocumentCalloutOperation } from "./document-callout-operations";
import type { DocumentCalloutProposal } from "@ossie/shared";
import { readDocumentRedactionHistory, commitDocumentRedactionHistory } from "./document-redaction-history";
import type { DocumentRedactionHistoryProposal } from "@ossie/shared";
import { readDocumentAttachmentHistory, commitDocumentAttachmentHistory } from "./document-attachment-history";
import type { DocumentAttachmentHistoryProposal } from "@ossie/shared";
import { readDocumentRemovalHistory, commitDocumentRemovalHistory } from "./document-removal-history";
import type { DocumentRemovalHistoryProposal } from "@ossie/shared";
import { readDocumentReplacementHistory, commitDocumentReplacementHistory } from "./document-replacement-history";
import type { DocumentReplacementHistoryProposal } from "@ossie/shared";
import { readDocumentAnnotationHistory, commitDocumentAnnotationHistory } from "./document-annotation-history";
import type { DocumentAnnotationHistoryProposal } from "@ossie/shared";
import { reviewDocumentAttachment, readDocumentAttachment, commitDocumentAttachment } from "./document-attachments";
import type { DocumentAttachmentProposal } from "@ossie/shared";
import { reviewDocumentRemoval, readDocumentRemoval, commitDocumentRemoval } from "./document-removals";
import type { DocumentRemovalProposal } from "@ossie/shared";
import { reviewDocumentReplacement, readDocumentReplacement, commitDocumentReplacement } from "./document-replacements";
import type { DocumentReplacementProposal } from "@ossie/shared";
import { reviewDocumentRedaction, readDocumentRedaction, commitDocumentRedaction } from "./document-redactions";
import type { DocumentRedactionProposal } from "@ossie/shared";
import { reviewDocumentAnnotations, readDocumentAnnotations, commitDocumentAnnotations, type AnnotationGuard } from "./document-annotations";
import type { DocumentAnnotationProposal } from "@ossie/shared";
import { reviewContentRestore, readContentRestore, commitContentRestore, type RestoreGuard } from "./document-restore";
import type { DocumentRestoreProposal } from "@ossie/shared";
import { mediaStorageConfig, type MediaStorageOptions } from "./media-storage";
import type { SQL } from "bun";
import * as Y from "yjs";
import { removeAwarenessStates } from "y-protocols/awareness";
import { Hocuspocus, IncomingMessage, type Connection, type Document, type WebSocketLike } from "@hocuspocus/server";
import crossws from "crossws/adapters/bun";
import type { Peer } from "crossws";
import { ApiError, assertCurrentSession, authenticatedMutation, requirePortalOrigin, type Session } from "./core";
import { contentAccess } from "./content-store";
import { readPortalSession } from "./portal-session";
import { acquireCollaborationLease } from "./collaboration-lease";
import { commitCollaborationUpdate, loadCollaborationDraft } from "./collaboration-store";
import { commitDocumentTextOperation, readDocumentTextOperation, type TextProposal } from "./document-text-operations";
import { commitDocumentMove, readDocumentMove, type MoveProposal } from "./document-moves";
import { commitDocumentSectionMove, readDocumentSectionMove, type SectionMoveProposal } from "./document-section-moves";
import { commitDocumentSectionOperation, readDocumentSectionOperation, type SectionProposal } from "./document-section-operations";
import { stampDraftPresence } from "./collaboration-presence";
import { CONTENT_DELETED_CLOSE_CODE, validateContentDeleteProposal, validateContentRestoreProposal,
  type ContentLifecycleKind, type ContentDeleteProposal, type ContentRestoreProposal } from '@ossie/shared';
import { reviewContentLifecycle } from './content-lifecycle-review';
import { readContentLifecycleOperation, commitContentLifecycle } from './content-lifecycle-mutations';

const MAX_FRAME = 2 * 1024 * 1024 + 8192;
const MAX_QUEUE = 4 * 1024 * 1024;
const ROOM_LIMIT = 64;
const CONNECTION_LIMIT = 128;
const MCP_ROOM_PENDING_LIMIT = 8;
const denied = () => ({ code: 4003, reason: "This Draft is unavailable. Check your access and reconnect." });
type Scope = { auth: Session; contentId: string; generation: number; name: string; connectionId: string };
type Gate = { scope: Scope; peer: Peer; client: ReturnType<Hocuspocus<Scope>["handleConnection"]> | null;
  closed: boolean; outgoing: Promise<void>; queuedBytes: number; queuedCount: number;
  incomingBytes: number; incomingCount: number; clients: Set<number> };
type Room = { revision: number | null; tail: Promise<void>; pending: number };

/** One process owns rooms; every accepted edit commits before Hocuspocus applies it. */
export async function createCollaboration(db: SQL, origin?: string, storageOptions?: MediaStorageOptions) {
  const storage = mediaStorageConfig(storageOptions);
  const gates = new Set<Gate>();
  const rooms = new Map<string, Room>();
  const moveRequests = new Map<string, Promise<void>>();
  let moveRequestCount = 0, closing = false;
  const releaseMessage = new WeakMap<Connection<Scope>, () => void>();
  const closeGate = (gate: Gate, code = 4003, reason = denied().reason) => {
    if (gate.closed) return;
    gate.closed = true;
    gate.peer.close(code, reason);
  };
  const lease = await acquireCollaborationLease(db, () => {
    for (const gate of gates) closeGate(gate, 1013, "Draft collaboration is temporarily unavailable. Retry later.");
  });
  function assertOpenGate(scope: Scope) {
    if (closing || ![...gates].some(gate => gate.scope.connectionId === scope.connectionId && !gate.closed)) throw denied();
  }
  async function liveConnectionOwner(scope: Scope) {
    assertOpenGate(scope);
    if (!lease) throw denied();
    await lease.check();
    assertOpenGate(scope);
  }
  async function authorize(scope: Scope, send?: () => void) {
    if (!lease) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
    await lease.check();
    return authenticatedMutation(db, scope.auth, async tx => {
      const content = await contentAccess(tx, scope.auth, scope.contentId);
      if (content.generation !== scope.generation) throw new ApiError(409, "This Draft changed. Reopen it before editing.");
      await assertCurrentSession(tx, scope.auth);
      await lease.check();
      // Send while permission locks still serialize this recipient with revocation.
      send?.();
      return content;
    });
  }
  function room(name: string) {
    let entry = rooms.get(name);
    if (!entry) {
      if (rooms.size >= ROOM_LIMIT) throw new ApiError(503, "Draft collaboration is busy. Retry later.");
      entry = { revision: null, tail: Promise.resolve(), pending: 0 };
      rooms.set(name, entry);
    }
    return entry;
  }
  function reserveRoom(name: string, maxPending = Infinity) {
    const entry = room(name), previous = entry.tail;
    if (entry.pending >= maxPending) throw new ApiError(503, "Draft collaboration is busy. Retry later.");
    entry.pending++;
    let resolve!: () => void;
    entry.tail = new Promise<void>(done => { resolve = done; });
    let released = false;
    return { entry, previous, release() {
      if (released) return; released = true;
      entry.pending--; resolve();
      if (!entry.pending && !hocuspocus.documents.has(name) && !hocuspocus.loadingDocuments.has(name)) rooms.delete(name);
    } };
  }
  async function inRoom<T>(name: string, work: (entry: Room) => Promise<T>, maxPending?: number) {
    const queue = reserveRoom(name, maxPending);
    await queue.previous;
    try { await lease?.check(); if (!lease) throw new ApiError(503,"Draft collaboration is temporarily unavailable."); return await work(queue.entry); }
    finally { queue.release(); }
  }
  /** Share room serialization before SQL locks; commit before touching the live Document. */
  async function mutateRoom<T extends {content:Record<string,unknown>;update:Uint8Array|null}>(auth:Session,contentId:string,generation:number,commit:(revision:number)=>Promise<T>) {
    const name=`draft:${contentId}:${generation}`,document=hocuspocus.documents.get(name);
    if(!document||document.isLoading||hocuspocus.unloadingDocuments.has(name))return inRoom(name,async()=>{
      // Cold state must not disclose whether an unauthorized target is loaded.
      await loadCollaborationDraft(db,auth,contentId,generation,()=>lease!.check());
      throw new ApiError(503,"Reconnect to this Draft before changing its structure.");
    });
    // Public lifecycle pin survives disconnect while the command awaits SQL.
    document.addDirectConnection();
    try{return await inRoom(name,async entry=>{
      if(entry.revision===null)throw new ApiError(503,"Reconnect before changing Draft structure.");
      const result=await commit(entry.revision);entry.revision=result.content.revision as number;
      if(result.update)Y.applyUpdate(document,result.update,{source:"local",context:{auth},skipStoreHooks:true});
      const {update,...response}=result;return response;
    });}finally{
      document.removeDirectConnection();if(hocuspocus.shouldUnloadDocument(document))await hocuspocus.unloadDocument(document);
    }
  }
  /** Screenshot actions share lifecycle pinning; stores decide cold replay vs new mutation. */
  async function mutateScreenshotRoom<T extends { content: { revision: number }; update: Uint8Array | null }>(
    auth: Session | null, contentId: string, generation: number, commit: (revision: number | null) => Promise<T>,
    afterApply?: (document: Document, result: T) => void, maxPending?: number) {
    const name = `draft:${contentId}:${generation}`;
    return inRoom(name, async entry => {
      // Settle public lifecycle before SQL locks; pin through durable commit and
      // fanout, even if the last socket disconnects while tenant locks wait.
      await hocuspocus.loadingDocuments.get(name);
      await hocuspocus.unloadingDocuments.get(name);
      const document = hocuspocus.documents.get(name);
      document?.addDirectConnection();
      try {
        const revision = document && !document.isLoading ? entry.revision : null;
        const result = await commit(revision), { update, ...outcome } = result;
        if (update && document) {
          entry.revision = result.content.revision;
          const context = auth ? { auth } : {};
          Y.applyUpdate(document, update, { source: "local", context, skipStoreHooks: true });
          afterApply?.(document, result);
        }
        return outcome;
      } finally {
        if (document) {
          document.removeDirectConnection();
          if (hocuspocus.shouldUnloadDocument(document)) await hocuspocus.unloadDocument(document);
        }
      }
    }, maxPending);
  }
  /** Copies read saved SQL state after the source room tail, with no source mutation/fanout. */
  async function savedSourceRoom<T>(contentId: string, generation: number, work: (revision: number | null) => Promise<T>) {
    const name = `draft:${contentId}:${generation}`;
    return inRoom(name, async entry => {
      await hocuspocus.loadingDocuments.get(name)?.catch(() => undefined);
      await hocuspocus.unloadingDocuments.get(name)?.catch(() => undefined);
      const document = hocuspocus.documents.get(name);
      document?.addDirectConnection();
      try { return await work(document && !document.isLoading ? entry.revision : null); }
      finally {
        if (document) {
          document.removeDirectConnection();
          if (hocuspocus.shouldUnloadDocument(document)) await hocuspocus.unloadDocument(document);
        }
      }
    });
  }
  const hocuspocus = new Hocuspocus<Scope>({
    quiet: true, debounce: 1000, maxDebounce: 1000, unloadImmediately: true,
    maxUnauthenticatedQueueSize: MAX_FRAME, maxUnauthenticatedQueueMessages: 16,
    maxPendingDocuments: 1, timeout: 30000, flushDelay: false,
    async onAuthenticate({ context, documentName, token }) {
      if (token || context.name !== documentName) throw denied();
      try { await authorize(context); } catch { throw denied(); }
      assertOpenGate(context);
      room(documentName);
      return context;
    },
    async onTokenSync({ context, token }) {
      if (token) throw denied();
      try { await authorize(context); } catch { throw denied(); }
      assertOpenGate(context);
      return context;
    },
    async onLoadDocument({ context, documentName, document }) {
      try {
        await authorize(context);
        assertOpenGate(context);
        const loaded = await loadCollaborationDraft(db, context.auth, context.contentId, context.generation,
          () => liveConnectionOwner(context), true);
        assertOpenGate(context);
        room(documentName).revision = loaded.revision;
        Y.applyUpdate(document, loaded.state);
      } catch {
        // A lifecycle operation may already own this tail while awaiting loading.
        // Removing its entry would let a later operation bypass that reservation.
        if (!rooms.get(documentName)?.pending) rooms.delete(documentName);
        throw denied();
      }
    },
    async beforeHandleMessage({ context, documentName, document, connection, update }) {
      const queue = reserveRoom(documentName);
      await queue.previous;
      const release = queue.release;
      releaseMessage.set(connection, release);
      try {
        assertOpenGate(context);
        if (update.byteLength > MAX_FRAME) throw denied();
        await authorize(context);
        assertOpenGate(context);
        const parsed = new IncomingMessage(update);
        parsed.readVarString();
        if (parsed.readVarUint() === 1) {
          const encoded = parsed.readVarUint8Array();
          if (encoded.byteLength > 4096) throw denied();
          const awareness = new IncomingMessage(encoded);
          const count = awareness.readVarUint();
          if (count > 1) throw denied();
          const gate = [...gates].find(item => item.scope.connectionId === context.connectionId)!;
          for (let index = 0; index < count; index++) {
            const clientId = awareness.readVarUint();
            awareness.readVarUint(); // Awareness clock, managed by y-protocols.
            const json = awareness.readVarString();
            if (json.length > 2048 || !Number.isSafeInteger(clientId) || clientId < 0 || clientId > 0xffffffff
              || gate.clients.size && !gate.clients.has(clientId)
              || [...gates].some(other => other !== gate && other.clients.has(clientId))) throw denied();
            const state: unknown = JSON.parse(json);
            if (state !== null && (typeof state !== "object" || Array.isArray(state))) throw denied();
            gate.clients.add(clientId);
            if (state === null) removeAwarenessStates(document.awareness, [clientId], { source: "connection", connection });
          }
        }
      } catch {
        releaseMessage.delete(connection);
        release();
        throw denied();
      }
    },
    async afterHandleMessage({ connection, context, update }) {
      releaseMessage.get(connection)?.();
      releaseMessage.delete(connection);
      const gate = [...gates].find(item => item.scope.connectionId === context.connectionId);
      if (gate) { gate.incomingBytes = Math.max(0, gate.incomingBytes - update.byteLength); gate.incomingCount = Math.max(0, gate.incomingCount - 1); }
    },
    async beforeSync({ context, documentName, type, payload }) {
      assertOpenGate(context);
      if (type === 0) return;
      if (![1, 2].includes(type) || payload.byteLength > MAX_FRAME) throw denied();
      const entry = room(documentName);
      if (entry.revision === null) throw denied();
      try {
        await lease!.check();
        const receipt = await commitCollaborationUpdate(db, context.auth, context.contentId, context.generation, payload,
          entry.revision, () => liveConnectionOwner(context), storage);
        entry.revision = receipt.revision;
      } catch { throw denied(); }
    },
    async beforeHandleAwareness({ context, states, connection }) {
      if (!context || !connection) throw denied();
      try { await authorize(context); } catch { throw denied(); }
      const gate = [...gates].find(item => item.scope.connectionId === context.connectionId);
      if (!gate || gate.closed) throw denied();
      // Hocuspocus 4.7 decodes into a scratch Awareness whose own empty local
      // state is also present. Only the raw-validated client's state is allowed.
      for (const clientId of states.keys()) if (!gate.clients.has(clientId)) states.delete(clientId);
      if (states.size > 1) throw denied();
      for (const [clientId, state] of states) {
        if (!Number.isSafeInteger(clientId) || clientId < 0 || gate.clients.size && !gate.clients.has(clientId)) throw denied();
        // A connection owns one awareness client; arbitrary peer impersonation is rejected.
        if ([...gates].some(other => other !== gate && other.clients.has(clientId))) throw denied();
        gate.clients.add(clientId);
        try { states.set(clientId, stampDraftPresence(state, context.auth)); }
        catch { throw denied(); }
      }
    },
    // The default delayed store is intentionally not another database writer.
    async onStoreDocument() {},
    async afterUnloadDocument({ documentName }) { if (!rooms.get(documentName)?.pending) rooms.delete(documentName); },
  });
  const adapter = crossws({ hooks: {
    async upgrade(request) {
      try {
        if (closing) throw new ApiError(503,"Draft collaboration is temporarily unavailable.");
        const url = new URL(request.url);
        const matched = /^\/api\/collaboration\/([0-7][0-9A-HJKMNP-TV-Z]{25})\/([1-9][0-9]{0,8})$/.exec(url.pathname);
        if (!matched || url.search || request.method !== "GET") throw new ApiError(404, "This Draft is unavailable.");
        requirePortalOrigin(request, origin);
        if (gates.size >= CONNECTION_LIMIT) throw new ApiError(503, "Draft collaboration is busy. Retry later.");
        const auth = await readPortalSession(db, request);
        if (!auth) throw new ApiError(401, "Sign in to continue.");
        const scope = { auth, contentId: matched[1]!, generation: Number(matched[2]), name: `draft:${matched[1]}:${matched[2]}`, connectionId: crypto.randomUUID() };
        await authorize(scope);
        if (closing) throw new ApiError(503,"Draft collaboration is temporarily unavailable.");
        return { context: { scope } };
      } catch (error) {
        return new Response(error instanceof ApiError ? error.message : "Draft collaboration is temporarily unavailable.",
          { status: error instanceof ApiError ? error.status : 503, headers: { "Cache-Control": "no-store" } });
      }
    },
    open(peer) {
      // Authorization awaits must not let simultaneous upgrades bypass the cap.
      if (closing || gates.size >= CONNECTION_LIMIT) { peer.close(1013, "Draft collaboration is busy. Retry later."); return; }
      const scope = peer.context.scope as Scope;
      const gate: Gate = { scope, peer, client: null, closed: false, outgoing: Promise.resolve(), queuedBytes: 0, queuedCount: 0,
        incomingBytes: 0, incomingCount: 0, clients: new Set() };
      gates.add(gate);
      peer.context.gate = gate;
      const socket: WebSocketLike = {
        get readyState() { return gate.closed ? 3 : peer.websocket.readyState ?? 3; },
        close(code, reason) { closeGate(gate, code, reason); },
        send(data) {
          if (gate.closed) return;
          if (!(data instanceof Uint8Array) || data.byteLength > MAX_FRAME) { closeGate(gate); return; }
          const bytes = data.slice();
          gate.queuedBytes += bytes.byteLength; gate.queuedCount++;
          if (gate.queuedBytes > MAX_QUEUE || gate.queuedCount > 64) { closeGate(gate, 1013, "Draft collaboration is busy. Retry later."); return; }
          // Hocuspocus fan-out is synchronous; this ordered gate freshly authorizes
          // even idle recipients before any private sync, awareness or saved ACK.
          gate.outgoing = gate.outgoing.then(async () => {
            if (gate.closed) return;
            await authorize(scope, () => {
              if (gate.closed) return;
              const sent = peer.send(bytes);
              if (typeof sent !== "number" || sent <= 0)
                closeGate(gate, 1013, "Draft collaboration is busy. Retry later.");
            });
          }).catch(() => closeGate(gate)).finally(() => { gate.queuedBytes -= bytes.byteLength; gate.queuedCount--; });
        },
      };
      gate.client = hocuspocus.handleConnection(socket, peer.request, scope);
    },
    message(peer, message) {
      const gate = peer.context.gate as Gate;
      if (!gate || gate.closed) return;
      try {
        const bytes = message.uint8Array();
        if (bytes.byteLength > MAX_FRAME) throw denied();
        const parsed = new IncomingMessage(bytes);
        const rawName = parsed.readVarString();
        if (rawName.length > 180 || rawName.split("\0")[0] !== gate.scope.name) throw denied();
        const type = parsed.readVarUint();
        if (![0, 1, 2, 3, 4, 7, 9, 10].includes(type)) throw denied();
        gate.incomingBytes += bytes.byteLength; gate.incomingCount++;
        if (gate.incomingBytes > MAX_QUEUE || gate.incomingCount > 32) throw denied();
        gate.client!.handleMessage(bytes);
      } catch { closeGate(gate); }
    },
    close(peer, event) {
      const gate = peer.context.gate as Gate | undefined;
      if (!gate) return;
      gate.closed = true;
      const clearPresence = () => {
        const document = hocuspocus.documents.get(gate.scope.name);
        const clients = [...gate.clients].filter(id => ![...gates].some(other => other !== gate && !other.closed && other.clients.has(id)));
        if (document) removeAwarenessStates(document.awareness, clients, null);
      };
      // y-protocols reports a returning known client as updated, not added.
      // Hocuspocus forgets its connection membership after null awareness, so
      // disconnect cleanup must use our raw-validated client ownership too.
      clearPresence();
      gate.client?.handleClose({ code: event.code ?? 1000, reason: event.reason ?? "" });
      gates.delete(gate);
      // An already accepted async awareness hook can finish during close.
      void rooms.get(gate.scope.name)?.tail.then(clearPresence);
    },
    error(peer) { const gate = peer.context.gate as Gate | undefined; if (gate) closeGate(gate); },
  } });
  const sweep = setInterval(() => {
    void Promise.allSettled([...gates].map(async gate => {
      try { await authorize(gate.scope); } catch { closeGate(gate); }
    }));
  }, 10000);
  sweep.unref();
  return {
    adapter,
    async checkReadiness(signal: AbortSignal) {
      signal.throwIfAborted();
      if (!lease || closing) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
      // A reconnected ordinary SQL pool cannot revive the old pinned owner.
      // Check the backend and advisory lock, including when no rooms are open.
      await lease.check();
      signal.throwIfAborted();
      if (closing) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
    },
    /** MCP commands take the same room turn and must check the owner inside their own transaction. */
    async mutateMcpSavedDraft<T extends { content: { revision: number }; update: Uint8Array | null }>(
      contentId: string, generation: number, signal: AbortSignal,
      commit: (revision: number | null, assertOwner: () => Promise<void>) => Promise<T>,
    ) {
      const assertOwner = async () => {
        signal.throwIfAborted();
        if (closing || !lease) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
        await lease.check();
        signal.throwIfAborted();
        if (closing) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
      };
      if (closing) throw new ApiError(503, "Draft collaboration is temporarily unavailable.");
      signal.throwIfAborted();
      return mutateScreenshotRoom(null, contentId, generation, async revision => {
        await assertOwner();
        return commit(revision, assertOwner);
      }, undefined, MCP_ROOM_PENDING_LIMIT);
    },
    async reviewDuplicate(auth: Session, contentId: string, signal?: AbortSignal) {
      const current = (await db`SELECT generation FROM contents WHERE id=${contentId}`)[0];
      const generation = current?.generation ?? 1;
      return savedSourceRoom(contentId, generation, revision => reviewContentDuplicate(db, auth, contentId, generation, revision, () => lease!.check(), signal));
    },
    readDuplicateOperation(auth: Session, projectId: string, operationId: string, signal?: AbortSignal) {
      return readContentDuplicateOperation(db, auth, projectId, operationId, () => lease!.check(), signal);
    },
    duplicateContent(auth: Session, projectId: string, operationId: string, value: ContentDuplicateProposal, signal?: AbortSignal) {
      const proposal = contentDuplicateProposal(value);
      return savedSourceRoom(proposal.sourceContentId, proposal.generation, revision =>
        commitContentDuplicate(db, auth, projectId, operationId, proposal, revision, () => lease!.check(), storage, signal));
    },
    readRecovery(auth: Session, projectId: string, query: ContentRecoveryQuery, signal?: AbortSignal) {
      return readContentRecoveryCollection(db, auth, projectId, query, signal);
    },
    async reviewLifecycle(auth: Session, contentId: string, kind: ContentLifecycleKind, signal?: AbortSignal) {
      const current = (await db`SELECT generation FROM contents WHERE id=${contentId}`)[0];
      return inRoom(`draft:${contentId}:${current?.generation ?? 1}`, () =>
        reviewContentLifecycle(db, auth, contentId, kind, () => lease!.check(), signal));
    },
    async readLifecycleOperation(auth: Session, contentId: string, kind: ContentLifecycleKind,
      operationId: string, action: 'delete' | 'restore', signal?: AbortSignal) {
      const current = (await db`SELECT generation FROM contents WHERE id=${contentId}`)[0];
      return inRoom(`draft:${contentId}:${current?.generation ?? 1}`, () =>
        readContentLifecycleOperation(db, auth, contentId, kind, operationId, action, () => lease!.check(), signal));
    },
    async changeLifecycle(auth: Session, contentId: string, operationId: string, action: 'delete' | 'restore',
      proposal: ContentDeleteProposal | ContentRestoreProposal, signal?: AbortSignal) {
      const frozen = action === 'delete' ? validateContentDeleteProposal(proposal)
        : action === 'restore' ? validateContentRestoreProposal(proposal) : null;
      if (!frozen) throw new ApiError(422, 'Review the current Content before continuing.');
      const name = `draft:${contentId}:${frozen.expectedGeneration}`;
      // Reserve the authoring tail before tenant locks, and pin a loaded room until
      // commit and connection retirement finish. No Yjs merge or generation change.
      return inRoom(name, async () => {
        // A failed peer load leaves a cold room. It cannot grant authority or
        // prevent a management action: the store freshly checks SQL and the lease.
        await hocuspocus.loadingDocuments.get(name)?.catch(() => undefined);
        await hocuspocus.unloadingDocuments.get(name)?.catch(() => undefined);
        const document = hocuspocus.documents.get(name);
        document?.addDirectConnection();
        try {
          const result = await commitContentLifecycle(db, auth, contentId, operationId, action, frozen,
            () => lease!.check(), signal);
          // Recovered historical Deletes do not retire a fresh restored entry.
          // A currently deleted Content retires every generation, including gates
          // queued before the commit, before another room operation can Restore it.
          if (result.review.content.deletedAt !== null) for (const gate of gates)
            if (gate.scope.contentId === contentId) closeGate(gate, CONTENT_DELETED_CLOSE_CODE,
              'This Content was deleted. Reopen its saved state after restoration.');
          return result;
        } finally {
          if (document) {
            document.removeDirectConnection();
            if (hocuspocus.shouldUnloadDocument(document)) await hocuspocus.unloadDocument(document);
          }
        }
      });
    },
    async readCalloutOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDocumentCalloutOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeCalloutOperation(auth: Session, contentId: string, operationId: string, proposal: DocumentCalloutProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDocumentCalloutOperation(db, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readDemoGuideDestinationOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoGuideDestinationOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoGuideDestinationOperation(auth:Session,contentId:string,operationId:string,proposal:DemoGuideDestinationProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoGuideDestinationOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoChapterMoveOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoChapterMoveOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoChapterMoveOperation(auth:Session,contentId:string,operationId:string,proposal:DemoChapterMoveProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoChapterMoveOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoScreenMoveOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoScreenMoveOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoScreenMoveOperation(auth:Session,contentId:string,operationId:string,proposal:DemoScreenMoveProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoScreenMoveOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoGuideOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoGuideOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async readDemoHighlightSaveOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoHighlightSaveOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoHighlightSaveOperation(auth:Session,contentId:string,operationId:string,proposal:DemoHighlightSaveProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoHighlightSaveOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoCtaSaveOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoCtaSaveOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoCtaSaveOperation(auth:Session,contentId:string,operationId:string,proposal:DemoCtaSaveProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoCtaSaveOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoTextNoteSaveOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoTextNoteSaveOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoTextNoteSaveOperation(auth:Session,contentId:string,operationId:string,proposal:DemoTextNoteSaveProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoTextNoteSaveOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoTextNoteOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoTextNoteOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoTextNoteOperation(auth:Session,contentId:string,operationId:string,proposal:DemoTextNoteProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoTextNoteOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoHighlightOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoHighlightOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoHighlightOperation(auth:Session,contentId:string,operationId:string,proposal:DemoHighlightProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoHighlightOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoCtaOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoCtaOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoCtaOperation(auth:Session,contentId:string,operationId:string,proposal:DemoCtaProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoCtaOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async changeDemoGuideOperation(auth:Session,contentId:string,operationId:string,proposal:DemoGuideProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoGuideOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoChapterOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoChapterOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoChapterOperation(auth:Session,contentId:string,operationId:string,proposal:DemoChapterProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoChapterOperation(db,storage,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readDemoScreenReplacementOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDemoScreenReplacementOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeDemoScreenReplacementOperation(auth: Session, contentId: string, operationId: string, proposal: DemoScreenReplacementProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDemoScreenReplacementOperation(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readDemoScreenCropOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDemoScreenCropOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeDemoScreenCropOperation(auth: Session, contentId: string, operationId: string, proposal: DemoScreenCropProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDemoScreenCropOperation(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    finishExistingCapture(auth: Session, rawScope: { sessionId: string; instanceId: string; origin: string }, body: unknown, signal: AbortSignal) {
      // Freeze room routing and the complete reviewed proposal before the queue
      // awaits. SQL still checks the server-held original destination/authority.
      const scope = { ...rawScope }, input = structuredClone(body);
      let destination;
      try {
        destination = validateCaptureDestination(input && typeof input === 'object' ? (input as Record<string, unknown>).destination : undefined);
        if (destination.type !== 'existing') throw Error();
      } catch { throw new ApiError(422, 'Review the original existing Draft destination.'); }
      return mutateScreenshotRoom(auth, destination.contentId, destination.expectedGeneration, revision =>
        commitExistingCaptureFinish(db, storage, auth, scope, input, revision, () => lease!.check(), signal),
        (document, result) => {
          if (result.recovered) return;
          const batch = result.batchSource;
          // The native delta is already enqueued. This event carries no private
          // capture data or Undo authority; editors fetch the actor-owned receipt.
          document.broadcastStateless(JSON.stringify({ type: 'capture-batch-committed', contentId: batch.contentId,
            generation: batch.generation, operationId: batch.operationId, revision: batch.revision }), connection => {
            const context = connection.context as Scope;
            return context?.auth?.user_id === batch.actorId && context.name === document.name
              && [...gates].some(gate => gate.scope.connectionId === context.connectionId && !gate.closed);
          });
        });
    },
    readCaptureBatchSource(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () =>
        readCaptureBatchSource(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    readCaptureBatchOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () =>
        readCaptureBatchOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    changeCaptureBatchOperation(auth: Session, contentId: string, operationId: string, raw: CaptureBatchProposal) {
      const proposal = captureBatchProposal(contentId, raw);
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitCaptureBatchOperation(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readDemoScreenOperation(auth:Session,contentId:string,generation:number,operationId:string){
      return inRoom(`draft:${contentId}:${generation}`,()=>readDemoScreenOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDemoScreenOperation(auth:Session,contentId:string,operationId:string,proposal:DemoScreenProposal){
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDemoScreenOperation(db,storage,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readGifOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDocumentGifOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeGifOperation(auth: Session, contentId: string, operationId: string, proposal: DocumentGifProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDocumentGifOperation(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readDividerOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDocumentDividerOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeDividerOperation(auth: Session, contentId: string, operationId: string, proposal: DocumentDividerProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDocumentDividerOperation(db, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readHeaderOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDocumentHeaderOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeHeaderOperation(auth: Session, contentId: string, operationId: string, proposal: DocumentHeaderProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDocumentHeaderOperation(db, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readStepOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => readDocumentStepOperation(db, auth, contentId, generation, operationId, () => lease!.check()));
    },
    async changeStepOperation(auth: Session, contentId: string, operationId: string, proposal: DocumentStepProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision => commitDocumentStepOperation(db, auth, contentId, operationId, proposal, revision, () => lease!.check(), storage));
    },
    async readAttachmentHistory(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentAttachmentHistory(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async changeAttachmentHistory(auth: Session, contentId: string, operationId: string, proposal: DocumentAttachmentHistoryProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentAttachmentHistory(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readRemovalHistory(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentRemovalHistory(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async changeRemovalHistory(auth: Session, contentId: string, operationId: string, proposal: DocumentRemovalHistoryProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentRemovalHistory(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readRedactionHistory(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentRedactionHistory(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async changeRedactionHistory(auth: Session, contentId: string, operationId: string, proposal: DocumentRedactionHistoryProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentRedactionHistory(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readReplacementHistory(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentReplacementHistory(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async changeReplacementHistory(auth: Session, contentId: string, operationId: string, proposal: DocumentReplacementHistoryProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentReplacementHistory(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async readAnnotationHistory(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentAnnotationHistory(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async changeAnnotationHistory(auth: Session, contentId: string, operationId: string, proposal: DocumentAnnotationHistoryProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentAnnotationHistory(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async reviewAnnotations(auth: Session, contentId: string, stepId: string, generation: number) {
      return inRoom(`draft:${contentId}:${generation}`, () => reviewDocumentAnnotations(db, storage, auth, contentId, stepId, generation, () => lease!.check()));
    },
    async readAnnotations(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentAnnotations(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async saveAnnotations(auth: Session, contentId: string, operationId: string, proposal: DocumentAnnotationProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentAnnotations(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async reviewRedaction(auth: Session, contentId: string, stepId: string, generation: number) {
      return inRoom(`draft:${contentId}:${generation}`, () => reviewDocumentRedaction(db, storage, auth, contentId, stepId, generation, () => lease!.check()));
    },
    async readRedaction(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentRedaction(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async redactDocument(auth: Session, contentId: string, operationId: string, proposal: DocumentRedactionProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentRedaction(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async reviewReplacement(auth: Session, contentId: string, stepId: string, generation: number, replacementAssetId: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => reviewDocumentReplacement(db, storage, auth, contentId, stepId, generation, replacementAssetId, () => lease!.check()));
    },
    async readReplacement(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentReplacement(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async replaceScreenshot(auth: Session, contentId: string, operationId: string, proposal: DocumentReplacementProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentReplacement(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async reviewRemoval(auth: Session, contentId: string, stepId: string, generation: number) {
      return inRoom(`draft:${contentId}:${generation}`, () => reviewDocumentRemoval(db, auth, contentId, stepId, generation, () => lease!.check()));
    },
    async readRemoval(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentRemoval(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async removeScreenshot(auth: Session, contentId: string, operationId: string, proposal: DocumentRemovalProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentRemoval(db, auth, contentId, operationId, proposal, revision, () => lease!.check()));
    },
    async reviewAttachment(auth: Session, contentId: string, stepId: string, generation: number, attachmentAssetId: string, captureOperationId?: string) {
      return inRoom(`draft:${contentId}:${generation}`, () => reviewDocumentAttachment(db, storage, auth, contentId, stepId, generation, attachmentAssetId, () => lease!.check(), captureOperationId === undefined ? undefined : { operationId: captureOperationId, origin }));
    },
    prepareStepScreenshotCapture(auth: Session, projectId: string, contentId: string, generation: number, stepId: string, signal: AbortSignal) {
      captureReadNotAborted(signal);
      return inRoom(`draft:${contentId}:${generation}`, () => {
        captureReadNotAborted(signal);
        return prepareStepScreenshotCaptureTarget(db, auth, projectId, contentId, generation, stepId, async () => {
          captureReadNotAborted(signal); await lease!.check(); captureReadNotAborted(signal);
        });
      });
    },
    prepareStepScreenshotCaptureAttachment(auth: Session, projectId: string, contentId: string, generation: number, stepId: string, captureOperationId: string, signal: AbortSignal) {
      captureReadNotAborted(signal);
      return inRoom(`draft:${contentId}:${generation}`, () => {
        captureReadNotAborted(signal);
        return prepareStepScreenshotCaptureAttachment(db, auth, projectId, contentId, generation, stepId, captureOperationId, origin, async () => {
          captureReadNotAborted(signal); await lease!.check(); captureReadNotAborted(signal);
        });
      });
    },
    async readAttachment(auth: Session, contentId: string, operationId: string, guard: AnnotationGuard) {
      return inRoom(`draft:${contentId}:${guard.generation}`, () => readDocumentAttachment(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async attachScreenshot(auth: Session, contentId: string, operationId: string, proposal: DocumentAttachmentProposal) {
      return mutateScreenshotRoom(auth, contentId, proposal.generation, revision =>
        commitDocumentAttachment(db, storage, auth, contentId, operationId, proposal, revision, () => lease!.check(), origin));
    },
    async reviewRestore(auth: Session, contentId: string, historyId: string) {
      const current = (await db`SELECT generation FROM contents WHERE id=${contentId}`)[0];
      return inRoom(`draft:${contentId}:${current?.generation ?? 1}`, () => reviewContentRestore(db, storage, auth, contentId, historyId, () => lease!.check()));
    },
    async readRestore(auth: Session, contentId: string, operationId: string, guard: RestoreGuard) {
      return inRoom(`draft:${contentId}:${guard.expectedGeneration}`, () => readContentRestore(db, auth, contentId, operationId, guard, () => lease!.check()));
    },
    async restoreDocument(auth: Session, contentId: string, operationId: string, proposal: DocumentRestoreProposal) {
      const name = `draft:${contentId}:${proposal.expectedGeneration}`;
      // Load/unload transitions settle before pinning. These public lifecycle
      // promises never acquire a room message tail, and no SQL locks are held.
      return inRoom(name, async () => {
        await hocuspocus.loadingDocuments.get(name);
        await hocuspocus.unloadingDocuments.get(name);
        const document = hocuspocus.documents.get(name);
        document?.addDirectConnection();
        try {
          const result = await commitContentRestore(db, storage, auth, contentId, operationId, proposal, () => lease!.check());
          // Generation replacement is never a Yjs merge. Retire every obsolete
          // connection after durable success, including exact recovered commits.
          for (const gate of gates) if (gate.scope.contentId === contentId && gate.scope.generation !== result.content.generation)
            closeGate(gate, 4003, "This Draft changed generation. Reopen its current saved state.");
          return result;
        } finally {
          if (document) {
            document.removeDirectConnection();
            if (hocuspocus.shouldUnloadDocument(document)) await hocuspocus.unloadDocument(document);
          }
        }
      });
    },
    async moveRequest<T>(auth: Session, contentId: string, work: () => Promise<T>) {
      if (!lease || closing) throw new ApiError(503,"Draft collaboration is temporarily unavailable.");
      const key = `${auth.user_id}:${contentId}`, previous = moveRequests.get(key) ?? Promise.resolve();
      if (moveRequestCount >= 128) throw new ApiError(503,"Draft collaboration is busy. Retry later.");
      let release!: () => void;
      const tail = new Promise<void>(done => { release = done; });
      moveRequests.set(key,tail); moveRequestCount++;
      await previous;
      try { await lease.check(); return await work(); }
      finally { moveRequestCount--; release(); if (moveRequests.get(key) === tail) moveRequests.delete(key); }
    },
    async readMoveOperation(auth: Session, contentId: string, generation: number, operationId: string) {
      return inRoom(`draft:${contentId}:${generation}`,() => readDocumentMove(db,auth,contentId,generation,operationId,() => lease!.check()));
    },
    async moveDocument(auth: Session, contentId: string, operationId: string, proposal: MoveProposal) {
      return mutateRoom(auth,contentId,proposal.generation,revision=>commitDocumentMove(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readSectionOperation(auth:Session,contentId:string,generation:number,operationId:string) {
      return inRoom(`draft:${contentId}:${generation}`,()=>readDocumentSectionOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDocumentSection(auth:Session,contentId:string,operationId:string,proposal:SectionProposal) {
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDocumentSectionOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check(),storage));
    },
    async readSectionMoveOperation(auth:Session,contentId:string,generation:number,operationId:string) {
      return inRoom(`draft:${contentId}:${generation}`,()=>readDocumentSectionMove(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async moveDocumentSection(auth:Session,contentId:string,operationId:string,proposal:SectionMoveProposal) {
      return mutateRoom(auth,contentId,proposal.generation,revision=>commitDocumentSectionMove(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async readTextOperation(auth:Session,contentId:string,generation:number,operationId:string) {
      return inRoom(`draft:${contentId}:${generation}`,()=>readDocumentTextOperation(db,auth,contentId,generation,operationId,()=>lease!.check()));
    },
    async changeDocumentText(auth:Session,contentId:string,operationId:string,proposal:TextProposal) {
      return mutateScreenshotRoom(auth,contentId,proposal.generation,revision=>commitDocumentTextOperation(db,auth,contentId,operationId,proposal,revision,()=>lease!.check()));
    },
    async close() {
      closing = true;
      clearInterval(sweep);
      await Promise.all([...moveRequests.values()]);
      for (const gate of gates) closeGate(gate, 1001, "The server is restarting. Reconnect shortly.");
      hocuspocus.closeConnections();
      await Promise.all([...rooms.values()].map(entry => entry.tail));
      hocuspocus.flushPendingStores();
      await Promise.all([...hocuspocus.documents.values()].map(document => hocuspocus.unloadDocument(document)));
      await lease?.close();
    },
  };
}
