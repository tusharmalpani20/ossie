import sharp from "sharp";
import { mkdtemp, rm, unlink, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft, documentBlockPlacement, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitDocumentSectionMove, sectionMoveProposal } from "./document-section-moves";
import { commitCollaborationUpdate } from "./collaboration-store";
import type { Session } from "./core";
const fixture = createHttpFixture();
let storageRoot: string;
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-step-037-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(req, s) { return req.headers.get("upgrade") ? service.adapter.handleUpgrade(req, s) : api(req); } });
});
afterAll(async () => { await service?.close(); server?.stop(true); await fixture.teardown(); if (storageRoot)
    await rm(storageRoot, { recursive: true, force: true }); });
async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
        if (await check())
            return;
        await Bun.sleep(10);
    }
    throw new Error(`Timed out: ${label}`);
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft; }
function connect(client: Client, id: string) {
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: "", flushDelay: false });
    provider.attach();
    return { doc, provider, websocket, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "provider synced"); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function request(id: string, op: string, client: Client, body?: object, generation = 1, headers: Record<string, string> = {}) {
    const response = await fetch(`${server.url.origin}/api/contents/${id}/step-operations/${op}${body ? "" : `?generation=${generation}`}`, {
        method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bootstrap = buildBlankDraft('document', 'Document', '');
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, 'capture', []));
    const other = await fixture.signup(`${label}-member`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${other.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: other.userId })).status).toBe(200);
    return { actor, other, auth, org, projectId, id: created.content.id as string };
}
function createProposal(doc: Y.Doc, revision = 1) { return { generation: 1, action: 'create', stepId: null, title: ' New Step ', placement: { sectionId: canonical(doc).sections[0]!.id, previousBlockId: null, nextBlockId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
test('Member creates first named screenshot-less Step through durable HTTP', async () => {
    const s = await setup('step-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ type: 'step', title: 'New Step', assetId: null, altText: '', annotations: [] });
    }
    finally {
        await a.close();
    }
});
import { documentStepRecords, canonicalInitialDocumentStep, type DocumentStepProposal } from '@ossie/shared';
import { createHash } from 'node:crypto';
import { commitDocumentStepOperation, stepProposal } from './document-step-operations';
import { ApiError } from './core';
function inverse(saved: {
    operation: {
        stepId: string;
        placement: DocumentStepProposal['placement'];
        operationId: string;
    };
}, source: string, action: 'remove' | 'restore'): DocumentStepProposal { return { generation: 1, action, stepId: saved.operation.stepId, title: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_step_operations WHERE content_id=${id}`).length }; }
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function raw(s: Awaited<ReturnType<typeof setup>>, actor: Session, change: (doc: Y.Doc) => void) {
    const saved = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, actor, s.id, saved.generation, Y.encodeStateAsUpdate(doc, vector), saved.revision);
    }
    finally {
        doc.destroy();
    }
}
async function peerAuth(s: Awaited<ReturnType<typeof setup>>) { return (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session; }
test('Member insertion Undo/Redo retains identities, exact receipt and unrelated peer prose', async () => {
    const s = await setup('step-history'), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), created = await request(s.id, op, s.other.client, body);
        expect(created.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'creation fanout');
        const id = created.data.operation.stepId, blocks = a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, block = blocks.get(id)!, parts = ['title', 'body', 'altText', 'annotations'].map(k => block.get(k));
        expect(created.data.operation.stepDigest).toBe(createHash('sha256').update(canonicalInitialDocumentStep(id, 'New Step')).digest('hex'));
        b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer prose'));
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary === 'Peer prose', 'peer prose');
        const removed = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, op, 'remove'));
        expect(removed.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 0, 'hide fanout');
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(removed.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'restore fanout');
        expect(blocks.get(id)).toBe(block);
        expect(['title', 'body', 'altText', 'annotations'].map(k => block.get(k))).toEqual(parts);
        expect(restored.data.draft.summary).toBe('Peer prose');
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, op, s.other.client)).data.operation).toEqual(created.data.operation);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...body, title: 'Different' })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ history: 5, audit: 5, operations: 3 });
    }
    finally {
        await a.close();
        await b.close();
    }
});
test.each(['title', 'body', 'altText'] as const)('foreign canonical-equal %s ownership rewrites block insertion without audit/revision', async (field) => {
    const s = await setup(`step-causal-${field}`), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc));
        expect(created.status).toBe(200);
        const id = created.data.operation.stepId, auth = await peerAuth(s), initial = await durable(s.id), beforeCounts = await counts(s.id);
        await raw(s, auth, doc => {
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
            if (field === 'body') {
                const body = block.get('body') as Y.XmlFragment;
                body.delete(0, body.length);
                body.insert(0, [new Y.XmlElement('markdown')]);
            }
            else {
                const text = block.get(field) as Y.Text, value = text.toString();
                if (value) {
                    text.delete(0, text.length);
                    text.insert(0, value);
                }
                else { // Hidden empty alt has no surviving characters: effective content effects are tested separately.
                    text.insert(0, 'foreign');
                }
            }
        });
        if (field === 'altText')
            await raw(s, auth, doc => { const text = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('altText') as Y.Text); text.delete(0, text.length); });
        else {
            expect((await durable(s.id)).revision).toBe(initial.revision);
            expect(await counts(s.id)).toEqual(beforeCounts);
        }
        expect((await fixture.db `SELECT id FROM document_step_watermarks WHERE content_id=${s.id} AND step_id=${id} AND actor_id=${s.other.userId}`).length).toBe(1);
        if (field === 'altText') {
            await a.close();
            const fresh = connect(s.actor.client, s.id);
            try {
                await fresh.ready();
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
            }
            finally {
                await fresh.close();
            }
        }
        else
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('own native roundtrip and harmless peer temporary edits preserve insertion inverse', async () => {
    const s = await setup('step-own-native'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.stepId;
        await raw(s, s.auth, doc => { const text = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text); text.delete(0, text.length); text.insert(0, 'New Step'); });
        await raw(s, await peerAuth(s), doc => { const text = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text); text.insert(0, 'temp'); text.delete(0, 4); });
        expect((await fixture.db `SELECT id FROM document_step_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId}`).length).toBe(0);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('hidden raw records, flag removal and canonical-equal container replacement are denied atomically', async () => {
    const s = await setup('step-raw'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.stepId;
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
        const saved = await durable(s.id), before = await counts(s.id);
        for (const mutation of [(block: Y.Map<unknown>) => block.delete('deleted'), (block: Y.Map<unknown>) => block.set('deleted', false), (block: Y.Map<unknown>) => (block.get('title') as Y.Text).insert(0, 'Hidden'), (block: Y.Map<unknown>) => { const body = block.get('body') as Y.XmlFragment; body.delete(0, body.length); body.insert(0, [new Y.XmlElement('markdown')]); }])
            await expect(raw(s, s.auth, doc => mutation((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!))).rejects.toBeInstanceOf(ApiError);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
    }
    finally {
        await a.close();
    }
});
test('audit and final owner failure roll back bytes, receipts and causal metadata', async () => {
    const s = await setup('step-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = stepProposal(s.id, createProposal(a.doc)), op = crypto.randomUUID(), saved = await durable(s.id);
        let reached = false;
        await expect(commitDocumentStepOperation(fixture.db, s.auth, s.id, op, body, 1, async () => { reached = true; throw new Error('Synthetic lease loss'); })).rejects.toThrow('Synthetic lease loss');
        expect(reached).toBe(true);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        expect((await fixture.db `SELECT id FROM document_step_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        await fixture.db.unsafe(`CREATE FUNCTION reject_step_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.step_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_step_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_step_audit()');
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_step_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_step_audit()');
        }
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    }
    finally {
        await a.close();
    }
});
async function otherRequest(path: string, client: Client, body?: object) { const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
test('foreign target title/body roundtrips cannot be masked by later own edits', async () => {
    const s = await setup('step-peer-mask'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc));
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'peer initial');
        const id = created.data.operation.stepId, title = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        b.doc.transact(() => { title.delete(0, title.length); title.insert(0, 'New Step'); });
        await b.ready();
        await waitFor(async () => !!(await fixture.db `SELECT id FROM document_step_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId}`)[0], 'peer no-op watermark');
        await waitFor(() => Y.encodeStateVector(a.doc).length >= 1, 'a state');
        const own = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        a.doc.transact(() => { own.delete(0, own.length); own.insert(0, 'New Step'); });
        await a.ready();
        expect((await durable(s.id)).revision).toBe(2);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('peer block away/back remains a barrier after a newer own block move', async () => {
    const s = await setup('step-peer-move'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.stepId, sectionId = created.data.operation.placement.sectionId;
        const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: 2, expectedOperationId: null, expectedBodyDigest: null });
        expect(text.status).toBe(200);
        const textId = text.data.operation.blockId;
        let last = { source: { sectionId, previousBlockId: null, nextBlockId: textId }, destination: { sectionId, previousBlockId: textId, nextBlockId: null } };
        for (const [index, client] of [s.other.client, s.other.client, s.actor.client].entries()) {
            const moved = await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, client, { generation: 1, move: { blockId: id, ...last }, expectedRevision: 3 + index, expectedMoveOperationId: null });
            expect(moved.status).toBe(200);
            last = { source: last.destination, destination: last.source };
            if (index === 2) {
                const denied = await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(created.data, op, 'remove'), placement: moved.data.operation.after, expectedOperationId: moved.data.operation.operationId });
                expect(denied.status).toBe(409);
            }
        }
    }
    finally {
        await a.close();
    }
});
test('cold exact recovery survives generation rollover and still requires current Member authority', async () => {
    const s = await setup('step-recovery'), a = connect(s.other.client, s.id);
    let created: Awaited<ReturnType<typeof request>>, body: ReturnType<typeof createProposal>;
    const op = crypto.randomUUID();
    try {
        await a.ready();
        body = createProposal(a.doc);
        created = await request(s.id, op, s.other.client, body);
        expect(created.status).toBe(200);
    }
    finally {
        await a.close();
    }
    expect((await request(s.id, op, s.other.client)).data.operation).toEqual(created!.data.operation);
    expect((await request(s.id, op, s.other.client, body!)).data.recovered).toBe(true);
    const history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY revision LIMIT 1`)[0].id;
    const restored = await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
    expect(restored.status).toBe(200);
    const old = await request(s.id, op, s.other.client, body!);
    expect(old.status).toBe(200);
    expect(old.data.operation).toEqual(created!.data.operation);
    expect(old.data.content.generation).toBe(2);
    expect(old.data.draft.sections[0].blocks).toEqual([]);
    expect((await request(s.id, crypto.randomUUID(), s.other.client)).status).toBe(409);
    expect((await request(s.id, crypto.randomUUID(), s.other.client, body!)).status).toBe(409);
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
test('Step streamed admission queues exact status and nonowner cannot disclose absence', async () => {
    const s = await setup('step-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/step-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        await entered;
        let settled = false;
        const status = request(s.id, op, s.actor.client).then(result => { settled = true; return result; });
        await Bun.sleep(40);
        expect(settled).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        other = await createCollaboration(fixture.db, fixture.origin);
        const api = createApi(fixture.db, fixture.origin, undefined, other);
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/step-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await other?.close();
        await a.close();
    }
});
test('fresh membership after lock wait and lifecycle pin on final disconnect', async () => {
    for (const mode of ['access', 'pin']) {
        const s = await setup(`step-wait-${mode}`), a = connect(mode === 'access' ? s.other.client : s.actor.client, s.id);
        await a.ready();
        const body = createProposal(a.doc);
        let release!: () => void, notify!: () => void;
        const entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
        const blocker = fixture.db.begin(async (tx) => {
            await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
            notify();
            await released;
            if (mode === 'access')
                await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        });
        await entered;
        const pending = request(s.id, crypto.randomUUID(), mode === 'access' ? s.other.client : s.actor.client, body);
        try {
            await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'step tenant wait');
            if (mode === 'pin')
                await a.close();
            release();
            await blocker;
            expect((await pending).status).toBe(mode === 'pin' ? 200 : 404);
            expect((await counts(s.id)).operations).toBe(mode === 'pin' ? 1 : 0);
            if (mode === 'pin') {
                const fresh = connect(s.actor.client, s.id);
                try {
                    await fresh.ready();
                    expect(canonical(fresh.doc).sections[0]!.blocks[0]!.type).toBe('step');
                }
                finally {
                    await fresh.close();
                }
            }
        }
        finally {
            release();
            await blocker;
            await pending;
            await a.close();
        }
    }
}, 15000);
test('Step operation parser, cold new command and expired final session refuse atomically', async () => {
    const s = await setup('step-boundaries'), a = connect(s.actor.client, s.id);
    let body: ReturnType<typeof createProposal>;
    try {
        await a.ready();
        body = createProposal(a.doc);
        for (const bad of [{ ...body, unknown: true }, { ...body, stepId: createId() }, { ...body, title: '\ud800' }, { ...body, placement: { ...body.placement, sectionId: [body.placement.sectionId] } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        let reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentStepOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), stepProposal(s.id, body), 1, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${s.auth.id}`;
    }
    finally {
        await a.close();
    }
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, body!)).status).toBe(503);
    expect((await request(s.id, crypto.randomUUID(), { cookie: '' })).status).toBe(401);
});
test('purge removes causal private records and scrubs receipts to actor UUID tombstones', async () => {
    const s = await setup('step-purge'), a = connect(s.actor.client, s.id);
    let op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const row = (await fixture.db `SELECT * FROM document_step_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    for (const key of ['project_id', 'content_id', 'generation', 'step_id', 'action', 'placement', 'step_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_step', 'causal_anchor'])
        expect(row[key]).toBeNull();
    expect((await fixture.db `SELECT id FROM document_step_watermarks`).some((row: {
        id: string;
    }) => row.id === s.id)).toBe(false);
    expect((await request(s.id, op, s.actor.client)).status).toBe(404);
});
test('peer screenshot attachment and removal roundtrip cannot be masked by own native roundtrip', async () => { const s = await setup('step-image-barrier'), a = connect(s.actor.client, s.id); try {
    await a.ready();
    const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), stepId = created.data.operation.stepId, assetId = createId(), key = newStorageKey(), bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#8254ff' } }).png().toBuffer();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${s.projectId},${s.actor.userId},'step.png','Step image',${createHash('sha256').update(bytes).digest('hex')},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    const reviewed = await otherRequest(`/api/contents/${s.id}/steps/${stepId}/attachment-review?generation=1&attachmentAssetId=${assetId}`, s.other.client);
    expect(reviewed.status).toBe(200);
    const attached = await otherRequest(`/api/contents/${s.id}/attachment-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, stepId, assetId: null, attachmentAssetId: assetId, baselineDigest: reviewed.data.baselineDigest, altText: 'Image', decorative: false, confirmation: true });
    expect(attached.status).toBe(200);
    const removal = await otherRequest(`/api/contents/${s.id}/steps/${stepId}/removal-review?generation=1`, s.other.client);
    expect(removal.status).toBe(200);
    expect((await otherRequest(`/api/contents/${s.id}/removal-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, stepId, assetId, baselineDigest: removal.data.baselineDigest, confirmation: true })).status).toBe(200);
    await waitFor(() => canonical(a.doc).sections[0]!.blocks[0]!.type === 'step' && (canonical(a.doc).sections[0]!.blocks[0] as import('@ossie/shared').DocumentStep).assetId === null, 'image removal fanout');
    const alt = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(stepId)!.get('altText') as Y.Text;
    alt.delete(0, alt.length);
    await a.ready();
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
    expect((await fixture.db `SELECT id FROM media_assets WHERE project_id=${s.projectId}`).length).toBe(1);
}
finally {
    await a.close();
} });

test('ordinary Member deletes a peer-created Step with source-linked inverses', async () => {
    const s = await setup('step-delete-member'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'created fanout');
        const stepId = created.data.operation.stepId, placement = documentBlockPlacement(canonical(a.doc), stepId), op = crypto.randomUUID();
        const removed = await request(s.id, op, s.other.client, { generation: 1, action: 'delete', stepId, title: null, placement, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null });
        expect(removed.status).toBe(200);
        expect(removed.data.operation).toMatchObject({ action: 'delete', stepId, sourceOperationId: null, revision: 3 });
        expect(removed.data.draft.sections[0].blocks).toEqual([]);
    }
    finally {
        await a.close();
    }
});
async function capturedStep(label: string) {
    const s = await setup(label), assetId = createId(), key = newStorageKey();
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#7343ca' } }).png().toBuffer();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${s.projectId},${s.actor.userId},'step.png','Retained screenshot',${createHash('sha256').update(bytes).digest('hex')},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    const bootstrap = buildCaptureDraft('document', 'Captured Guide', 'Untouched Summary', [{ assetId, width: 9, height: 7, instruction: 'Captured title', altText: 'Original screenshot', sourceUrl: 'https://example.com/page', click: { x: .2, y: .3 } }]);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, bootstrap.state);
        const stepId = (decodeDraft(bootstrap.state) as DocumentDraft).sections[0]!.blocks[0]!.id;
        const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(stepId)!;
        const title = block.get('title') as Y.Text;
        title.delete(0, title.length);
        title.insert(0, '  Captured title  ');
        const text = new Y.XmlText();
        text.insert(0, 'Private rich instructions', { bold: {} });
        // Preserve a valid historical rich body explicitly; capture now starts with Markdown.
        const body = getDocumentBody(doc, stepId), paragraph = new Y.XmlElement('paragraph');
        paragraph.insert(0, [text]); body.delete(0, body.length); body.insert(0, [paragraph]);
        (block.get('annotations') as Y.Array<unknown>).insert(0, [{ id: createId(), type: 'box', x: .1, y: .1, width: .4, height: .4, label: 'Relevant area' }]);
        block.set('crop', { x: .1, y: .1, width: .8, height: .8 });
        bootstrap.state = Y.encodeStateAsUpdate(doc);
        bootstrap.canonical = decodeDraft(bootstrap.state);
        const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, bootstrap, 'capture', [assetId]));
        const id = created.content.id as string;
        return { ...s, id, assetId, key, bytes, stepId, initial: bootstrap.canonical as DocumentDraft };
    }
    finally {
        doc.destroy();
    }
}
function deletion(doc: Y.Doc, stepId: string, revision: number): DocumentStepProposal {
    return { generation: 1, action: 'delete', stepId, title: null, placement: documentBlockPlacement(canonical(doc), stepId), expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('captured Step deletion preserves padded title, rich body, screenshot marks/Crop and all integrated containers', async () => {
    const s = await capturedStep('step-captured-delete'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        const parts = ['title', 'altText', 'body', 'annotations'].map(field => block.get(field));
        const body = deletion(a.doc, s.stepId, 1), op = crypto.randomUUID(), hidden = await request(s.id, op, s.other.client, body);
        expect(hidden.status).toBe(200);
        const stored = (await fixture.db `SELECT initial_step,causal_anchor::text,step_digest FROM document_step_operations WHERE operation_id=${op}::uuid`)[0];
        expect(stored.initial_step).toEqual(s.initial.sections[0]!.blocks[0]);
        expect(stored.step_digest).toBe(createHash('sha256').update(JSON.stringify(s.initial.sections[0]!.blocks[0])).digest('hex'));
        expect(BigInt(stored.causal_anchor)).toBeGreaterThan(0n);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 0, 'captured hide');
        expect(documentStepRecords(a.doc)[0]).toMatchObject({ managed: true, deleted: true, step: s.initial.sections[0]!.blocks[0] });
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='draft' AND reference_id=${s.id}`).length).toBe(1);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, op, 'restore'))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'captured restore');
        expect(restored.data.draft).toEqual(s.initial);
        expect((a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)).toBe(block);
        expect(['title', 'altText', 'body', 'annotations'].map(field => block.get(field))).toEqual(parts);
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        expect(await readFile(join(storageRoot, s.key))).toEqual(s.bytes);
    }
    finally {
        await a.close();
    }
});
test('missing screenshot permits hide and Redo, but restoration verifies retained bytes independently of upload cap', async () => {
    const s = await capturedStep('step-missing-image'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const body = deletion(a.doc, s.stepId, 1), op = crypto.randomUUID();
        await unlink(join(storageRoot, s.key));
        const hidden = await request(s.id, op, s.other.client, body);
        expect(hidden.status).toBe(200);
        const before = await durable(s.id), count = await counts(s.id), undo = inverse(hidden.data, op, 'restore');
        expect((await request(s.id, crypto.randomUUID(), s.other.client, undo)).status).toBe(409);
        expect(await durable(s.id)).toEqual(before);
        expect(await counts(s.id)).toEqual(count);
        await writeMediaFile({ storageRoot, maxFileBytes: 1 }, s.key, s.bytes);
        const auth = await peerAuth(s);
        const restored = await commitDocumentStepOperation(fixture.db, auth, s.id, crypto.randomUUID(), undo, 2, async () => { }, { storageRoot, maxFileBytes: 1 });
        expect(restored.operation.action).toBe('restore');
        // Direct durable commit above does not fan out: reconnect into its current room state.
        await a.close();
        const fresh = connect(s.other.client, s.id);
        try {
            await fresh.ready();
            await unlink(join(storageRoot, s.key));
            const redo = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored, op, 'remove'));
            expect(redo.status).toBe(200);
            expect(redo.data.draft.sections[0].blocks).toEqual([]);
        }
        finally {
            await fresh.close();
        }
    }
    finally {
        await a.close();
    }
});
test('hidden screenshot Steps are verified and reprotected during whole Draft Restore', async () => {
    const s = await capturedStep('step-hidden-restore'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = deletion(a.doc, s.stepId, 1), hidden = await request(s.id, op, s.other.client, body);
        expect(hidden.status).toBe(200);
        const point = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=2`)[0].id;
        const restore = { historyId: point, expectedGeneration: 1, expectedRevision: 2, confirmation: true };
        await unlink(join(storageRoot, s.key));
        const review = await otherRequest(`/api/contents/${s.id}/history/${point}/restore-review`, s.actor.client);
        // Review reports a retained blocker even though the public Draft is empty.
        expect(review.status).toBe(200);
        expect(review.data.media.required).toBe(1);
        expect(review.data.media.missing[0].stepTitles).toEqual(['  Captured title  ']);
        expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, restore)).status).toBe(409);
        await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, s.key, s.bytes);
        const restored = await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, restore);
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks).toEqual([]);
        const state = await durable(s.id), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, new Uint8Array(state.encoded_state));
            expect(documentStepRecords(doc)[0]!.step).toEqual(s.initial.sections[0]!.blocks[0] as import("@ossie/shared").DocumentStep);
        }
        finally {
            doc.destroy();
        }
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='draft' AND reference_id=${s.id}`).length).toBe(1);
        const latest = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND generation=2`)[0].id;
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='history' AND reference_id=${latest}`).length).toBe(1);
        const replay = await request(s.id, op, s.other.client, body);
        expect(replay.status).toBe(200);
        expect(replay.data.operation).toEqual(hidden.data.operation);
        expect(replay.data.content.generation).toBe(2);
    }
    finally {
        await a.close();
    }
});
test('hidden Step admits authoritative absence across screenshot families without enabling mutation review', async () => {
    const s = await capturedStep('step-status-hidden'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        expect((await request(s.id, crypto.randomUUID(), s.other.client, deletion(a.doc, s.stepId, 1))).status).toBe(200);
        for (const family of ['annotation', 'redaction', 'replacement', 'removal', 'attachment', 'annotation-history', 'redaction-history', 'replacement-history', 'removal-history', 'attachment-history']) {
            const result = await otherRequest(`/api/contents/${s.id}/${family}-operations/${crypto.randomUUID()}?generation=1&stepId=${s.stepId}&proposalDigest=${'a'.repeat(64)}`, s.other.client);
            expect(result.status).toBe(200);
            expect(result.data.operation).toBeNull();
        }
        expect((await otherRequest(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.other.client)).status).toBe(404);
        const auth = await peerAuth(s), before = await durable(s.id), count = await counts(s.id);
        await expect(raw(s, auth, doc => {
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
            const title = block.get('title') as Y.Text, value = title.toString();
            title.delete(0, title.length);
            title.insert(0, value);
        })).rejects.toMatchObject({ status: 422 });
        expect(await durable(s.id)).toEqual(before);
        expect(await counts(s.id)).toEqual(count);
        await expect(raw(s, auth, doc => {
            const marks = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get('annotations') as Y.Array<unknown>);
            const value = marks.toArray();
            marks.delete(0, marks.length);
            marks.insert(0, value);
        })).rejects.toMatchObject({ status: 422 });
        expect(await durable(s.id)).toEqual(before);
        expect(await counts(s.id)).toEqual(count);
    }
    finally {
        await a.close();
    }
});
test.each(['own', 'foreign'] as const)('%s Step hide/restore has the correct screenshot inverse causal boundary', async (mode) => {
    const s = await capturedStep(`step-screenshot-${mode}`), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const review = await otherRequest(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client);
        const source = crypto.randomUUID();
        const proposal = { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, annotations: [], altText: review.data.step.altText, decorative: false, crop: review.data.step.crop };
        const saved = await otherRequest(`/api/contents/${s.id}/annotation-operations/${source}`, s.actor.client, proposal);
        expect(saved.status).toBe(200);
        await waitFor(() => ((canonical(a.doc).sections[0]!.blocks[0] as import('@ossie/shared').DocumentStep).annotations.length === 0), 'annotation save fanout');
        const client = mode === 'own' ? s.actor.client : s.other.client, op = crypto.randomUUID();
        const hidden = await request(s.id, op, client, deletion(a.doc, s.stepId, 2));
        expect(hidden.status).toBe(200);
        const restored = await request(s.id, crypto.randomUUID(), client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        const before = await durable(s.id), count = await counts(s.id);
        const undone = await otherRequest(`/api/contents/${s.id}/annotation-history-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: s.assetId, sourceOperationId: source, action: 'undo', expectedOperationId: source });
        expect(undone.status).toBe(mode === 'own' ? 200 : 409);
        if (mode === 'foreign') {
            expect(await durable(s.id)).toEqual(before);
            expect(await counts(s.id)).toEqual(count);
        }
        else
            expect(undone.data.draft.sections[0].blocks[0].annotations).toEqual((s.initial.sections[0]!.blocks[0] as import('@ossie/shared').DocumentStep).annotations);
    }
    finally {
        await a.close();
    }
});
async function moveAfterNewText(s: Awaited<ReturnType<typeof capturedStep>>, client: Client) {
    const saved = await durable(s.id), draft = decodeDraft(new Uint8Array(saved.encoded_state)) as DocumentDraft, section = draft.sections[0]!;
    const added = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, client, { generation: 1, action: 'create', blockId: null, placement: { sectionId: section.id, previousBlockId: s.stepId, nextBlockId: null }, expectedRevision: saved.revision, sourceOperationId: null, expectedOperationId: null });
    expect(added.status).toBe(200);
    const textId = added.data.operation.blockId, current = await durable(s.id), source = documentBlockPlacement(decodeDraft(new Uint8Array(current.encoded_state)) as DocumentDraft, s.stepId);
    const moved = await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, client, { generation: 1, move: { blockId: s.stepId, source, destination: { sectionId: section.id, previousBlockId: textId, nextBlockId: null } }, expectedRevision: current.revision, expectedMoveOperationId: null });
    expect(moved.status).toBe(200);
    return moved.data.operation;
}
test.each(['title', 'body', 'altText'] as const)('deletion original anchor retains foreign canonical-equal %s ownership after later own rewrite/move', async (field) => {
    const s = await capturedStep(`step-delete-causal-${field}`), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), hidden = await request(s.id, op, s.other.client, deletion(a.doc, s.stepId, 1));
        expect(hidden.status).toBe(200);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        const rewrite = (doc: Y.Doc) => {
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
            if (field === 'body') {
                const paragraph = (block.get('body') as Y.XmlFragment).get(0) as Y.XmlElement, text = paragraph.get(0) as Y.XmlText, delta = text.toDelta();
                text.delete(0, text.length);
                text.applyDelta(delta);
            }
            else {
                const text = block.get(field) as Y.Text, value = text.toString();
                text.delete(0, text.length);
                text.insert(0, value);
            }
        };
        const before = await durable(s.id), beforeCounts = await counts(s.id);
        await raw(s, s.auth, rewrite);
        expect((await durable(s.id)).revision).toBe(before.revision);
        expect(await counts(s.id)).toEqual(beforeCounts);
        await raw(s, await peerAuth(s), rewrite);
        const move = await moveAfterNewText(s, s.other.client), current = await durable(s.id), count = await counts(s.id);
        const redo = { ...inverse(restored.data, op, 'remove'), placement: move.after, expectedOperationId: move.operationId };
        expect((await request(s.id, crypto.randomUUID(), s.other.client, redo)).status).toBe(409);
        expect(await durable(s.id)).toEqual(current);
        expect(await counts(s.id)).toEqual(count);
    }
    finally {
        await a.close();
    }
});
test('foreign delete/restore after an original deletion remains a barrier after later own move', async () => {
    const s = await capturedStep('step-delete-life-barrier'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), hidden = await request(s.id, op, s.other.client, deletion(a.doc, s.stepId, 1));
        expect(hidden.status).toBe(200);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        const state = await durable(s.id), current = decodeDraft(new Uint8Array(state.encoded_state)) as DocumentDraft, foreignOp = crypto.randomUUID();
        const foreign = await request(s.id, foreignOp, s.actor.client, { generation: 1, action: 'delete', stepId: s.stepId, title: null, expectedRevision: state.revision, sourceOperationId: null, expectedOperationId: null, placement: documentBlockPlacement(current, s.stepId) });
        expect(foreign.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(foreign.data, foreignOp, 'restore'))).status).toBe(200);
        const move = await moveAfterNewText(s, s.other.client), before = await durable(s.id), count = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...inverse(restored.data, op, 'remove'), placement: move.after, expectedOperationId: move.operationId })).status).toBe(409);
        expect(await durable(s.id)).toEqual(before);
        expect(await counts(s.id)).toEqual(count);
    }
    finally {
        await a.close();
    }
});
test('fresh deletion does not rebase stale full-Step review or accept caller snapshots', async () => {
    const s = await capturedStep('step-delete-review'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const proposal = deletion(a.doc, s.stepId, 1), before = await durable(s.id);
        for (const bad of [{ ...proposal, initialStep: s.initial.sections[0]!.blocks[0] }, { ...proposal, title: 'private' }, { ...proposal, sourceOperationId: crypto.randomUUID() }, { ...proposal, placement: { ...proposal.placement, nextBlockId: createId() } }]) {
            expect((await request(s.id, crypto.randomUUID(), s.other.client, bad)).status).toBeOneOf([409, 422]);
            expect(await durable(s.id)).toEqual(before);
        }
        await raw(s, s.auth, doc => { const title = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get('title') as Y.Text); title.insert(0, 'Updated '); });
        // Direct store writes do not fan out; load their durable revision before stale HTTP review.
        await a.close();
        const fresh = connect(s.other.client, s.id);
        try {
            await fresh.ready();
            expect((await request(s.id, crypto.randomUUID(), s.other.client, proposal)).status).toBe(409);
        }
        finally {
            await fresh.close();
        }
        const count = await counts(s.id), state = await durable(s.id);
        await expect(commitDocumentStepOperation(fixture.db, await peerAuth(s), s.id, crypto.randomUUID(), { ...proposal, expectedRevision: state.revision }, state.revision, async () => { throw new Error('synthetic final lease failure'); }, { storageRoot, maxFileBytes: 1 })).rejects.toThrow('synthetic final lease failure');
        expect(await durable(s.id)).toEqual(state);
        expect(await counts(s.id)).toEqual(count);
    }
    finally {
        await a.close();
    }
});
test('live deletion receipts reject nullable live fields and purge scrubs full screenshot snapshots and causal metadata', async () => {
    const s = await capturedStep('step-delete-purge'), a = connect(s.other.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.other.client, deletion(a.doc, s.stepId, 1))).status).toBe(200);
        for (const field of ['generation', 'action', 'step_digest', 'proposal_digest', 'revision', 'initial_step', 'causal_anchor']) {
            await expect((async () => { await fixture.db.unsafe(`UPDATE document_step_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]); })()).rejects.toMatchObject({ code: 'ERR_POSTGRES_SERVER_ERROR' });
        }
        const saved = (await fixture.db `SELECT initial_step,causal_anchor FROM document_step_operations WHERE operation_id=${op}::uuid`)[0];
        expect(saved.initial_step).toEqual(s.initial.sections[0]!.blocks[0]);
        expect(saved.causal_anchor).not.toBeNull();
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const tombstone = (await fixture.db `SELECT * FROM document_step_operations WHERE actor_id=${s.other.userId} AND operation_id=${op}::uuid`)[0];
    for (const field of ['project_id', 'content_id', 'generation', 'step_id', 'action', 'placement', 'step_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_step', 'causal_anchor'])
        expect(tombstone[field]).toBeNull();
    expect((await fixture.db `SELECT id FROM document_step_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    expect((await fixture.db `SELECT id FROM document_screenshot_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    expect((await fixture.db `SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).length).toBe(0);
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
