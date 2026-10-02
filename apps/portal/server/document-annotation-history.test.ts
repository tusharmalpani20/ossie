import { commitDocumentAnnotationHistory } from "./document-annotation-history";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitDocumentAnnotations, annotationDigest } from "./document-annotations";
import { commitCollaborationUpdate } from "./collaboration-store";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { canonicalAnnotationHistoryProposal, type DocumentAnnotationHistoryProposal, buildCaptureDraft, createId, canonicalAnnotationProposal, canonicalAnnotationBaseline, editDraftLabel, getDocumentBody, type DocumentAnnotationProposal, type DocumentDraft } from "@ossie/shared";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { newStorageKey, writeMediaFile, readMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-annotations-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(request, s) { return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, s) : api(request); } });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, { recursive: true, force: true });
});
async function request(path: string, client: Client, body?: object) { const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assetId = createId(), key = newStorageKey(), bytes = Buffer.from("retained-original-" + label);
    await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'original.png','Original',${createHash("sha256").update(bytes).digest("hex")},'image/png',${bytes.length},800,600,${key},${newStorageKey()})`;
    const bootstrap = buildCaptureDraft("document", "Screenshot guide", "", [{ assetId, width: 800, height: 600, instruction: "Click button", altText: "A screenshot", sourceUrl: null, click: { x: 0.1, y: 0.2 } }]);
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]));
    const draft = bootstrap.canonical as DocumentDraft, step = draft.sections[0]!.blocks[0]!;
    return { actor, auth, org, projectId, id: content.content.id as string, stepId: step.id, assetId, key, bytes };
}
test("authorized editor reviews current screenshot annotation baseline and oriented source", async () => {
    const s = await setup("annotation-review");
    const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client);
    expect(review.status).toBe(200);
    expect(review.data.source).toEqual({ width: 800, height: 600 });
    expect(review.data.step).toMatchObject({ id: s.stepId, assetId: s.assetId, annotations: [], altText: "A screenshot", decorative: false });
    expect(review.data.baselineDigest).toMatch(/^[0-9a-f]{64}$/);
});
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
const path = (s: Scope, op: string) => `/api/contents/${s.id}/annotation-operations/${op}`;
async function proposal(s: Scope, client: Client = s.actor.client): Promise<DocumentAnnotationProposal> { const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, client); expect(review.status).toBe(200); return { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, annotations: [{ id: createId(), type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" }], altText: "Screenshot with target", decorative: false }; }
test("changed Save exposes immutable eligible before/after history", async () => {
    const s = await setup("annotation-history-eligible"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = await proposal(s), saved = await request(path(s, crypto.randomUUID()), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.history).toEqual({ before: { annotations: [], altText: "A screenshot", decorative: false }, after: { annotations: body.annotations, altText: body.altText, decorative: false } });
    }
    finally {
        await a.close();
    }
});
const historyPath = (s: Scope, op: string) => `/api/contents/${s.id}/annotation-history-operations/${op}`;
function inverse(s: Scope, source: string, expected: string, action: "undo" | "redo" = "undo"): DocumentAnnotationHistoryProposal {
    return { generation: 1, stepId: s.stepId, assetId: s.assetId, sourceOperationId: source, expectedOperationId: expected, action };
}
const statusQuery = (s: Scope, body: DocumentAnnotationHistoryProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${annotationDigest(canonicalAnnotationHistoryProposal({ contentId: s.id, ...body }))}`;
async function save(s: Scope, altText: string, annotations?: DocumentAnnotationProposal['annotations'], client: Client = s.actor.client) {
    const body = await proposal(s, client);
    body.altText = altText;
    if (annotations)
        body.annotations = annotations;
    const op = crypto.randomUUID(), result = await request(path(s, op), client, body);
    expect(result.status).toBe(200);
    return { op, body, result };
}
async function peer(s: Scope) {
    const p = await fixture.signup(`peer-${crypto.randomUUID()}`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${p.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${p.userId},'member')`;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${p.userId} AND kind='portal'`)[0] as Session;
    return { ...p, auth };
}
function alt(doc: Y.Doc, id: string) { return ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('altText')) as Y.Text; }
async function durable(s: Scope) {
    return { draft: await fixture.db `SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${s.id}`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
        audits: await fixture.db `SELECT id::text FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        history: await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT operation_id FROM document_annotation_history_operations WHERE content_id=${s.id} ORDER BY id`,
        watermarks: await fixture.db `SELECT actor_id::text,sequence::text FROM document_screenshot_watermarks WHERE content_id=${s.id} ORDER BY actor_id` };
}
test("two own Saves Undo both then Redo both preserve peer prose and original containers", async () => {
    const s = await setup('annotation-history-chain'), p = await peer(s), a = connect(s.actor.client, s.id), b = connect(p.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const first = await save(s, 'First description'), second = await save(s, 'Second description');
        const block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!, text = block.get('altText'), marks = block.get('annotations'), fragment = getDocumentBody(a.doc, s.stepId);
        const prose = new Y.XmlText();
        prose.insert(0, 'Peer prose');
        (getDocumentBody(b.doc, s.stepId).get(0) as Y.XmlElement).insert(0, [prose]);
        await b.ready();
        let latest = second.op;
        for (const [source, action, value] of [[second.op, 'undo', 'First description'], [first.op, 'undo', 'A screenshot'], [first.op, 'redo', 'First description'], [second.op, 'redo', 'Second description']] as const) {
            const op = crypto.randomUUID(), result = await request(historyPath(s, op), s.actor.client, inverse(s, source, latest, action));
            expect(result.status).toBe(200);
            latest = op;
            expect(result.data.draft.sections[0].blocks[0].altText).toBe(value);
            expect(JSON.stringify(result.data.draft)).toContain('Peer prose');
            await waitFor(() => alt(a.doc, s.stepId).toString() === value, 'inverse fanout');
            expect(block.get('altText')).toBe(text);
            expect(block.get('annotations')).toBe(marks);
            expect(getDocumentBody(a.doc, s.stepId)).toBe(fragment);
        }
        expect((await fixture.db `SELECT count(*)::int n FROM document_annotation_history_operations WHERE content_id=${s.id}`)[0].n).toBe(4);
        expect((await fixture.db `SELECT count(*)::int n FROM audit_events WHERE target_id=${s.id} AND operation IN('content.draft.annotations-undone','content.draft.annotations-redone')`)[0].n).toBe(4);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("peer native away/back remains a barrier after a later own Save and inverse", async () => {
    const s = await setup('annotation-history-peer'), p = await peer(s), a = connect(s.actor.client, s.id), b = connect(p.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const first = await save(s, 'First description');
        editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'Peer description', {});
        await b.ready();
        editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'First description', {});
        await b.ready();
        const second = await save(s, 'Second description'), undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, second.op, second.op))).status).toBe(200);
        const before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, undo))).status).toBe(409);
        expect(await durable(s)).toEqual(before);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("canonical-equal native rewrite advances foreign causality without audit/revision; harmless churn does not", async () => {
    for (const rewrite of [false, true]) {
        const s = await setup(`annotation-history-equal-${rewrite}`), p = await peer(s), a = connect(s.actor.client, s.id);
        try {
            await a.ready();
            const saved = await save(s, 'Saved description'), before = await durable(s), state = before.draft[0].encoded_state;
            const doc = new Y.Doc();
            try {
                Y.applyUpdate(doc, new Uint8Array(state));
                const vector = Y.encodeStateVector(doc), t = alt(doc, s.stepId);
                doc.transact(() => { if (rewrite) {
                    const value = t.toString();
                    t.delete(0, t.length);
                    t.insert(0, value);
                }
                else {
                    t.insert(3, 'temporary');
                    t.delete(3, 9);
                } }, {});
                await commitCollaborationUpdate(fixture.db, p.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), before.draft[0].revision);
            }
            finally {
                doc.destroy();
            }
            const after = await durable(s);
            expect(after.draft[0].revision).toBe(before.draft[0].revision);
            expect(after.audits).toEqual(before.audits);
            expect(after.history).toEqual(before.history);
            expect(after.watermarks.length).toBe(rewrite ? 2 : 1);
            const result = await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, saved.op));
            expect(result.status).toBe(rewrite ? 409 : 200);
        }
        finally {
            await a.close();
        }
    }
});
test("no-op and legacy Saves are ineligible and do not replace latest successful UUID", async () => {
    const s = await setup('annotation-history-noop'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const first = await save(s, 'Saved description'), fresh = await proposal(s);
        fresh.altText = first.body.altText;
        fresh.annotations = first.body.annotations;
        const noop = await request(path(s, crypto.randomUUID()), s.actor.client, fresh);
        expect(noop.data.operation.changed).toBe(false);
        expect(noop.data.operation.history).toBeNull();
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, first.op))).status).toBe(200);
        await fixture.db `UPDATE document_annotation_operations SET before_baseline=NULL,after_baseline=NULL,causal_anchor=NULL WHERE operation_id=${first.op}::uuid`;
        const recovery = await request(path(s, first.op), s.actor.client, first.body);
        expect(recovery.status).toBe(200);
        expect(recovery.data.operation.history).toBeNull();
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, first.op))).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test("Member inverses restore Crop/role/marks and keep unrelated labels; foreign sources cannot be used", async () => {
    const s = await setup('annotation-history-member'), p = await peer(s), a = connect(p.client, s.id);
    try {
        await a.ready();
        const body = await proposal(s, p.client);
        body.crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
        body.decorative = true;
        body.altText = '';
        const source = crypto.randomUUID();
        const saved = await request(path(s, source), p.client, body);
        expect(saved.status).toBe(200);
        editDraftLabel(a.doc, { type: 'step', id: s.stepId, field: 'title' }, 'Unrelated title', {});
        await a.ready();
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, source, source))).status).toBe(409);
        const undo = crypto.randomUUID(), result = await request(historyPath(s, undo), p.client, inverse(s, source, source));
        expect(result.status).toBe(200);
        expect(result.data.draft.sections[0].blocks[0]).toMatchObject({ altText: 'A screenshot', annotations: [], title: 'Unrelated title' });
        expect(result.data.draft.sections[0].blocks[0].crop).toBeUndefined();
        expect(result.data.draft.sections[0].blocks[0].decorative).toBeUndefined();
        const recovery = await request(historyPath(s, undo) + statusQuery(s, inverse(s, source, source)), p.client);
        expect(recovery.data.operation).toEqual(result.data.operation);
        const redo = await request(historyPath(s, crypto.randomUUID()), p.client, inverse(s, source, undo, 'redo'));
        expect(redo.status).toBe(200);
        expect(redo.data.draft.sections[0].blocks[0]).toMatchObject({ altText: '', decorative: true, crop: body.crop, annotations: body.annotations });
    }
    finally {
        await a.close();
    }
});
test("peer semantic away/back barrier is not masked by a later own Save", async () => {
    const s = await setup('annotation-history-semantic'), p = await peer(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const first = await save(s, 'Saved description');
        await save(s, 'Peer semantic description', undefined, p.client);
        await save(s, 'Saved description', first.body.annotations, p.client);
        const own = await save(s, 'Later own description'), undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, own.op, own.op))).status).toBe(200);
        const before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, undo))).status).toBe(409);
        expect(await durable(s)).toEqual(before);
    }
    finally {
        await a.close();
    }
});
test("exact cold recovery precedes old-generation and original-file fences, while fresh authority still applies", async () => {
    const s = await setup('annotation-history-recovery'), a = connect(s.actor.client, s.id);
    let body!: DocumentAnnotationHistoryProposal, op = '';
    let confirmed: unknown;
    try {
        await a.ready();
        const saved = await save(s, 'Saved description');
        body = inverse(s, saved.op, saved.op);
        op = crypto.randomUUID();
        const result = await request(historyPath(s, op), s.actor.client, body);
        expect(result.status).toBe(200);
        confirmed = result.data.operation;
    }
    finally {
        await a.close();
    }
    const before = await durable(s);
    expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(503);
    expect(await durable(s)).toEqual(before);
    await rm(join(storageRoot, s.key), { force: true });
    // A generation rollover retains receipts but makes all new old-generation actions stale.
    await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
    await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
    const status = await request(historyPath(s, op) + statusQuery(s, body), s.actor.client);
    expect(status.status).toBe(200);
    expect(status.data.operation).toEqual(confirmed);
    expect(status.data.content.generation).toBe(2);
    const replay = await request(historyPath(s, op), s.actor.client, body);
    expect(replay.status).toBe(200);
    expect(replay.data.recovered).toBe(true);
    expect(replay.data.operation).toEqual(confirmed);
    expect((await request(historyPath(s, op), s.actor.client, { ...body, action: 'redo' })).status).toBe(409);
    expect((await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client)).status).toBe(409);
    const stranger = await fixture.signup('annotation-history-stranger');
    expect((await request(historyPath(s, op) + statusQuery(s, body), stranger.client)).status).toBe(404);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${s.auth.id}`;
    expect((await request(historyPath(s, op) + statusQuery(s, body), s.actor.client)).status).toBe(401);
});
test("strict inverse wire guards reject snapshots, malformed UUIDs, origin and query substitutes without mutation", async () => {
    const s = await setup('annotation-history-strict'), body = inverse(s, crypto.randomUUID(), crypto.randomUUID()), op = crypto.randomUUID(), before = await durable(s);
    for (const invalid of [{ ...body, before: {} }, { ...body, anchor: '9' }, { ...body, sourceOperationId: s.stepId }, { ...body, assetId: [s.assetId] }, { ...body, generation: '1' }, { ...body, action: 'skip' }])
        expect((await request(historyPath(s, op), s.actor.client, invalid)).status).toBe(422);
    for (const q of ['', statusQuery(s, body) + '&generation=1', statusQuery(s, body) + '&extra=1'])
        expect((await request(historyPath(s, op) + q, s.actor.client)).status).toBe(422);
    expect((await fetch(server.url.origin + historyPath(s, op), { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: 'https://foreign.test', 'content-type': 'application/json' }, body: JSON.stringify(body) })).status).toBe(403);
    expect(await durable(s)).toEqual(before);
});
test("stream admission queues exact status behind partial inverse; nonowner refuses absence", async () => {
    const s = await setup('annotation-history-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined, otherServer: ReturnType<typeof Bun.serve> | undefined;
    try {
        await a.ready();
        const saved = await save(s, 'Saved description'), body = inverse(s, saved.op, saved.op), op = crypto.randomUUID();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(server.url.origin + historyPath(s, op), { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        await entered;
        let settled = false;
        const status = request(historyPath(s, op) + statusQuery(s, body), s.actor.client).then(value => { settled = true; return value; });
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
test("final lease/session guard rolls inverse state, receipts and watermarks back; missing original blocks new inverse", async () => {
    const s = await setup('annotation-history-rollback');
    const body = await proposal(s), source = crypto.randomUUID();
    await commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, source, body, 1, async () => { });
    const inverseBody = inverse(s, source, source), before = await durable(s);
    let reached = false;
    await expect(commitDocumentAnnotationHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverseBody, 2, async () => { reached = true; throw new Error('lease lost'); })).rejects.toThrow('lease lost');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '350 milliseconds' WHERE id=${s.auth.id}`;
    reached = false;
    await expect(commitDocumentAnnotationHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverseBody, 2, async () => { reached = true; await Bun.sleep(400); })).rejects.toThrow('Sign in');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${s.auth.id}`;
    await rm(join(storageRoot, s.key), { force: true });
    await expect(commitDocumentAnnotationHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverseBody, 2, async () => { })).rejects.toThrow();
    expect(await durable(s)).toEqual(before);
});
test("purge tombstones both receipt families and deletes causal watermarks", async () => {
    const s = await setup('annotation-history-purge'), a = connect(s.actor.client, s.id);
    let source = '';
    let op = '';
    try {
        await a.ready();
        source = (await save(s, 'Saved description')).op;
        op = crypto.randomUUID();
        expect((await request(historyPath(s, op), s.actor.client, inverse(s, source, source))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    expect((await fixture.db `SELECT count(*)::int n FROM document_screenshot_watermarks WHERE content_id=${s.id}`)[0].n).toBe(0);
    const old = (await fixture.db `SELECT before_baseline,after_baseline,causal_anchor,content_id FROM document_annotation_operations WHERE operation_id=${source}::uuid`)[0];
    expect(Object.values(old).every(value => value === null)).toBe(true);
    const receipt = (await fixture.db `SELECT project_id,content_id,step_id,asset_id,source_operation_id,action,proposal_digest,state_digest,generation,revision FROM document_annotation_history_operations WHERE operation_id=${op}::uuid`)[0];
    expect(Object.values(receipt).every(value => value === null)).toBe(true);
    expect((await request(historyPath(s, op) + statusQuery(s, inverse(s, source, source)), s.actor.client)).status).toBe(404);
});
test("membership lost during tenant lock wait denies inverse before any durable writes", async () => {
    const s = await setup('annotation-history-lock'), p = await peer(s), a = connect(p.client, s.id);
    let unlock!: () => void;
    try {
        await a.ready();
        const saved = await save(s, 'Saved description', undefined, p.client), body = inverse(s, saved.op, saved.op), before = await durable(s);
        let locked!: () => void;
        const entered = new Promise<void>(resolve => { locked = resolve; }), released = new Promise<void>(resolve => { unlock = resolve; });
        const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; locked(); await released; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${p.userId}`; });
        await entered;
        const pending = request(historyPath(s, crypto.randomUUID()), p.client, body);
        await waitFor(async () => (await fixture.db `SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'inverse tenant wait');
        unlock();
        await blocker;
        expect((await pending).status).toBe(404);
        expect(await durable(s)).toEqual(before);
    }
    finally {
        unlock?.();
        await a.close();
    }
});
test("own native alt Undo may change character ownership without blocking the saved inverse", async () => {
    const s = await setup('annotation-history-own-native'), savedBody = await proposal(s), source = crypto.randomUUID();
    await commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, source, savedBody, 1, async () => { });
    const state = (await durable(s)).draft[0].encoded_state, doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(state));
        const t = alt(doc, s.stepId), origin = {}, undo = new Y.UndoManager(t, { trackedOrigins: new Set([origin]) });
        let vector = Y.encodeStateVector(doc);
        doc.transact(() => { t.delete(0, t.length); t.insert(0, 'Own native edit'); }, origin);
        await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 2);
        vector = Y.encodeStateVector(doc);
        undo.undo();
        expect(t.toString()).toBe(savedBody.altText);
        await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 3);
        const result = await commitDocumentAnnotationHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverse(s, source, source), 4, async () => { });
        expect(result.draft.sections[0]!.blocks[0]).toMatchObject({ altText: 'A screenshot', annotations: [] });
        undo.destroy();
    }
    finally {
        doc.destroy();
    }
});
test("status absence is authoritative after a peer removed the screenshot", async () => {
    const s = await setup('annotation-history-absent'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await save(s, 'Saved description'), body = inverse(s, saved.op, saved.op);
        const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client);
        expect(review.status).toBe(200);
        const remove = await request(`/api/contents/${s.id}/removal-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, confirmation: true });
        expect(remove.status).toBe(200);
        const status = await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client);
        expect(status.status).toBe(200);
        expect(status.data.operation).toBeNull();
        expect(status.data.draft.sections[0].blocks[0].assetId).toBeNull();
    }
    finally {
        await a.close();
    }
});
