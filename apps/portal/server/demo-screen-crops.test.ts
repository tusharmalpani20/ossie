import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildCaptureDraft, createId, decodeDraft, editDraftLabel, createDemoCta, createDemoHighlight, createDemoTextNote, draftBodyToNative, type DemoDraft, } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createContent, purgeProjectContents } from "./content-store";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { commitCollaborationUpdate } from "./collaboration-store";
import type { Session } from "./core";
const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_crop_070" });
let storageRoot: string, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
    const url = new URL(Bun.env.DATABASE_URL ?? "");
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:")
        throw Error("Local PostgreSQL required");
    if (url.hostname !== "127.0.0.1" || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname))
        throw Error("Exact local test database required");
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-crop-server-070-"));
    service = await createCollaboration(fixture.db, fixture.origin, {
        storageRoot,
    });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
    server = Bun.serve({
        port: 0,
        websocket: service.adapter.websocket,
        fetch(req, s) {
            return req.headers.get("upgrade") ? service.adapter.handleUpgrade(req, s) : api(req);
        },
    });
});
afterAll(async () => {
    try {
        await service?.close();
    }
    finally {
        try {
            server?.stop(true);
            await fixture.teardown();
        }
        finally {
            if (storageRoot)
                await rm(storageRoot, { recursive: true, force: true });
        }
    }
});
async function wait(check: () => boolean) {
    const until = Date.now() + 5000;
    while (!check()) {
        if (Date.now() > until)
            throw Error("Provider sync timeout");
        await Bun.sleep(10);
    }
}
function connect(client: Client, id: string) {
    const Socket = WebSocket as unknown as new (url: string, options: {
        headers: Record<string, string>;
    }) => WebSocket;
    class AuthSocket extends Socket {
        constructor(url: string) {
            super(url, {
                headers: { cookie: client.cookie, origin: fixture.origin },
            });
        }
    }
    const websocket = new HocuspocusProviderWebsocket({
        url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`,
        WebSocketPolyfill: AuthSocket,
        maxAttempts: 1,
    });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({
        websocketProvider: websocket,
        name: `draft:${id}:1`,
        document: doc,
        token: "",
        flushDelay: false,
    });
    provider.attach();
    return {
        doc,
        async ready() {
            await wait(() => provider.isSynced && !provider.hasUnsyncedChanges);
        },
        async close() {
            provider.destroy();
            websocket.destroy();
            doc.destroy();
            await Bun.sleep(20);
        },
    };
}
async function request(id: string, op: string, client: Client, body?: object, family = "demo-screen-crop") {
    const response = await fetch(`${server.url.origin}/api/contents/${id}/${family}-operations/${op}${body ? "" : "?generation=1"}`, {
        method: body ? "POST" : "GET",
        headers: {
            cookie: client.cookie,
            ...(body ? { origin: fixture.origin, "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json() };
}
const sha = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
const area = { x: .25, y: .2, width: .5, height: .6 };
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bytes = await sharp({ create: { width: 800, height: 450, channels: 4, background: "#834bca" } }).png().toBuffer(), key = newStorageKey(), assetId = createId();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'original.png','Original',${sha(bytes)},'image/png',${bytes.length},800,450,${key},${newStorageKey()})`;
    const bootstrap = buildCaptureDraft('demo', 'Crop Demo', 'Unrelated summary', [{ assetId, width: 800, height: 450, instruction: 'Outside Guide', altText: 'Original image', sourceUrl: null, click: { x: .05, y: .95 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bootstrap.state);
    const draft = decodeDraft(bootstrap.state) as DemoDraft, sourceId = draft.chapters[0]!.screens[0]!.id, guideId = draft.chapters[0]!.screens[0]!.overlays[0]!.id;
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    let previous = guideId;
    const cta = createId();
    createDemoCta(doc, cta, { title: 'CTA', accessibleText: 'Continue', rect: { x: .05, y: .1, width: .9, height: .8 }, style: 'primary', destination: { type: 'finish' } }, { screenId: sourceId, previousOverlayId: previous, nextOverlayId: null }, {});
    previous = cta;
    const highlight = createId();
    createDemoHighlight(doc, highlight, { title: 'Highlight', tooltip: 'Literal tooltip', rect: { x: .1, y: .1, width: .8, height: .8 }, style: 'outline', intensity: 'medium', color: 'highlight' }, { screenId: sourceId, previousOverlayId: previous, nextOverlayId: null }, {});
    previous = highlight;
    const note = createId();
    createDemoTextNote(doc, note, { title: 'Text note', rect: { x: .2, y: .2, width: .6, height: .5 } }, { screenId: sourceId, previousOverlayId: previous, nextOverlayId: null }, {});
    overlays.get(note)!.set('body', draftBodyToNative({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Exact rich prose', marks: [{ type: 'bold' }] }] }] }));
    bootstrap.state = Y.encodeStateAsUpdate(doc);
    bootstrap.canonical = decodeDraft(bootstrap.state);
    doc.destroy();
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, 'capture', [assetId]));
    const member = await fixture.signup(label + '-member');
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId });
    return { actor, member, auth, org, projectId, id: created.content.id as string, assetId, key, bytes, sourceId, guideId, source: (bootstrap.canonical as DemoDraft).chapters[0]!.screens[0]! };
}
type Scope = Awaited<ReturnType<typeof setup>>;
function proposal(s: Scope, crop: typeof area | null = area, revision = 1, source = s.source) { return { generation: 1, action: 'save' as const, screenId: s.sourceId, expectedScreenDigest: sha(JSON.stringify(source)), crop, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function inverse(operation: any, source: string, action: 'undo' | 'redo', screen: any) { return { generation: 1, action, screenId: operation.screenId, expectedScreenDigest: sha(JSON.stringify(screen)), crop: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: operation.operationId }; }
function screen(data: any) { return data.draft.chapters.flatMap((c: any) => c.screens).find((s: any) => s.id === data.operation.screenId); }
function native(bytes: Uint8Array) {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, bytes);
        const root = doc.getMap("draft");
        const identity = (value: any) => (value ? (value._item?.id ?? null) : null);
        return Object.fromEntries(["chapters", "screens", "overlays"].map((key) => {
            const map = root.get(key) as Y.Map<Y.Map<unknown>>;
            return [
                key,
                {
                    map: identity(map),
                    records: [...map]
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([id, record]) => ({
                        id,
                        map: identity(record),
                        fields: [...record]
                            .filter(([, v]) => v instanceof Y.AbstractType)
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([name, v]) => ({ name, id: identity(v) })),
                    })),
                },
            ];
        }));
    }
    finally {
        doc.destroy();
    }
}
async function state(s: Scope) {
    return new Uint8Array((await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state);
}
async function claims(s: Scope) {
    const rows = await fixture.db `SELECT id::text,encoded_state FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
    const expected: string[] = [];
    for (const row of [
        { id: s.id, encoded_state: await state(s), kind: "draft" },
        ...rows.map((r: any) => ({ ...r, kind: "history" })),
    ]) {
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, row.encoded_state);
            const draft = decodeDraft(row.encoded_state) as DemoDraft;
            const screens = doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>;
            const ids = [...new Set([...screens.values()].map((v) => v.get("assetId") as string))];
            expect(draft.kind).toBe("demo");
            ids.forEach((id) => expected.push(`${row.kind}:${row.id}:${id}`));
        }
        finally {
            doc.destroy();
        }
    }
    const actual = await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId}`;
    expect(actual.map((r: any) => `${r.reference_kind}:${r.reference_id}:${r.asset_id}`).sort()).toEqual(expected.sort());
}
async function durable(s: Scope) {
    return {
        content: await fixture.db `SELECT to_jsonb(c) AS row FROM contents c WHERE id=${s.id}`,
        draft: await fixture.db `SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`,
        history: await fixture.db `SELECT to_jsonb(h) AS row FROM content_history h WHERE content_id=${s.id} ORDER BY id`,
        audits: await fixture.db `SELECT to_jsonb(a) AS row FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT to_jsonb(o) AS row FROM demo_screen_crop_operations o WHERE content_id=${s.id} ORDER BY id`,
        claims: await fixture.db `SELECT to_jsonb(r) AS row FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id`,
        assets: await fixture.db `SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`,
        screenMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_screen_watermarks w WHERE content_id=${s.id} ORDER BY screen_id,actor_id`,
        guideMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_guide_watermarks w WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
        destinationMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_guide_destination_watermarks w WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
        chapterMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_chapter_watermarks w WHERE content_id=${s.id} ORDER BY chapter_id,actor_id`,
        ctaMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_cta_watermarks w WHERE content_id=${s.id} ORDER BY cta_id,actor_id`,
        ctaSaveMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_cta_save_watermarks w WHERE content_id=${s.id} ORDER BY cta_id,actor_id`,
        highlightMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_highlight_watermarks w WHERE content_id=${s.id} ORDER BY highlight_id,actor_id`,
        textMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_text_note_watermarks w WHERE content_id=${s.id} ORDER BY note_id,actor_id`,
        textSaveMarks: await fixture.db `SELECT to_jsonb(w) AS row FROM demo_text_note_save_watermarks w WHERE content_id=${s.id} ORDER BY note_id,actor_id`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
    };
}
test('Member saves crop while preserving excluded Guide, mixed Overlay geometry, native containers and originals', async () => {
    const s = await setup('crop-mixed'), room = connect(s.member.client, s.id);
    try {
        await room.ready();
        const before = await durable(s), identity = native(await state(s)), op = crypto.randomUUID(), input = proposal(s);
        const saved = await request(s.id, op, s.member.client, input);
        expect(saved.status).toBe(200);
        const expected = { ...s.source, crop: area };
        expect(screen(saved.data)).toEqual(expected);
        expect(screen(saved.data).overlays.map((o: any) => o.type)).toEqual(['guide', 'cta', 'highlight', 'text']);
        expect(screen(saved.data).overlays[0].point).toEqual({ x: .05, y: .95 });
        expect(saved.data.operation).toEqual({ operationId: op, action: 'save', screenId: s.sourceId, beforeDigest: sha(JSON.stringify(s.source)), afterDigest: sha(JSON.stringify(expected)), sourceOperationId: null, generation: 1, revision: 2, history: { before: s.source, after: expected } });
        expect(native(await state(s))).toEqual(identity);
        const after = await durable(s);
        expect(after.assets).toEqual(before.assets);
        expect(after.history).toHaveLength(2);
        expect(after.audits).toHaveLength(2);
        expect(after.history[0]).toEqual(before.history[0]);
        await claims(s);
        expect(await Bun.file(join(storageRoot, s.key)).bytes()).toEqual(s.bytes);
        const replay = await request(s.id, op, s.member.client, input), status = await request(s.id, op, s.member.client);
        expect(replay.status).toBe(200);
        expect(replay.data.recovered).toBe(true);
        expect(status.status).toBe(200);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(replay.data.operation).toEqual(saved.data.operation);
        expect(await durable(s)).toEqual(after);
    }
    finally {
        await room.close();
    }
});
test('Clear and sequential own Undo/Redo preserve original receipts, literal absence and unrelated Summary', async () => {
    const s = await setup('crop-chronology'), room = connect(s.actor.client, s.id);
    try {
        await room.ready();
        const identity = native(await state(s)), a = crypto.randomUUID();
        const first = await request(s.id, a, s.actor.client, proposal(s));
        expect(first.status).toBe(200);
        // Persist a genuine unrelated peer Summary through the live room.
        const peer = connect(s.member.client, s.id);
        try {
            await peer.ready();
            (peer.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer summary: ');
            await wait(() => (decodeDraft(Y.encodeStateAsUpdate(room.doc)) as DemoDraft).summary === 'Peer summary: Unrelated summary');
            const until = Date.now() + 5000;
            while ((await fixture.db `SELECT revision FROM content_drafts WHERE content_id=${s.id}`)[0].revision !== 3) {
                if (Date.now() > until)
                    throw Error('Summary persistence timeout');
                await Bun.sleep(10);
            }
        }
        finally {
            await peer.close();
        }
        const clearId = crypto.randomUUID(), clear = await request(s.id, clearId, s.actor.client, proposal(s, null, 3, screen(first.data)));
        expect(clear.status).toBe(200);
        expect(screen(clear.data)).toEqual(s.source);
        expect(Object.hasOwn(screen(clear.data), 'crop')).toBe(false);
        const originalRows = await fixture.db `SELECT to_jsonb(o) AS row FROM demo_screen_crop_operations o WHERE content_id=${s.id} AND action='save' ORDER BY revision`;
        const undoClear = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(clear.data.operation, clearId, 'undo', screen(clear.data)));
        expect(undoClear.status).toBe(200);
        expect(screen(undoClear.data)).toEqual(screen(first.data));
        expect(undoClear.data.operation.history).toBeNull();
        const undoFirst = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(undoClear.data.operation, a, 'undo', screen(undoClear.data)));
        expect(undoFirst.status).toBe(200);
        expect(screen(undoFirst.data)).toEqual(s.source);
        const redoFirst = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(undoFirst.data.operation, a, 'redo', screen(undoFirst.data)));
        expect(redoFirst.status).toBe(200);
        expect(screen(redoFirst.data)).toEqual(screen(first.data));
        const redoClear = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(redoFirst.data.operation, clearId, 'redo', screen(redoFirst.data)));
        expect(redoClear.status).toBe(200);
        expect(screen(redoClear.data)).toEqual(s.source);
        expect(redoClear.data.draft.summary).toBe('Peer summary: Unrelated summary');
        expect(native(await state(s))).toEqual(identity);
        const originals = await fixture.db `SELECT before_screen,after_screen FROM demo_screen_crop_operations WHERE content_id=${s.id} AND action='save' ORDER BY revision`;
        expect(originals).toEqual([{ before_screen: s.source, after_screen: screen(first.data) }, { before_screen: screen(first.data), after_screen: s.source }]);
        expect(await fixture.db `SELECT to_jsonb(o) AS row FROM demo_screen_crop_operations o WHERE content_id=${s.id} AND action='save' ORDER BY revision`).toEqual(originalRows);
        const history = await fixture.db `SELECT revision,encoded_state,projection FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
        const expectedScreens = [s.source, screen(first.data), screen(first.data), s.source, screen(first.data), s.source, screen(first.data), s.source];
        expect(history.map((h: any) => h.revision)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        for (const [i, h] of history.entries()) {
            const draft = decodeDraft(h.encoded_state) as DemoDraft;
            expect(draft.chapters[0]!.screens).toEqual([expectedScreens[i]]);
            expect(draft.summary).toBe(i < 2 ? 'Unrelated summary' : 'Peer summary: Unrelated summary');
            expect(h.projection).toEqual(draft);
        }
        const audits = await fixture.db `SELECT operation,summary FROM audit_events WHERE target_id=${s.id} AND operation LIKE 'content.draft.demo_screen_crop_%' ORDER BY (summary->>'revision')::int`;
        expect(audits).toEqual([
            ['saved', 2, null, area], ['saved', 4, area, null], ['undone', 5, null, area], ['undone', 6, area, null], ['redone', 7, null, area], ['redone', 8, area, null]
        ].map(([action, revision, beforeCrop, afterCrop]) => ({ operation: 'content.draft.demo_screen_crop_' + action, summary: { kind: 'demo', generation: 1, revision, changes: { screenId: s.sourceId, assetId: s.assetId, beforeCrop, afterCrop, removedOverlayIds: [] } } })));
        await claims(s);
    }
    finally {
        await room.close();
    }
});
test('strict wire, stale full source/revision, cross tenant and lost Member access reject without mutation', async () => {
    const s = await setup('crop-authority'), foreign = await setup('crop-foreign'), room = connect(s.actor.client, s.id);
    try {
        await room.ready();
        const before = await durable(s);
        for (const [body, status] of [[{ ...proposal(s), extra: true }, 422], [{ ...proposal(s), crop: { ...area, extra: true } }, 422], [{ ...proposal(s), crop: { ...area, width: 0 } }, 422], [{ ...proposal(s), crop: { x: 0, y: 0, width: 1e-13, height: 1 } }, 422], [{ ...proposal(s), expectedScreenDigest: 'b'.repeat(64) }, 409], [{ ...proposal(s), expectedRevision: 9 }, 409], [proposal(s, null), 409]] as const) {
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(status);
            expect(await durable(s)).toEqual(before);
        }
        expect((await request(s.id, crypto.randomUUID(), foreign.actor.client, proposal(s))).status).toBe(404);
        expect(await durable(s)).toEqual(before);
        const op = crypto.randomUUID(), input = proposal(s), saved = await request(s.id, op, s.member.client, input);
        expect(saved.status).toBe(200);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.member.userId}`;
        const pinned = await durable(s);
        expect((await request(s.id, op, s.member.client)).status).toBe(404);
        expect((await request(s.id, op, s.member.client, input)).status).toBe(404);
        expect(await durable(s)).toEqual(pinned);
    }
    finally {
        await room.close();
    }
});
test('foreign Crop away/back round trip fences an older own inverse even after own round trip', async () => {
    const s = await setup('crop-peer'), room = connect(s.actor.client, s.id);
    try {
        await room.ready();
        const a = crypto.randomUUID(), first = await request(s.id, a, s.actor.client, proposal(s));
        expect(first.status).toBe(200);
        const p = crypto.randomUUID(), peer = await request(s.id, p, s.member.client, proposal(s, { x: .1, y: .1, width: .8, height: .8 }, 2, screen(first.data)));
        expect(peer.status).toBe(200);
        const peerUndo = await request(s.id, crypto.randomUUID(), s.member.client, inverse(peer.data.operation, p, 'undo', screen(peer.data)));
        expect(peerUndo.status).toBe(200);
        expect(screen(peerUndo.data)).toEqual(screen(first.data));
        const b = crypto.randomUUID(), own = await request(s.id, b, s.actor.client, proposal(s, null, 4, screen(peerUndo.data)));
        expect(own.status).toBe(200);
        const ownUndo = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(own.data.operation, b, 'undo', screen(own.data)));
        expect(ownUndo.status).toBe(200);
        const pinned = await durable(s);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(ownUndo.data.operation, a, 'undo', screen(ownUndo.data)))).status).toBe(409);
        expect(await durable(s)).toEqual(pinned);
    }
    finally {
        await room.close();
    }
});
test('cold exact old-generation recovery avoids missing source file; purge retains only scrubbed UUID tombstone', async () => {
    const s = await setup('crop-cold'), room = connect(s.actor.client, s.id), op = crypto.randomUUID();
    let saved: any;
    try {
        await room.ready();
        saved = await request(s.id, op, s.actor.client, proposal(s));
        expect(saved.status).toBe(200);
    }
    finally {
        await room.close();
    }
    await unlink(join(storageRoot, s.key));
    await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
    await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
    const pinned = await durable(s), replay = await request(s.id, op, s.actor.client, proposal(s)), status = await request(s.id, op, s.actor.client);
    expect(replay.status).toBe(200);
    expect(status.status).toBe(200);
    expect(replay.data.content.generation).toBe(2);
    expect(status.data.operation).toEqual(saved.data.operation);
    expect(replay.data.operation).toEqual(saved.data.operation);
    const absent = await request(s.id, crypto.randomUUID(), s.actor.client);
    expect(absent.status).toBe(200);
    expect(absent.data.operation).toBeNull();
    expect(absent.data.content.generation).toBe(2);
    expect(await durable(s)).toEqual(pinned);
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const tombstone = (await fixture.db `SELECT actor_id::text,operation_id::text,project_id,content_id,generation,screen_id,action,before_digest,after_digest,proposal_digest,revision,source_operation_id,before_screen,after_screen,causal_anchor FROM demo_screen_crop_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    expect(tombstone).toEqual({ actor_id: s.actor.userId, operation_id: op, project_id: null, content_id: null, generation: null, screen_id: null, action: null, before_digest: null, after_digest: null, proposal_digest: null, revision: null, source_operation_id: null, before_screen: null, after_screen: null, causal_anchor: null });
});
test('raw Crop write cannot bypass semantic admission', async () => {
    const s = await setup('crop-raw'), before = await durable(s), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, await state(s));
        const vector = Y.encodeStateVector(doc);
        (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.sourceId)!.set('crop', area);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1)).rejects.toThrow();
        expect(await durable(s)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
for (const mode of ['lease', 'expiry'] as const)
    test(`final ${mode} guard rolls back Crop, History, Audit, claims and receipt`, async () => {
        const s = await setup('crop-final-' + mode), before = await durable(s);
        let reached = false;
        if (mode === 'expiry')
            await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        const { commitDemoScreenCropOperation } = await import('./demo-screen-crops');
        await expect(commitDemoScreenCropOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), proposal(s), 1, async () => {
            reached = true;
            if (mode === 'lease')
                throw Error('Synthetic owner lost');
            await Bun.sleep(550);
        })).rejects.toThrow(mode === 'lease' ? 'Synthetic owner lost' : 'Sign in');
        expect(reached).toBe(true);
        expect(await durable(s)).toEqual(before);
    }, 15000);
test('receipt insertion failure rolls back full semantic commit before room fanout', async () => {
    const s = await setup('crop-receipt-rollback'), room = connect(s.actor.client, s.id);
    try {
        await room.ready();
        const before = await durable(s);
        await fixture.db.unsafe("CREATE FUNCTION reject_crop_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic receipt rollback'; END $$");
        await fixture.db.unsafe('CREATE TRIGGER reject_crop_receipt BEFORE INSERT ON demo_screen_crop_operations FOR EACH ROW EXECUTE FUNCTION reject_crop_receipt()');
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, proposal(s))).status).toBe(503);
        expect(await durable(s)).toEqual(before);
        // Room stays on its prior native state when the SQL transaction did not commit.
        expect(decodeDraft(Y.encodeStateAsUpdate(room.doc))).toEqual(decodeDraft(await state(s)));
    }
    finally {
        await fixture.db.unsafe('DROP TRIGGER IF EXISTS reject_crop_receipt ON demo_screen_crop_operations');
        await fixture.db.unsafe('DROP FUNCTION IF EXISTS reject_crop_receipt()');
        await room.close();
    }
});
test('foreign native Guide body away/back remains an inverse barrier despite identical Screen value and containers', async () => {
    const s = await setup('crop-native-peer'), room = connect(s.actor.client, s.id), peer = connect(s.member.client, s.id);
    try {
        await room.ready();
        await peer.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, proposal(s));
        expect(saved.status).toBe(200);
        const identity = native(await state(s));
        await wait(() => Boolean((peer.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.sourceId)?.has('crop')));
        const body = (peer.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.guideId)!.get('body') as Y.Text;
        const literal = body.toString(), waitRevision = async (revision: number) => {
            const until = Date.now() + 5000;
            while ((await fixture.db `SELECT revision FROM content_drafts WHERE content_id=${s.id}`)[0].revision !== revision) {
                if (Date.now() > until)
                    throw Error('Peer body persistence timeout');
                await Bun.sleep(10);
            }
        };
        body.insert(body.length, ' temporary peer prose');
        await waitRevision(3);
        body.delete(literal.length, ' temporary peer prose'.length);
        await waitRevision(4);
        const current = decodeDraft(await state(s)) as DemoDraft;
        expect(current.chapters[0]!.screens[0]).toEqual(screen(saved.data));
        expect(native(await state(s))).toEqual(identity);
        const pinned = await durable(s);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data.operation, op, 'undo', screen(saved.data)))).status).toBe(409);
        expect(await durable(s)).toEqual(pinned);
    }
    finally {
        try {
            await peer.close();
        }
        finally {
            await room.close();
        }
    }
});
test('new Crop and inverse require the verified original while exact receipt replay bypasses revalidation', async () => {
    const s = await setup('crop-missing-original'), room = connect(s.actor.client, s.id);
    try {
        await room.ready();
        await unlink(join(storageRoot, s.key));
        const before = await durable(s);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, proposal(s))).status).toBe(409);
        expect(await durable(s)).toEqual(before);
        await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, s.key, s.bytes);
        for (const mode of ['hash', 'dimensions'] as const) {
            if (mode === 'hash')
                await fixture.db `UPDATE media_assets SET sha256=${'b'.repeat(64)} WHERE id=${s.assetId}`;
            else
                await fixture.db `UPDATE media_assets SET width=801 WHERE id=${s.assetId}`;
            const pinned = await durable(s);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, proposal(s))).status).toBe(409);
            expect(await durable(s)).toEqual(pinned);
            await fixture.db `UPDATE media_assets SET sha256=${sha(s.bytes)},width=800 WHERE id=${s.assetId}`;
        }
        const op = crypto.randomUUID(), input = proposal(s), saved = await request(s.id, op, s.actor.client, input);
        expect(saved.status).toBe(200);
        await unlink(join(storageRoot, s.key));
        const pinned = await durable(s);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data.operation, op, 'undo', screen(saved.data)))).status).toBe(409);
        expect(await durable(s)).toEqual(pinned);
        expect((await request(s.id, op, s.actor.client, input)).status).toBe(200);
        expect((await request(s.id, op, s.actor.client, { ...input, crop: { x: 0, y: 0, width: 1, height: 1 } })).status).toBe(409);
        expect(await durable(s)).toEqual(pinned);
    }
    finally {
        await room.close();
    }
});

test('confirmed affected removals and crop commit atomically, recover exactly and Undo/Redo preserve retained containers', async () => {
    const s=await setup('crop-remove-overlays'),room=connect(s.actor.client,s.id);
    try {
        await room.ready();
        const before=await durable(s),identity=native(await state(s)),ids=s.source.overlays.map(overlay=>overlay.id);
        const incomplete=await request(s.id,crypto.randomUUID(),s.actor.client,{...proposal(s),removeOverlayIds:ids.slice(1)});
        expect(incomplete.status).toBe(409);expect(await durable(s)).toEqual(before);
        const op=crypto.randomUUID(),input={...proposal(s),removeOverlayIds:ids};
        const saved=await request(s.id,op,s.actor.client,input);
        expect(saved.status).toBe(200);expect(screen(saved.data)).toEqual({...s.source,overlays:[],crop:area});
        expect(native(await state(s))).toEqual(identity);
        const committed=await durable(s);expect(committed.assets).toEqual(before.assets);expect(committed.history).toHaveLength(before.history.length+1);expect(committed.receipts).toHaveLength(1);
        const replay=await request(s.id,op,s.actor.client,input);expect(replay.status).toBe(200);expect(replay.data.recovered).toBe(true);expect(await durable(s)).toEqual(committed);
        const undo=await request(s.id,crypto.randomUUID(),s.actor.client,inverse(saved.data.operation,op,'undo',screen(saved.data)));
        expect(undo.status).toBe(200);expect(screen(undo.data)).toEqual(s.source);expect(native(await state(s))).toEqual(identity);
        const redo=await request(s.id,crypto.randomUUID(),s.actor.client,inverse(undo.data.operation,op,'redo',screen(undo.data)));
        expect(redo.status).toBe(200);expect(screen(redo.data)).toEqual(screen(saved.data));expect(native(await state(s))).toEqual(identity);
        await claims(s);expect(await Bun.file(join(storageRoot,s.key)).bytes()).toEqual(s.bytes);
    }finally{await room.close();}
});
