import { commitDocumentAttachmentHistory } from "./document-attachment-history";
import { commitDocumentAttachment } from "./document-attachments";
import { purgeExpiredProjects } from "./project-maintenance";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitCollaborationUpdate } from "./collaboration-store";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editDraftLabel, canonicalAttachmentHistoryProposal, canonicalAttachmentHistoryState, type DocumentAttachmentHistoryProposal, buildCaptureDraft, createId, decodeDraft, getDocumentBody, ActorDraftUndo, canonicalAttachmentProposal, canonicalAttachmentState, type DocumentAttachmentProposal, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { readMediaFile, newStorageKey, writeMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-attachment-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(request, s) {
            return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, s) : api(request);
        } });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, { recursive: true, force: true });
});
async function request(path: string, client: Client, body?: object) {
    const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET", headers: {
            cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {})
        }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string, twoSteps = false, hiddenAlt = "Pink screenshot") {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assetId = createId(), key = newStorageKey();
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: "#f753a4" } }).png().toBuffer();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'source.png','Source',${createHash("sha256").update(bytes).digest("hex")},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    const input = { assetId, width: 9, height: 7, instruction: "Click", altText: "Pink screenshot", sourceUrl: "https://example.test/flow", click: { x: .1, y: .2 } };
    const bootstrap = buildCaptureDraft("document", "Pixel guide", "", twoSteps ? [input, input] : [input]);
    const stepId = (bootstrap.canonical as DocumentDraft).sections[0]!.blocks[0]!.id;
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, bootstrap.state);
        const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
        block.set("assetId", null);
        const hidden = block.get("altText") as Y.Text;
        hidden.delete(0, hidden.length);
        hidden.insert(0, hiddenAlt);
        bootstrap.state = Y.encodeStateAsUpdate(doc);
        bootstrap.canonical = decodeDraft(bootstrap.state);
    }
    finally {
        doc.destroy();
    }
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", twoSteps ? [assetId] : []));
    return { actor, auth, org, projectId, id: content.content.id as string, stepId, assetId, key, bytes };
}
async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
        if (await check())
            return;
        await Bun.sleep(10);
    }
    throw new Error(`Timed out: ${label}`);
}
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
function connect(client: Client, id: string, generation = 1) {
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/${generation}`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:${generation}`, document: doc, token: "", flushDelay: false });
    provider.attach();
    return { doc, provider, websocket, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "provider synced"); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
type Scope = Awaited<ReturnType<typeof setup>>;
type Choice = {
    assetId: string;
    key: string;
    bytes: Buffer;
};
const path = (s: Scope, op: string) => `/api/contents/${s.id}/attachment-operations/${op}`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const query = (s: Scope, body: DocumentAttachmentProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalAttachmentProposal({ contentId: s.id, ...body }))}`;
async function proposal(s: Scope, client: Client = s.actor.client): Promise<DocumentAttachmentProposal> {
    const result = await request(`/api/contents/${s.id}/steps/${s.stepId}/attachment-review?generation=1&attachmentAssetId=${s.assetId}`, client);
    expect(result.status).toBe(200);
    return { generation: 1, stepId: s.stepId, assetId: null, attachmentAssetId: s.assetId, baselineDigest: result.data.baselineDigest, altText: "Reviewed attachment screenshot", decorative: false, confirmation: true };
}
async function snapshot(s: Scope) {
    return { cleanup: await fixture.db `SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`, draft: await fixture.db `SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${s.id}`,
        content: await fixture.db `SELECT revision,generation FROM contents WHERE id=${s.id}`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
        audits: await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        history: await fixture.db `SELECT id FROM content_history WHERE content_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT operation_id FROM document_attachment_operations WHERE content_id=${s.id}`,
        assets: await fixture.db `SELECT id::text,sha256,original_key,source_asset_id::text FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
        references: await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
}
test("new attachment exposes immutable null-before and reviewed image-after eligibility", async () => {
    const s = await setup("attachment-history-eligible"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = await proposal(s), saved = await request(path(s, crypto.randomUUID()), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.history).toEqual({ before: { assetId: null, annotations: [], altText: "Pink screenshot", decorative: false }, after: { assetId: s.assetId, annotations: [], altText: body.altText, decorative: false } });
    }
    finally {
        await a.close();
    }
});
test("attachment Undo returns exact hidden alt despite a different reviewed description", async () => {
    const s = await setup("attachment-history-undo"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), saved = await request(path(s, source), s.actor.client, await proposal(s));
        expect(saved.status).toBe(200);
        const undo = await request(`/api/contents/${s.id}/attachment-history-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: s.assetId, sourceOperationId: source, action: "undo", expectedOperationId: source });
        expect(undo.status).toBe(200);
        expect(undo.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: null, altText: "Pink screenshot", annotations: [] });
    }
    finally {
        await a.close();
    }
});
const historyPath = (s: Scope, op: string) => `/api/contents/${s.id}/attachment-history-operations/${op}`;
function inverse(s: Scope, source: string, expected: string, action: 'undo' | 'redo' = 'undo'): DocumentAttachmentHistoryProposal {
    return { generation: 1, stepId: s.stepId, assetId: action === 'undo' ? s.assetId : null, sourceOperationId: source, action, expectedOperationId: expected };
}
const statusQuery = (s: Scope, body: DocumentAttachmentHistoryProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalAttachmentHistoryProposal({ contentId: s.id, ...body }))}`;
async function attach(s: Scope, client: Client = s.actor.client) { const body = await proposal(s, client), op = crypto.randomUUID(), result = await request(path(s, op), client, body); expect(result.status).toBe(200); return { op, body, result }; }
async function remove(s: Scope, client: Client = s.actor.client) { const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, client); expect(review.status).toBe(200); const op = crypto.randomUUID(); expect((await request(`/api/contents/${s.id}/removal-operations/${op}`, client, { generation: 1, stepId: s.stepId, assetId: review.data.step.assetId, baselineDigest: review.data.baselineDigest, confirmation: true })).status).toBe(200); return op; }
async function peer(s: Scope) {
    const p = await fixture.signup(`attachment-history-peer-${crypto.randomUUID()}`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${p.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${p.userId},'member')`;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${p.userId} AND kind='portal'`)[0] as Session;
    return { ...p, auth };
}
function alt(doc: Y.Doc, id: string) { return ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('altText')) as Y.Text; }
async function durable(s: Scope) { return { ...await snapshot(s), inverse: await fixture.db `SELECT operation_id FROM document_attachment_history_operations WHERE content_id=${s.id} ORDER BY id`, watermarks: await fixture.db `SELECT actor_id::text,sequence::text FROM document_screenshot_watermarks WHERE content_id=${s.id} ORDER BY actor_id` }; }
test('Member repeated attachment inverses restore exact state and preserve peer body, another Step and native identities', async () => {
    const s = await setup('attachment-history-member', true), p = await peer(s), a = connect(p.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const saved = await attach(s, p.client), block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!, identities = [block, block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(a.doc, s.stepId)], files = (await readdir(storageRoot)).sort();
        const prose = new Y.XmlText();
        prose.insert(0, 'Peer body survives attachment Undo');
        (getDocumentBody(b.doc, s.stepId).get(0) as Y.XmlElement).insert(0, [prose]);
        editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'title' }, 'Peer title', {});
        await b.ready();
        let latest = saved.op;
        for (const action of ['undo', 'redo', 'undo', 'redo'] as const) {
            const op = crypto.randomUUID(), result = await request(historyPath(s, op), p.client, inverse(s, saved.op, latest, action));
            expect(result.status).toBe(200);
            const state = action === 'undo' ? saved.result.data.operation.history.before : saved.result.data.operation.history.after, step = result.data.draft.sections[0].blocks[0];
            expect(canonicalAttachmentHistoryState({ assetId: step.assetId, annotations: step.annotations, altText: step.altText, decorative: step.decorative === true, ...(step.crop ? { crop: step.crop } : {}) } as never)).toBe(canonicalAttachmentHistoryState(state));
            expect(result.data.operation).toMatchObject({ sourceAssetId: action === 'undo' ? s.assetId : null, assetId: action === 'undo' ? null : s.assetId, action });
            expect(JSON.stringify(step.body)).toContain('Peer body survives attachment Undo');
            expect(step.title).toBe('Peer title');
            expect(step.sourceUrl).toBe('https://example.test/flow');
            expect(result.data.draft.sections[0].blocks[1].assetId).toBe(s.assetId);
            await waitFor(() => block.get('assetId') === state.assetId, 'attachment inverse fanout');
            expect([block, block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(a.doc, s.stepId)]).toEqual(identities);
            latest = op;
        }
        expect((await readdir(storageRoot)).sort()).toEqual(files);
        expect((await fixture.db `SELECT count(*)::int n FROM document_attachment_history_operations WHERE content_id=${s.id}`)[0].n).toBe(4);
        const refs = await fixture.db `SELECT asset_id::text,reference_kind FROM media_references WHERE project_id=${s.projectId}`;
        expect(refs.some((r: {
            asset_id: string;
            reference_kind: string;
        }) => r.asset_id === s.assetId && r.reference_kind === 'draft')).toBe(true);
        expect(refs.some((r: {
            asset_id: string;
            reference_kind: string;
        }) => r.asset_id === s.assetId && r.reference_kind === 'history')).toBe(true);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('partial inverse POST admission queues exact status; nonowner never reports false absence', async () => {
    const s = await setup('attachment-history-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined, otherServer: ReturnType<typeof Bun.serve> | undefined;
    try {
        await a.ready();
        const saved = await attach(s), body = inverse(s, saved.op, saved.op), op = crypto.randomUUID();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(server.url.origin + historyPath(s, op), { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        await entered;
        let settled = false;
        const status = request(historyPath(s, op) + statusQuery(s, body), s.actor.client).then(result => { settled = true; return result; });
        await Bun.sleep(40);
        expect(settled).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        other = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
        otherServer = Bun.serve({ port: 0, fetch: createApi(fixture.db, fixture.origin, { storageRoot }, other) });
        expect((await fetch(otherServer.url.origin + historyPath(s, crypto.randomUUID()) + statusQuery(s, body), { headers: { cookie: s.actor.client.cookie } })).status).toBe(503);
    }
    finally {
        admitted = null;
        otherServer?.stop(true);
        await other?.close();
        await a.close();
    }
});
test('final lease and session checks roll full inverse writes back; fresh membership loss after tenant wait denies', async () => {
    const s = await setup('attachment-history-rollback'), p = await peer(s), source = crypto.randomUUID();
    await commitDocumentAttachment(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, source, await proposal(s), 1, async () => { });
    const body = inverse(s, source, source), before = await durable(s);
    let reached = false;
    await expect(commitDocumentAttachmentHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('lease lost'); })).rejects.toThrow('lease lost');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '350 milliseconds' WHERE id=${p.auth.id}`;
    reached = false;
    await expect(commitDocumentAttachmentHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; await Bun.sleep(400); })).rejects.toThrow('Sign in');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${p.auth.id}`;
    let notify!: () => void, unlock!: () => void;
    const entered = new Promise<void>(resolve => { notify = resolve; }), released = new Promise<void>(resolve => { unlock = resolve; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; notify(); await released; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${p.userId}`; });
    try {
        await entered;
        const pending = commitDocumentAttachmentHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { }).then(() => null, error => error);
        await waitFor(async () => (await fixture.db `SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'inverse tenant wait');
        unlock();
        await blocker;
        expect((await pending).message).toContain('unavailable');
        expect(await durable(s)).toEqual(before);
    }
    finally {
        unlock();
        await blocker;
    }
});
test('purge scrubs original private snapshots and nullable inverse receipts while retaining actor UUID tombstones', async () => {
    const s = await setup('attachment-history-purge'), a = connect(s.actor.client, s.id);
    let source = '';
    let op = '';
    try {
        await a.ready();
        source = (await attach(s)).op;
        op = crypto.randomUUID();
        expect((await request(historyPath(s, op), s.actor.client, inverse(s, source, source))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const original = (await fixture.db `SELECT project_id,content_id,asset_id,before_state,after_state,causal_anchor FROM document_attachment_operations WHERE operation_id=${source}::uuid`)[0];
    expect(Object.values(original).every(value => value === null)).toBe(true);
    const receipt = (await fixture.db `SELECT project_id,content_id,step_id,source_asset_id,asset_id,source_operation_id,action,proposal_digest,state_digest,generation,revision FROM document_attachment_history_operations WHERE operation_id=${op}::uuid`)[0];
    expect(Object.values(receipt).every(value => value === null)).toBe(true);
    expect((await fixture.db `SELECT count(*)::int n FROM document_screenshot_watermarks WHERE content_id=${s.id}`)[0].n).toBe(0);
    expect((await request(historyPath(s, op) + statusQuery(s, inverse(s, source, source)), s.actor.client)).status).toBe(404);
});
test('blank hidden before differs from Decorative attachment and remains strict null on Undo', async () => {
    const s = await setup('attachment-history-blank', false, ''), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const text = alt(a.doc, s.stepId), body = { ...await proposal(s), altText: '', decorative: true }, source = crypto.randomUUID();
        const saved = await request(path(s, source), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.history.before).toEqual({ assetId: null, annotations: [], altText: '', decorative: false });
        const undo = crypto.randomUUID(), undone = await request(historyPath(s, undo), s.actor.client, inverse(s, source, source));
        expect(undone.status).toBe(200);
        expect(undone.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: null, annotations: [], altText: '' });
        expect(undone.data.draft.sections[0].blocks[0]).not.toHaveProperty('decorative');
        const redone = await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, source, undo, 'redo'));
        expect(redone.status).toBe(200);
        expect(redone.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: s.assetId, altText: '', decorative: true });
        expect(alt(a.doc, s.stepId)).toBe(text);
    }
    finally {
        await a.close();
    }
});
test('Undo reads no missing current original; missing Redo destination refuses without changes', async () => {
    const s = await setup('attachment-history-files'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await attach(s);
        await unlink(join(storageRoot, s.key));
        const undo = crypto.randomUUID(), undone = await request(historyPath(s, undo), s.actor.client, inverse(s, saved.op, saved.op));
        expect(undone.status).toBe(200);
        expect(undone.data.draft.sections[0].blocks[0].assetId).toBeNull();
        const before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, 'redo'))).status).toBe(409);
        expect(await durable(s)).toEqual(before);
        await writeMediaFile({ storageRoot, maxFileBytes: 1 }, s.key, s.bytes);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, 'redo'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
for (const mode of ['native', 'equal', 'semantic'] as const)
    test(`peer hidden ${mode} roundtrip survives later own attachment/inverse masking`, async () => {
        const s = await setup(`attachment-history-causal-${mode}`), p = await peer(s), a = connect(s.actor.client, s.id), b = connect(p.client, s.id);
        try {
            await a.ready();
            await b.ready();
            const first = await attach(s), undo = crypto.randomUUID();
            expect((await request(historyPath(s, undo), s.actor.client, inverse(s, first.op, first.op))).status).toBe(200);
            const before = await durable(s);
            if (mode === 'native') {
                editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'Peer hidden description', {});
                await b.ready();
                editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'Pink screenshot', {});
                await b.ready();
            }
            else if (mode === 'semantic') {
                await attach(s, p.client);
                await remove(s, p.client);
            }
            else {
                const doc = new Y.Doc();
                try {
                    Y.applyUpdate(doc, new Uint8Array(before.draft[0].encoded_state));
                    const vector = Y.encodeStateVector(doc), text = alt(doc, s.stepId), value = text.toString();
                    doc.transact(() => { text.delete(0, text.length); text.insert(0, value); });
                    await commitCollaborationUpdate(fixture.db, p.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), before.draft[0].revision);
                }
                finally {
                    doc.destroy();
                }
                const after = await durable(s);
                expect(after.draft[0].revision).toBe(before.draft[0].revision);
                expect(after.audits).toEqual(before.audits);
                expect(after.watermarks.length).toBe(2);
            }
            const second = await attach(s), secondUndo = crypto.randomUUID();
            expect((await request(historyPath(s, secondUndo), s.actor.client, inverse(s, second.op, second.op))).status).toBe(200);
            const stable = await durable(s);
            expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, secondUndo, 'redo'))).status).toBe(409);
            expect(await durable(s)).toEqual(stable);
        }
        finally {
            await a.close();
            await b.close();
        }
    });
test('wrong actor, nullable orientation and invalid original attachment shape cannot choose a destination; legacy recovers', async () => {
    const s = await setup('attachment-history-source'), p = await peer(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await attach(s), body = inverse(s, saved.op, saved.op), before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), p.client, body)).status).toBe(409);
        for (const patch of [{ assetId: null }, { assetId: undefined }, { action: 'redo' }, { destinationAssetId: s.assetId }, { anchor: '99' }, { before: {} }, { generation: '1' }])
            expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, { ...body, ...patch })).status).toBe(422);
        expect(await durable(s)).toEqual(before);
        await fixture.db `UPDATE document_attachment_operations SET after_state=jsonb_set(after_state,'{crop}','{"x":0,"y":0,"width":1,"height":1}'::jsonb) WHERE operation_id=${saved.op}::uuid`;
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        await fixture.db `UPDATE document_attachment_operations SET before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE operation_id=${saved.op}::uuid`;
        const recovered = await request(path(s, saved.op), s.actor.client, saved.body);
        expect(recovered.status).toBe(200);
        expect(recovered.data.operation.history).toBeNull();
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('cold exact nullable receipt survives newer null state and Restore before destination/generation fences', async () => {
    const s = await setup('attachment-history-recovery'), a = connect(s.actor.client, s.id);
    let op = '', body!: DocumentAttachmentHistoryProposal, receipt: unknown;
    try {
        await a.ready();
        const saved = await attach(s);
        body = inverse(s, saved.op, saved.op);
        op = crypto.randomUUID();
        const undone = await request(historyPath(s, op), s.actor.client, body);
        expect(undone.status).toBe(200);
        receipt = undone.data.operation;
        editDraftLabel(a.doc, { type: 'step', id: s.stepId, field: 'title' }, 'Newer null title', {});
        await a.ready();
    }
    finally {
        await a.close();
    }
    const status = await request(historyPath(s, op) + statusQuery(s, body), s.actor.client);
    expect(status.status).toBe(200);
    expect(status.data.operation).toEqual(receipt);
    expect((await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client)).data.operation).toBeNull();
    expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(503);
    await unlink(join(storageRoot, s.key));
    const points = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items;
    const initial = points.find((point: {
        revision: number;
    }) => point.revision === 1).id;
    expect((await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: initial, expectedGeneration: 1, expectedRevision: status.data.content.revision, confirmation: true })).status).toBe(200);
    const recovered = await request(historyPath(s, op), s.actor.client, body);
    expect(recovered.status).toBe(200);
    expect(recovered.data.recovered).toBe(true);
    expect(recovered.data.operation).toEqual(receipt);
    expect(recovered.data.content.generation).toBe(2);
    expect((await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client)).status).toBe(409);
    expect((await request(historyPath(s, op), s.actor.client, { ...body, expectedOperationId: crypto.randomUUID() })).status).toBe(409);
});
test('Remove Attach Save then Undo/Redo all crosses four-family latest guards', async () => {
    const s = await setup('attachment-history-mixed'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const initial = await attach(s), removed = await remove(s), attached = await attach(s);
        const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client), save = crypto.randomUUID();
        const annotation = { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, annotations: [{ id: createId(), type: 'box', x: .1, y: .1, width: .5, height: .5, label: 'Saved box' }], altText: 'Annotated', decorative: false, crop: { x: .1, y: .1, width: .7, height: .7 } };
        expect((await request(`/api/contents/${s.id}/annotation-operations/${save}`, s.actor.client, annotation)).status).toBe(200);
        const annotationInverse = { generation: 1, stepId: s.stepId, assetId: s.assetId, sourceOperationId: save, action: 'undo', expectedOperationId: save }, uSave = crypto.randomUUID();
        expect((await request(`/api/contents/${s.id}/annotation-history-operations/${uSave}`, s.actor.client, annotationInverse)).status).toBe(200);
        const uAttach = crypto.randomUUID();
        expect((await request(historyPath(s, uAttach), s.actor.client, inverse(s, attached.op, uSave))).status).toBe(200);
        const removalInverse = { generation: 1, stepId: s.stepId, assetId: null, sourceOperationId: removed, action: 'undo', expectedOperationId: uAttach }, uRemove = crypto.randomUUID();
        expect((await request(`/api/contents/${s.id}/removal-history-operations/${uRemove}`, s.actor.client, removalInverse)).status).toBe(200);
        const uInitial = crypto.randomUUID();
        expect((await request(historyPath(s, uInitial), s.actor.client, inverse(s, initial.op, uRemove))).status).toBe(200);
        const rInitial = crypto.randomUUID();
        expect((await request(historyPath(s, rInitial), s.actor.client, inverse(s, initial.op, uInitial, 'redo'))).status).toBe(200);
        const rRemove = crypto.randomUUID();
        expect((await request(`/api/contents/${s.id}/removal-history-operations/${rRemove}`, s.actor.client, { ...removalInverse, assetId: s.assetId, action: 'redo', expectedOperationId: rInitial })).status).toBe(200);
        const rAttach = crypto.randomUUID();
        expect((await request(historyPath(s, rAttach), s.actor.client, inverse(s, attached.op, rRemove, 'redo'))).status).toBe(200);
        const final = await request(`/api/contents/${s.id}/annotation-history-operations/${crypto.randomUUID()}`, s.actor.client, { ...annotationInverse, action: 'redo', expectedOperationId: rAttach });
        expect(final.status).toBe(200);
        expect(final.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: s.assetId, altText: 'Annotated', crop: annotation.crop, annotations: annotation.annotations });
    }
    finally {
        await a.close();
    }
});
test('own native alt Undo/Redo survives attachment inverse and raw asset bypass remains denied', async () => {
    const s = await setup('attachment-history-native'), a = connect(s.actor.client, s.id);
    let manager: Y.UndoManager | undefined;
    try {
        await a.ready();
        const text = alt(a.doc, s.stepId), origin = {};
        manager = new Y.UndoManager(text, { trackedOrigins: new Set([origin]) });
        editDraftLabel(a.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'Pink screenshot own', origin);
        await a.ready();
        manager.stopCapturing();
        const source = crypto.randomUUID(), body = { ...await proposal(s), altText: text.toString() }, result = await request(path(s, source), s.actor.client, body);
        expect(result.status).toBe(200);
        const saved = { op: source }, undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, saved.op, saved.op))).status).toBe(200);
        await waitFor(() => text.toString() === 'Pink screenshot own', 'native original restored');
        manager.undo();
        await a.ready();
        expect(text.toString()).toBe('Pink screenshot');
        manager.redo();
        await a.ready();
        expect(text.toString()).toBe('Pink screenshot own');
        expect(alt(a.doc, s.stepId)).toBe(text);
        const redo = await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, 'redo'));
        expect(redo.status).toBe(200);
        const before = await durable(s), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, new Uint8Array(before.draft[0].encoded_state));
            const vector = Y.encodeStateVector(doc);
            (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!.set('assetId', null);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), before.draft[0].revision)).rejects.toThrow('unsupported structure');
            expect(await durable(s)).toEqual(before);
        }
        finally {
            doc.destroy();
        }
    }
    finally {
        manager?.destroy();
        await a.close();
    }
});
test('exact inverse query and origin reject substitutes without effects', async () => {
    const s = await setup('attachment-history-wire'), body = inverse(s, crypto.randomUUID(), crypto.randomUUID()), op = crypto.randomUUID(), before = await durable(s);
    for (const query of ['', statusQuery(s, body) + '&generation=1', statusQuery(s, body) + '&extra=1'])
        expect((await request(historyPath(s, op) + query, s.actor.client)).status).toBe(422);
    expect((await fetch(server.url.origin + historyPath(s, op), { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: 'https://foreign.test', 'content-type': 'application/json' }, body: JSON.stringify(body) })).status).toBe(403);
    const stranger = await fixture.signup('attachment-history-outsider');
    expect((await request(historyPath(s, op) + statusQuery(s, body), stranger.client)).status).toBe(404);
    expect(await durable(s)).toEqual(before);
});
