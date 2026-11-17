import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, createDemoCta, createDemoHighlight, createDemoTextNote, draftBodyToNative, type DemoDraft, } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createContent } from "./content-store";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { newStorageKey, writeMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_crop_client_070" });
let storageRoot: string, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
    const url = new URL(Bun.env.DATABASE_URL ?? "");
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:")
        throw Error("Local PostgreSQL required");
    if (url.hostname !== "127.0.0.1" || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname))
        throw Error("Exact local test database required");
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-crop-client-server-070-"));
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
    const doc = new Y.Doc({ gc: false }), provider = new HocuspocusProvider({
        websocketProvider: websocket,
        name: `draft:${id}:1`,
        document: doc,
        token: "",
        flushDelay: false,
    });
    provider.attach();
    return {
        doc, provider,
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
    const doc = new Y.Doc({ gc: false });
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
    const source = (bootstrap.canonical as DemoDraft).chapters[0]!.screens[0]!;
    if ('cardKind' in source) throw Error('Capture fixture must contain a screenshot');
    return { actor, member, auth, org, projectId, id: created.content.id as string, assetId, key, bytes, sourceId, guideId, source }; 
}
type Scope = Awaited<ReturnType<typeof setup>>;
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

// The transport below performs the actual authenticated HTTP request. Its only
// fault injection discards a successful response after the server has committed.
import { api, ApiError } from '../src/api';
import { DraftDemoScreenCropController } from '../src/draft-demo-screen-crop-controller';
import { DraftSessionHistory } from '../src/draft-session-history';

type Room = ReturnType<typeof connect>;
function stable(value: unknown): string {
    if (Array.isArray(value)) return '['+value.map(stable).join(',')+']';
    if (value && typeof value === 'object') return '{'+Object.keys(value).sort().map(key => JSON.stringify(key)+':'+stable((value as Record<string, unknown>)[key])).join(',')+'}';
    return JSON.stringify(value);
}
async function waitDurable(s: Scope, expected?: number, room?: Room) {
    const until = Date.now() + 8000;
    while (true) {
        const row = (await fixture.db`SELECT revision,projection FROM content_drafts WHERE content_id=${s.id}`)[0];
        const current = room ? decodeDraft(Y.encodeStateAsUpdate(room.doc)) : row.projection;
        if ((expected === undefined || row.revision === expected) && stable(row.projection) === stable(current)) return row.revision as number;
        if (Date.now() > until) throw Error('Durable provider projection timeout');
        await Bun.sleep(10);
    }
}
function clientController(s: Scope, client: Client, room: Room) {
    const transport = { posts: [] as string[], checks: [] as string[], loseNext: false };
    const requestApi: typeof api = async <T>(path: string, body?: unknown): Promise<T> => {
        const response = await fetch(`${server.url.origin}${path}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: { cookie: client.cookie, ...(body === undefined ? {} : { origin: fixture.origin, 'content-type': 'application/json' }) },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const data = await response.json();
        if (!response.ok) throw new ApiError(data.error || 'HTTP request failed', response.status, data.fields, data);
        if (path.includes('demo-screen-crop-operations')) {
            if (body === undefined) transport.checks.push(path);
            else {
                transport.posts.push(path);
                if (transport.loseNext) {
                    transport.loseNext = false;
                    throw new ApiError('Discarded committed response');
                }
            }
        }
        return data as T;
    };
    const controller = new DraftDemoScreenCropController(s.id, 1, room.doc, room.provider, () => {},
        async () => { await requestApi(`/api/contents/${s.id}`); }, () => true,
        async () => { await room.ready(); await waitDurable(s, undefined, room); }, requestApi);
    const actor = new ActorDraftUndo(room.doc), history = new DraftSessionHistory(actor, () => {});
    const currentScreen = () => (decodeDraft(Y.encodeStateAsUpdate(room.doc)) as DemoDraft).chapters[0]!.screens[0]!;
    async function save(crop: typeof area | null) {
        actor.stopCapturing();
        const reviewed = await controller.review(s.sourceId);
        const pending = controller.save(s.sourceId, reviewed.screen, crop, reviewed.revision);
        // Bound a failed receipt check instead of waiting forever for a promise
        // whose correct recovery UI is Check. No behavior is mocked here.
        let settled = false;
        void pending.then(() => { settled = true; }, () => { settled = true; });
        const outcome = await Promise.race([pending, (async () => { await wait(() => settled || controller.view.unknown); if (controller.view.unknown) throw Error(controller.view.error); return pending; })()]);
        history.confirmDemoScreenCrop(outcome);
        return outcome;
    }
    async function run(direction: 'undo' | 'redo') {
        const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
        args[29] = (entry, d, latest) => controller.inverse(entry, d, latest);
        await history.run(...args);
        await room.ready();
        await waitDurable(s, undefined, room);
    }
    return { controller, actor, history, transport, save, run, currentScreen,
        close() { controller.destroy(); history.destroy(); actor.destroy(); } };
}

test('real Crop controller and actor chronology Save/Clear/Undo/Redo preserve mixed native source and durable history', async () => {
    const s = await setup('crop-client-chronology'), room = connect(s.actor.client, s.id);
    let client: ReturnType<typeof clientController> | undefined;
    try {
        await room.ready(); client = clientController(s, s.actor.client, room);
        const identity = native(await state(s)), initial = await durable(s);
        const root = room.doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
        const sourceMap = screens.get(s.sourceId)!, sourceFields = [...sourceMap].filter(([,v]) => v instanceof Y.AbstractType);
        const overlayContainers = [...overlays].map(([id,map]) => ({ id, map, fields: [...map].filter(([,v]) => v instanceof Y.AbstractType) }));
        const a = await client.save(area);
        expect(client.currentScreen()).toEqual({ ...s.source, crop: area });
        expect(client.history.undo.map(e => e.type)).toEqual(['demoScreenCrop']);
        client.actor.edit({ type: 'draft', field: 'summary' }, 'Own summary');
        client.actor.stopCapturing();
        await waitDurable(s, 3, room);
        const b = await client.save(null);
        const originals = await fixture.db`SELECT to_jsonb(o) AS row FROM demo_screen_crop_operations o WHERE content_id=${s.id} AND action='save' ORDER BY revision`;
        expect(client.history.undo.map(e => e.type)).toEqual(['demoScreenCrop', 'native', 'demoScreenCrop']);
        await client.run('undo'); expect(client.currentScreen()).toEqual({ ...s.source, crop: area });
        await client.run('undo'); expect(decodeDraft(await state(s)).summary).toBe('Unrelated summary');
        await client.run('undo'); expect(client.currentScreen()).toEqual(s.source);
        await client.run('redo'); expect(client.currentScreen()).toEqual({ ...s.source, crop: area });
        await client.run('redo'); expect(decodeDraft(await state(s)).summary).toBe('Own summary');
        await client.run('redo'); expect(client.currentScreen()).toEqual(s.source);
        expect(Object.hasOwn(client.currentScreen(), 'crop')).toBe(false);
        expect(client.history.undo.map(e => e.type)).toEqual(['demoScreenCrop', 'native', 'demoScreenCrop']);
        expect(client.transport.posts).toHaveLength(6); expect(client.transport.checks).toHaveLength(0);
        expect(native(await state(s))).toEqual(identity);
        expect(screens.get(s.sourceId)).toBe(sourceMap);
        sourceFields.forEach(([key,value]) => expect(sourceMap.get(key)).toBe(value));
        overlayContainers.forEach(({id,map,fields}) => { expect(overlays.get(id)).toBe(map); fields.forEach(([key,value]) => expect(map.get(key)).toBe(value)); });
        expect(await fixture.db`SELECT to_jsonb(o) AS row FROM demo_screen_crop_operations o WHERE content_id=${s.id} AND action='save' ORDER BY revision`).toEqual(originals);
        const history = await fixture.db`SELECT revision,encoded_state,projection FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
        const expected = [s.source, {...s.source,crop:area}, {...s.source,crop:area}, s.source, {...s.source,crop:area}, {...s.source,crop:area}, s.source, {...s.source,crop:area}, {...s.source,crop:area}, s.source];
        const summaries = ['Unrelated summary','Unrelated summary','Own summary','Own summary','Own summary','Unrelated summary','Unrelated summary','Unrelated summary','Own summary','Own summary'];
        expect(history.map((h: any) => h.revision)).toEqual([1,2,3,4,5,6,7,8,9,10]);
        for (const [i,h] of history.entries()) {
            const draft = decodeDraft(h.encoded_state) as DemoDraft;
            expect(draft.chapters[0]!.screens).toEqual([expected[i]]);
            expect(draft.summary).toBe(summaries[i]); expect(h.projection).toEqual(draft);
        }
        const receipts = await fixture.db`SELECT operation_id::text,source_operation_id::text,action,revision FROM demo_screen_crop_operations WHERE content_id=${s.id} ORDER BY revision`;
        expect(receipts.map((r: any) => [r.action,r.revision,r.source_operation_id])).toEqual([
            ['save',2,null],['save',4,null],['undo',5,b.operationId],['undo',7,a.operationId],['redo',8,a.operationId],['redo',10,b.operationId]
        ]);
        const audits = await fixture.db`SELECT operation,summary FROM audit_events WHERE target_id=${s.id} AND operation LIKE 'content.draft.demo_screen_crop_%' ORDER BY (summary->>'revision')::int`;
        expect(audits).toEqual([
            ['saved',2,null,area],['saved',4,area,null],['undone',5,null,area],['undone',7,area,null],['redone',8,null,area],['redone',10,area,null]
        ].map(([action,revision,beforeCrop,afterCrop]) => ({operation:'content.draft.demo_screen_crop_'+action,summary:{kind:'demo',generation:1,revision,changes:{screenId:s.sourceId,assetId:s.assetId,beforeCrop,afterCrop,removedOverlayIds:[]}}})));
        const final = await durable(s);
        expect(final.history[0]).toEqual(initial.history[0]); expect(final.assets).toEqual(initial.assets);
        await claims(s); expect(await Bun.file(join(storageRoot,s.key)).bytes()).toEqual(s.bytes);
    } finally { client?.close(); await room.close(); }
}, 30000);

test('lost committed Crop response recovers by exact GET only after a real peer Summary commit', async () => {
    const s = await setup('crop-client-recovery'), room = connect(s.actor.client, s.id), peer = connect(s.member.client, s.id);
    let client: ReturnType<typeof clientController> | undefined;
    try {
        await room.ready(); await peer.ready(); client = clientController(s,s.actor.client,room);
        const review = await client.controller.review(s.sourceId);
        client.transport.loseNext = true;
        const pending = client.controller.save(s.sourceId,review.screen,area,review.revision);
        await wait(() => client!.controller.view.unknown);
        expect(client.transport.posts).toHaveLength(1); expect(client.history.undo).toHaveLength(0);
        await wait(() => Boolean((peer.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.sourceId)?.has('crop')));
        (peer.doc.getMap('draft').get('summary') as Y.Text).insert(0,'Peer: ');
        await waitDurable(s,3,peer); await room.ready(); await waitDurable(s,3,room);
        const pinned = await durable(s);
        await client.controller.check();
        const operation = await pending; client.history.confirmDemoScreenCrop(operation);
        expect(operation.revision).toBe(2); expect(operation.history).toEqual({before:s.source,after:{...s.source,crop:area}});
        expect(client.transport.posts).toHaveLength(1);
        expect(client.transport.checks).toEqual([client.transport.posts[0]+'?generation=1']);
        expect(client.controller.view.unknown).toBe(false); expect(client.history.undo).toHaveLength(1);
        expect(client.currentScreen()).toEqual({...s.source,crop:area});
        expect(decodeDraft(Y.encodeStateAsUpdate(room.doc)).summary).toBe('Peer: Unrelated summary');
        expect(await durable(s)).toEqual(pinned); await claims(s);
        await client.controller.check();
        expect(client.transport.checks).toHaveLength(1); expect(client.transport.posts).toHaveLength(1);
        expect(await durable(s)).toEqual(pinned);
        await client.run('undo'); expect(client.currentScreen()).toEqual(s.source);
        expect(decodeDraft(await state(s)).summary).toBe('Peer: Unrelated summary');
        expect(await Bun.file(join(storageRoot,s.key)).bytes()).toEqual(s.bytes);
    } finally { client?.close(); await peer.close(); await room.close(); }
}, 30000);

test('real peer Crop round trip rejects an older client inverse without changing durable state or actor chronology', async () => {
    const s = await setup('crop-client-peer'), room = connect(s.actor.client,s.id), peer = connect(s.member.client,s.id);
    let own: ReturnType<typeof clientController> | undefined, other: ReturnType<typeof clientController> | undefined;
    try {
        await room.ready(); await peer.ready(); own = clientController(s,s.actor.client,room); other = clientController(s,s.member.client,peer);
        const first = await own.save(area);
        await peer.ready(); await waitDurable(s,2,peer);
        await other.save({x:.1,y:.1,width:.8,height:.8}); await other.run('undo');
        await room.ready(); await waitDurable(s,4,room);
        expect(own.currentScreen()).toEqual({...s.source,crop:area});
        const pinned = await durable(s), nativeState = Y.encodeStateAsUpdate(room.doc), entry = structuredClone(own.history.undo);
        await expect(own.run('undo')).rejects.toThrow();
        expect(own.controller.view.conflict).toBe(true); expect(own.controller.view.unknown).toBe(false);
        expect(own.history.undo).toEqual(entry); expect(own.history.redo).toHaveLength(0);
        expect(own.history.unavailable).not.toBe('');
        expect(Y.encodeStateAsUpdate(room.doc)).toEqual(nativeState); expect(await durable(s)).toEqual(pinned);
        const originals = await fixture.db`SELECT before_screen,after_screen FROM demo_screen_crop_operations WHERE content_id=${s.id} AND operation_id=${first.operationId}::uuid`;
        expect(originals).toEqual([{before_screen:s.source,after_screen:{...s.source,crop:area}}]);
        own.history.skip('undo'); expect(own.history.undo).toHaveLength(0);
        expect(await durable(s)).toEqual(pinned); await claims(s);
        expect(await Bun.file(join(storageRoot,s.key)).bytes()).toEqual(s.bytes);
    } finally { own?.close(); other?.close(); await peer.close(); await room.close(); }
},30000);
