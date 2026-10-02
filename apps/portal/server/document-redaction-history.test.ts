import { commitDocumentRedactionHistory } from "./document-redaction-history";
import { purgeExpiredProjects } from "./project-maintenance";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitDocumentRedaction } from "./document-redactions";
import { commitCollaborationUpdate } from "./collaboration-store";
import { cleanupMediaFiles, readMediaFile } from "./media-storage";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editDraftLabel, canonicalRedactionHistoryProposal, type DocumentRedactionHistoryProposal, canonicalReplacementState, buildCaptureDraft, createId, decodeDraft, canonicalRedactionProposal, canonicalRedactionState, getDocumentBody, type DocumentRedactionProposal, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { newStorageKey, writeMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-redaction-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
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
async function setup(label: string, twoSteps = false, animated = false, cropped = true) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assetId = createId(), key = newStorageKey();
    const bytes = animated ? await sharp(Buffer.concat([Buffer.alloc(9 * 7 * 4, 120), Buffer.alloc(9 * 7 * 4, 220)]), { raw: { width: 9, height: 14, channels: 4, pageHeight: 7 } }).gif({ delay: [100, 200], loop: 3, keepDuplicateFrames: true }).toBuffer() : await sharp({ create: { width: 9, height: 7, channels: 4, background: "#f753a4" } }).png().toBuffer();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},${animated ? 'source.gif' : 'source.png'},'Source',${createHash("sha256").update(bytes).digest("hex")},${animated ? 'image/gif' : 'image/png'},${bytes.length},9,7,${key},${newStorageKey()})`;
    const input = { assetId, width: 9, height: 7, instruction: "Click", altText: "Pink screenshot", sourceUrl: null, click: { x: .1, y: .2 } };
    const bootstrap = buildCaptureDraft("document", "Pixel guide", "", twoSteps ? [input, input] : [input]);
    const stepId = (bootstrap.canonical as DocumentDraft).sections[0]!.blocks[0]!.id;
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, bootstrap.state);
        const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
        if (cropped)
            block.set("crop", { x: .1, y: .1, width: .8, height: .8 });
        (block.get("annotations") as Y.Array<unknown>).insert(0, [{ id: createId(), type: "blur", x: .1, y: .2, width: .3, height: .4, label: "Visual only" }]);
        bootstrap.state = Y.encodeStateAsUpdate(doc);
        bootstrap.canonical = decodeDraft(bootstrap.state);
    }
    finally {
        doc.destroy();
    }
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]));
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
const path = (s: Scope, operationId: string) => `/api/contents/${s.id}/redaction-operations/${operationId}`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const query = (s: Scope, body: DocumentRedactionProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalRedactionProposal({ contentId: s.id, ...body }))}`;
async function proposal(s: Scope, client: Client = s.actor.client): Promise<DocumentRedactionProposal> {
    const result = await request(`/api/contents/${s.id}/steps/${s.stepId}/redaction-review?generation=1`, client);
    expect(result.status).toBe(200);
    return { generation: 1, stepId: s.stepId, assetId: result.data.step.assetId, baselineDigest: result.data.baselineDigest,
        region: { x: .13, y: .22, width: .32, height: .36 }, altText: "Screenshot with sensitive pixels removed", decorative: false, confirmation: true };
}
async function snapshot(s: Scope) {
    return { draft: await fixture.db `SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${s.id}`,
        content: await fixture.db `SELECT revision,generation FROM contents WHERE id=${s.id}`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
        audits: await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        history: await fixture.db `SELECT id FROM content_history WHERE content_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT operation_id FROM document_redaction_operations WHERE content_id=${s.id}`,
        assets: await fixture.db `SELECT id::text,source_asset_id::text FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
        references: await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
}
test('confirmed redaction exposes source/derivative snapshots with retained Crop', async () => {
    const s = await setup('redaction-history-eligible'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await request(path(s, crypto.randomUUID()), s.actor.client, await proposal(s));
        expect(saved.status).toBe(200);
        expect(saved.data.operation.history).toMatchObject({ before: { assetId: s.assetId, altText: 'Pink screenshot', crop: { x: .1, y: .1, width: .8, height: .8 } }, after: { assetId: saved.data.operation.assetId, annotations: [], altText: 'Screenshot with sensitive pixels removed', crop: { x: .1, y: .1, width: .8, height: .8 } } });
    }
    finally {
        await a.close();
    }
});
test('redaction Undo restores original marks/source instead of rendering another asset', async () => {
    const s = await setup('redaction-history-undo'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), saved = await request(path(s, source), s.actor.client, await proposal(s));
        expect(saved.status).toBe(200);
        const undo = await request(`/api/contents/${s.id}/redaction-history-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: saved.data.operation.assetId, sourceOperationId: source, action: 'undo', expectedOperationId: source });
        expect(undo.status).toBe(200);
        expect(undo.data.draft.sections[0].blocks[0].assetId).toBe(s.assetId);
    }
    finally {
        await a.close();
    }
});
const historyPath = (s: Scope, op: string) => `/api/contents/${s.id}/redaction-history-operations/${op}`;
function inverse(s: Scope, sourceOperationId: string, expectedOperationId: string, assetId: string, action: 'undo' | 'redo' = 'undo'): DocumentRedactionHistoryProposal { return { generation: 1, stepId: s.stepId, assetId, sourceOperationId, expectedOperationId, action }; }
const statusQuery = (s: Scope, body: DocumentRedactionHistoryProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalRedactionHistoryProposal({ contentId: s.id, ...body }))}`;
async function redact(s: Scope, client: Client = s.actor.client, altText = 'Screenshot with sensitive pixels removed') {
    const body = { ...await proposal(s, client), altText }, op = crypto.randomUUID(), result = await request(path(s, op), client, body);
    expect(result.status).toBe(200);
    return { op, body, result, assetId: result.data.operation.assetId as string };
}
async function peer(s: Scope) { const p = await fixture.signup(`redaction-history-peer-${crypto.randomUUID()}`); await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${p.userId},'member')`; await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${p.userId},'member')`; const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${p.userId} AND kind='portal'`)[0] as Session; return { ...p, auth }; }
function alt(doc: Y.Doc, id: string) { return ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('altText')) as Y.Text; }
async function durable(s: Scope) { return { ...await snapshot(s), cleanup: await fixture.db `SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`, inverse: await fixture.db `SELECT operation_id FROM document_redaction_history_operations WHERE content_id=${s.id} ORDER BY id`, watermarks: await fixture.db `SELECT actor_id::text,sequence::text FROM document_screenshot_watermarks WHERE content_id=${s.id} ORDER BY actor_id` }; }
async function image(s: Scope, id: string) { const row = (await fixture.db `SELECT original_key,sha256,byte_size FROM media_assets WHERE project_id=${s.projectId} AND id=${id}`)[0]; return { key: row.original_key as string, bytes: await readMediaFile({ storageRoot, maxFileBytes: 1 }, row.original_key, Number(row.byte_size)), sha: row.sha256 as string }; }
test('Member repeated inverses preserve peer prose, source references, Crop and containers without new media', async () => {
    const s = await setup('redaction-history-member', true), p = await peer(s), a = connect(p.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const saved = await redact(s, p.client), original = await image(s, s.assetId), derivative = await image(s, saved.assetId), files = (await readdir(storageRoot)).sort(), assets = (await snapshot(s)).assets;
        const block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!, identities = [block, block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(a.doc, s.stepId)];
        const prose = new Y.XmlText();
        prose.insert(0, 'Peer prose survives redaction history');
        (getDocumentBody(b.doc, s.stepId).get(0) as Y.XmlElement).insert(0, [prose]);
        editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'title' }, 'Peer title', {});
        await b.ready();
        let latest = saved.op;
        for (const action of ['undo', 'redo', 'undo', 'redo'] as const) {
            const expected = action === 'undo' ? saved.assetId : s.assetId, op = crypto.randomUUID(), result = await request(historyPath(s, op), p.client, inverse(s, saved.op, latest, expected, action));
            expect(result.status).toBe(200);
            const target = action === 'undo' ? saved.result.data.operation.history.before : saved.result.data.operation.history.after, step = result.data.draft.sections[0].blocks[0];
            expect(canonicalReplacementState({ assetId: step.assetId, annotations: step.annotations, altText: step.altText, decorative: step.decorative === true, ...(step.crop ? { crop: step.crop } : {}) })).toBe(canonicalReplacementState(target));
            expect(JSON.stringify(step.body)).toContain('Peer prose survives redaction history');
            expect(step.title).toBe('Peer title');
            expect(step.crop).toEqual({ x: .1, y: .1, width: .8, height: .8 });
            expect(result.data.draft.sections[0].blocks[1].assetId).toBe(s.assetId);
            await waitFor(() => block.get('assetId') === target.assetId, 'redaction inverse fanout');
            expect([block, block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(a.doc, s.stepId)]).toEqual(identities);
            latest = op;
        }
        expect((await snapshot(s)).assets).toEqual(assets);
        expect((await readdir(storageRoot)).sort()).toEqual(files);
        expect((await image(s, s.assetId)).bytes).toEqual(original.bytes);
        expect((await image(s, saved.assetId)).bytes).toEqual(derivative.bytes);
        expect((await fixture.db `SELECT count(*)::int n FROM document_redaction_history_operations WHERE content_id=${s.id}`)[0].n).toBe(4);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('annotation Redaction Remove inverses share the fifth family latest guard in both directions', async () => {
    const s = await setup('redaction-history-mixed'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client), save = crypto.randomUUID(), saveBody = { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, annotations: [{ id: createId(), type: 'box', x: .2, y: .2, width: .3, height: .3, label: 'Saved mark' }], altText: 'Annotated', decorative: false, crop: { x: .2, y: .2, width: .6, height: .6 } };
        expect((await request(`/api/contents/${s.id}/annotation-operations/${save}`, s.actor.client, saveBody)).status).toBe(200);
        const redacted = await redact(s), removeReview = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client), remove = crypto.randomUUID();
        expect((await request(`/api/contents/${s.id}/removal-operations/${remove}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: redacted.assetId, baselineDigest: removeReview.data.baselineDigest, confirmation: true })).status).toBe(200);
        const uRemove = crypto.randomUUID(), removal = { generation: 1, stepId: s.stepId, assetId: null, sourceOperationId: remove, action: 'undo', expectedOperationId: remove };
        expect((await request(`/api/contents/${s.id}/removal-history-operations/${uRemove}`, s.actor.client, removal)).status).toBe(200);
        const uRedaction = crypto.randomUUID();
        expect((await request(historyPath(s, uRedaction), s.actor.client, inverse(s, redacted.op, uRemove, redacted.assetId))).status).toBe(200);
        const uSave = crypto.randomUUID(), annotation = { generation: 1, stepId: s.stepId, assetId: s.assetId, sourceOperationId: save, action: 'undo', expectedOperationId: uRedaction };
        expect((await request(`/api/contents/${s.id}/annotation-history-operations/${uSave}`, s.actor.client, annotation)).status).toBe(200);
        const rSave = crypto.randomUUID();
        expect((await request(`/api/contents/${s.id}/annotation-history-operations/${rSave}`, s.actor.client, { ...annotation, action: 'redo', expectedOperationId: uSave })).status).toBe(200);
        const rRedaction = crypto.randomUUID();
        expect((await request(historyPath(s, rRedaction), s.actor.client, inverse(s, redacted.op, rSave, s.assetId, 'redo'))).status).toBe(200);
        expect((await request(`/api/contents/${s.id}/removal-history-operations/${crypto.randomUUID()}`, s.actor.client, { ...removal, assetId: redacted.assetId, action: 'redo', expectedOperationId: rRedaction })).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
for (const mode of ['native', 'equal', 'semantic'] as const)
    test(`peer ${mode} roundtrip cannot be masked by a later own redaction and inverse`, async () => {
        const s = await setup(`redaction-history-peer-${mode}`), p = await peer(s), a = connect(s.actor.client, s.id), b = connect(p.client, s.id);
        try {
            await a.ready();
            await b.ready();
            const first = await redact(s), before = await durable(s);
            if (mode === 'native') {
                editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, 'Peer description', {});
                await b.ready();
                editDraftLabel(b.doc, { type: 'step', id: s.stepId, field: 'altText' }, first.body.altText, {});
                await b.ready();
            }
            else if (mode === 'semantic') {
                const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/replacement-review?generation=1&replacementAssetId=${s.assetId}`, p.client);
                expect((await request(`/api/contents/${s.id}/replacement-operations/${crypto.randomUUID()}`, p.client, { generation: 1, stepId: s.stepId, assetId: first.assetId, replacementAssetId: s.assetId, baselineDigest: review.data.baselineDigest, altText: first.body.altText, decorative: false, confirmation: true })).status).toBe(200);
                const back = await request(`/api/contents/${s.id}/steps/${s.stepId}/replacement-review?generation=1&replacementAssetId=${first.assetId}`, p.client);
                expect((await request(`/api/contents/${s.id}/replacement-operations/${crypto.randomUUID()}`, p.client, { generation: 1, stepId: s.stepId, assetId: s.assetId, replacementAssetId: first.assetId, baselineDigest: back.data.baselineDigest, altText: first.body.altText, decorative: false, confirmation: true })).status).toBe(200);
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
            const second = await redact(s), undo = crypto.randomUUID();
            expect((await request(historyPath(s, undo), s.actor.client, inverse(s, second.op, second.op, second.assetId))).status).toBe(200);
            const stable = await durable(s);
            expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, first.op, undo, first.assetId))).status).toBe(409);
            expect(await durable(s)).toEqual(stable);
        }
        finally {
            await a.close();
            await b.close();
        }
    });
test('destination-only source/derivative verification permits missing current bytes but rejects either missing destination', async () => {
    const s = await setup('redaction-history-files'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await redact(s), derivative = await image(s, saved.assetId);
        await unlink(join(storageRoot, s.key));
        const stable = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, saved.op, saved.assetId))).status).toBe(409);
        expect(await durable(s)).toEqual(stable);
        await writeMediaFile({ storageRoot, maxFileBytes: 1 }, s.key, s.bytes);
        await unlink(join(storageRoot, derivative.key));
        const undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, saved.op, saved.op, saved.assetId))).status).toBe(200);
        const before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, s.assetId, 'redo'))).status).toBe(409);
        expect(await durable(s)).toEqual(before);
        await writeMediaFile({ storageRoot, maxFileBytes: 1 }, derivative.key, derivative.bytes);
        await unlink(join(storageRoot, s.key));
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, s.assetId, 'redo'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('all-frame originals and derivative are reused verbatim through Redo without new media', async () => {
    const s = await setup('redaction-history-animation', false, true), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await redact(s), derivative = await image(s, saved.assetId), metadata = await sharp(derivative.bytes, { animated: true }).metadata();
        expect(metadata.pages).toBe(2);
        expect(metadata.delay).toEqual([100, 200]);
        expect(metadata.loop).toBe(3);
        const assets = (await snapshot(s)).assets, files = (await readdir(storageRoot)).sort(), undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, saved.op, saved.op, saved.assetId))).status).toBe(200);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, saved.op, undo, s.assetId, 'redo'))).status).toBe(200);
        expect((await snapshot(s)).assets).toEqual(assets);
        expect((await readdir(storageRoot)).sort()).toEqual(files);
        expect((await image(s, saved.assetId)).bytes).toEqual(derivative.bytes);
        expect((await image(s, s.assetId)).bytes).toEqual(s.bytes);
    }
    finally {
        await a.close();
    }
});
test('unchanged reviewed alt preserves native Undo and raw screenshot bypass remains denied', async () => {
    const s = await setup('redaction-history-native'), a = connect(s.actor.client, s.id);
    let manager: Y.UndoManager | undefined;
    try {
        await a.ready();
        const text = alt(a.doc, s.stepId), origin = {};
        manager = new Y.UndoManager(text, { trackedOrigins: new Set([origin]) });
        a.doc.transact(() => text.insert(text.length, ' own'), origin);
        await a.ready();
        const saved = await redact(s, s.actor.client, text.toString()), undo = crypto.randomUUID();
        expect((await request(historyPath(s, undo), s.actor.client, inverse(s, saved.op, saved.op, saved.assetId))).status).toBe(200);
        await waitFor(() => ((a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get('assetId')) === s.assetId, 'source fanout');
        expect(alt(a.doc, s.stepId)).toBe(text);
        manager.undo();
        await a.ready();
        expect(text.toString()).toBe('Pink screenshot');
        manager.redo();
        await a.ready();
        expect(text.toString()).toBe('Pink screenshot own');
        const before = await durable(s), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, new Uint8Array(before.draft[0].encoded_state));
            const vector = Y.encodeStateVector(doc);
            (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!.set('assetId', saved.assetId);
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
test('original source/derivative/Crop/empty marks cannot be substituted; legacy exactly recovers without eligibility', async () => {
    const s = await setup('redaction-history-source'), p = await peer(s), stranger = await fixture.signup('redaction-history-outsider'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await redact(s), body = inverse(s, saved.op, saved.op, saved.assetId), before = await durable(s);
        expect((await request(historyPath(s, crypto.randomUUID()), p.client, body)).status).toBe(409);
        expect((await request(historyPath(s, crypto.randomUUID()), stranger.client, body)).status).toBe(404);
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, { ...body, assetId: s.assetId })).status).toBe(409);
        expect(await durable(s)).toEqual(before);
        const original = (await fixture.db `SELECT after_state FROM document_redaction_operations WHERE operation_id=${saved.op}::uuid`)[0].after_state;
        for (const patch of [{ assetId: s.assetId }, { crop: { x: 0, y: 0, width: 1, height: 1 } }, { annotations: [{ id: createId(), type: 'box', x: 0, y: 0, width: .5, height: .5, label: 'Injected' }] }]) {
            await fixture.db `UPDATE document_redaction_operations SET after_state=${JSON.stringify({ ...original, ...patch })}::text::jsonb WHERE operation_id=${saved.op}::uuid`;
            expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        }
        await fixture.db `UPDATE document_redaction_operations SET before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE operation_id=${saved.op}::uuid`;
        const recovered = await request(path(s, saved.op), s.actor.client, saved.body);
        expect(recovered.status).toBe(200);
        expect(recovered.data.operation.history).toBeNull();
        expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('cold exact receipt survives newer state, Restore and missing destination; no prior validates null Step', async () => {
    const s = await setup('redaction-history-recovery'), a = connect(s.actor.client, s.id);
    let body!: DocumentRedactionHistoryProposal, op = '', receipt: unknown;
    try {
        await a.ready();
        const saved = await redact(s);
        body = inverse(s, saved.op, saved.op, saved.assetId);
        op = crypto.randomUUID();
        const undone = await request(historyPath(s, op), s.actor.client, body);
        expect(undone.status).toBe(200);
        receipt = undone.data.operation;
        editDraftLabel(a.doc, { type: 'step', id: s.stepId, field: 'title' }, 'Newer title', {});
        await a.ready();
        const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client);
        expect((await request(`/api/contents/${s.id}/removal-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, confirmation: true })).status).toBe(200);
    }
    finally {
        await a.close();
    }
    const current = await request(historyPath(s, op) + statusQuery(s, body), s.actor.client);
    expect(current.status).toBe(200);
    expect(current.data.operation).toEqual(receipt);
    expect(current.data.draft.sections[0].blocks[0].assetId).toBeNull();
    const absent = await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client);
    expect(absent.status).toBe(200);
    expect(absent.data.operation).toBeNull();
    expect((await request(historyPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(503);
    const points = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items;
    const point = points.find((p: {
        revision: number;
    }) => p.revision === 1).id;
    expect((await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: point, expectedGeneration: 1, expectedRevision: current.data.content.revision, confirmation: true })).status).toBe(200);
    await unlink(join(storageRoot, s.key));
    const replay = await request(historyPath(s, op), s.actor.client, body);
    expect(replay.status).toBe(200);
    expect(replay.data.recovered).toBe(true);
    expect(replay.data.operation).toEqual(receipt);
    expect(replay.data.content.generation).toBe(2);
    expect((await request(historyPath(s, crypto.randomUUID()) + statusQuery(s, body), s.actor.client)).status).toBe(409);
    expect((await request(historyPath(s, op), s.actor.client, { ...body, action: 'redo' })).status).toBe(409);
});
test('strict inverse origin/proposal/status denies private substitutes without writes', async () => {
    const s = await setup('redaction-history-wire'), body = inverse(s, crypto.randomUUID(), crypto.randomUUID(), s.assetId), op = crypto.randomUUID(), before = await durable(s);
    for (const patch of [{ assetId: null }, { assetId: undefined }, { action: 'remove' }, { destinationAssetId: s.assetId }, { anchor: '2' }, { before: {} }, { generation: '1' }])
        expect((await request(historyPath(s, op), s.actor.client, { ...body, ...patch })).status).toBe(422);
    for (const query of ['', statusQuery(s, body) + '&generation=1', statusQuery(s, body) + '&extra=1'])
        expect((await request(historyPath(s, op) + query, s.actor.client)).status).toBe(422);
    expect((await fetch(server.url.origin + historyPath(s, op), { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: 'https://foreign.test', 'content-type': 'application/json' }, body: JSON.stringify(body) })).status).toBe(403);
    expect(await durable(s)).toEqual(before);
});
test('partial inverse POST admission queues exact status; nonowner never reports false absence', async () => {
    const s = await setup('redaction-history-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined, otherServer: ReturnType<typeof Bun.serve> | undefined;
    try {
        await a.ready();
        const saved = await redact(s), body = inverse(s, saved.op, saved.op, saved.assetId), op = crypto.randomUUID();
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
    const s = await setup('redaction-history-rollback'), p = await peer(s), source = crypto.randomUUID();
    await commitDocumentRedaction(fixture.db, { storageRoot, maxFileBytes: 25 * 1024 * 1024 }, p.auth, s.id, source, await proposal(s), 1, async () => { });
    const body = inverse(s, source, source, (await fixture.db `SELECT asset_id::text FROM document_redaction_operations WHERE operation_id=${source}::uuid`)[0].asset_id), before = await durable(s);
    let reached = false;
    await expect(commitDocumentRedactionHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('lease lost'); })).rejects.toThrow('lease lost');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '350 milliseconds' WHERE id=${p.auth.id}`;
    reached = false;
    await expect(commitDocumentRedactionHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; await Bun.sleep(400); })).rejects.toThrow('Sign in');
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${p.auth.id}`;
    let notify!: () => void, unlock!: () => void;
    const entered = new Promise<void>(resolve => { notify = resolve; }), released = new Promise<void>(resolve => { unlock = resolve; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; notify(); await released; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${p.userId}`; });
    try {
        await entered;
        const pending = commitDocumentRedactionHistory(fixture.db, { storageRoot, maxFileBytes: 1 }, p.auth, s.id, crypto.randomUUID(), body, 2, async () => { }).then(() => null, error => error);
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
test('purge scrubs original private snapshots and non-null inverse receipts while retaining actor UUID tombstones', async () => {
    const s = await setup('redaction-history-purge'), a = connect(s.actor.client, s.id);
    let source = '';
    let op = '';
    let derived = '';
    try {
        await a.ready();
        const saved = await redact(s);
        source = saved.op;
        derived = saved.assetId;
        op = crypto.randomUUID();
        expect((await request(historyPath(s, op), s.actor.client, inverse(s, source, source, derived))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const original = (await fixture.db `SELECT project_id,content_id,asset_id,before_state,after_state,causal_anchor FROM document_redaction_operations WHERE operation_id=${source}::uuid`)[0];
    expect(Object.values(original).every(value => value === null)).toBe(true);
    const receipt = (await fixture.db `SELECT project_id,content_id,step_id,source_asset_id,asset_id,source_operation_id,action,proposal_digest,state_digest,generation,revision FROM document_redaction_history_operations WHERE operation_id=${op}::uuid`)[0];
    expect(Object.values(receipt).every(value => value === null)).toBe(true);
    expect((await fixture.db `SELECT count(*)::int n FROM document_screenshot_watermarks WHERE content_id=${s.id}`)[0].n).toBe(0);
    expect((await request(historyPath(s, op) + statusQuery(s, inverse(s, source, source, derived)), s.actor.client)).status).toBe(404);
});
test('absent Crop remains absent and reviewed Decorative blank restores with exact source orientation', async () => {
    const s = await setup('redaction-history-blank', false, false, false), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = { ...await proposal(s), altText: '', decorative: true }, source = crypto.randomUUID(), saved = await request(path(s, source), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.history.before).not.toHaveProperty('crop');
        expect(saved.data.operation.history.after).not.toHaveProperty('crop');
        const undo = crypto.randomUUID(), restored = await request(historyPath(s, undo), s.actor.client, inverse(s, source, source, saved.data.operation.assetId));
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: s.assetId, altText: 'Pink screenshot' });
        expect(restored.data.draft.sections[0].blocks[0]).not.toHaveProperty('decorative');
        const redone = await request(historyPath(s, crypto.randomUUID()), s.actor.client, inverse(s, source, undo, s.assetId, 'redo'));
        expect(redone.status).toBe(200);
        expect(redone.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: saved.data.operation.assetId, altText: '', decorative: true, annotations: [] });
        expect(redone.data.draft.sections[0].blocks[0]).not.toHaveProperty('crop');
    }
    finally {
        await a.close();
    }
});
