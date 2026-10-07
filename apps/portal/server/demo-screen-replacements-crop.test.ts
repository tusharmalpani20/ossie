import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, createId, decodeDraft, type DemoDraft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { createContent } from './content-store';
import { loadCollaborationDraft } from './collaboration-store';
import { newStorageKey, writeMediaFile } from './media-storage';
import type { Session } from './core';
// Independent fixture isolates the optional-format boundary from the mature
// legacy replacement suite, including its many unrelated authority cases.
const fixture = createHttpFixture();
let storageRoot: string;
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), 'ossie-replacement-crop-070-'));
    service = await createCollaboration(fixture.db, fixture.origin, {
        storageRoot
    });
    const api = createApi(fixture.db, fixture.origin, {
        storageRoot
    }, service);
    server = Bun.serve({
        port: 0, websocket: service.adapter.websocket, fetch(request, runtime) {
            return request.headers.get('upgrade') ? service.adapter.handleUpgrade(request, runtime) : api(request);
        }
    });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, {
            recursive: true, force: true
        });
});
async function waitFor(check: () => boolean) {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
        if (check())
            return;
        await Bun.sleep(10);
    }
    throw Error('Provider did not synchronize');
}
function connect(client: Client, id: string) {
    const Socket = WebSocket as unknown as new (url: string, options: {
        headers: Record<string, string>;
    }) => WebSocket;
    class AuthSocket extends Socket {
        constructor(url: string) {
            super(url, {
                headers: {
                    cookie: client.cookie, origin: fixture.origin
                }
            });
        }
    }
    const websocket = new HocuspocusProviderWebsocket({
        url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false
    });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({
        websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false
    });
    provider.attach();
    return {
        async ready() {
            await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges
                && doc.getMap('draft').get('kind') === 'demo'
                && ((doc.getMap('draft').get('screens') as Y.Map<unknown> | undefined)?.size ?? 0) > 0);
        }, async close() {
            provider.destroy();
            websocket.destroy();
            doc.destroy();
            await Bun.sleep(20);
        }
    };
}
async function image(projectId: string, actorId: string, width: number, height: number) {
    const bytes = await sharp({
        create: {
            width, height, channels: 4, background: '#7f53b9'
        }
    }).png().toBuffer(), id = createId(), key = newStorageKey();
    await writeMediaFile({
        storageRoot, maxFileBytes: 25 * 1024 * 1024
    }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${id},${projectId},${actorId},'crop-original.png','Crop original',${sha(bytes)},'image/png',${bytes.length},${width},${height},${key},${newStorageKey()})`;
    return {
        id, key, bytes
    };
}
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, {
        name: label, slug: label
    })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const sourceAsset = await image(projectId, actor.userId, 9, 7), replacementAsset = await image(projectId, actor.userId, 4, 11), assetId = sourceAsset.id, replacementAssetId = replacementAsset.id;
    const seed = buildCaptureDraft('demo', 'Cropped replacement', '', [{
            assetId, width: 9, height: 7, instruction: 'Guide', altText: 'Source', sourceUrl: null, click: {
                x: .2, y: .4
            }
        }]);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, seed.state);
        const screen = (decodeDraft(seed.state) as DemoDraft).chapters[0]!.screens[0]!;
        const record = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(screen.id)!;
        record.set('crop', {
            x: .1, y: .2, width: .7, height: .6
        });
        seed.state = Y.encodeStateAsUpdate(doc);
        seed.canonical = decodeDraft(seed.state);
    }
    finally {
        doc.destroy();
    }
    const created = await fixture.db.begin(tx => createContent(tx, auth, {
        id: projectId, organizationId: org
    }, seed, 'capture', [assetId]));
    return {
        actor, auth, id: created.content.id as string, source: requireScreenshot((seed.canonical as DemoDraft).chapters[0]!.screens[0]!), replacementAssetId, sourceAsset, replacementAsset, projectId
    };
}
async function request(s: Awaited<ReturnType<typeof setup>>, uuid: string, body?: object) {
    const response = await fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-replacement-operations/${uuid}${body ? '' : '?generation=1'}`, {
        method: body ? 'POST' : 'GET', headers: {
            cookie: s.actor.client.cookie, ...(body ? {
                origin: fixture.origin, 'content-type': 'application/json'
            } : {})
        }, ...(body ? {
            body: JSON.stringify(body)
        } : {})
    });
    return {
        status: response.status, data: await response.json()
    };
}
async function cropOwnership(id: string, screenId: string) {
    const row = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${id}`)[0], doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, row.encoded_state);
        return (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!._map.get('crop')!.id;
    }
    finally {
        doc.destroy();
    }
}
for (const keepGuides of [true, false])
    test(`cropped replacement ${keepGuides ? 'keep' : 'remove'} preserves crop through JSONB recovery and inverses`, async () => {
        const s = await setup(`crop-replacement-${keepGuides ? 'keep' : 'remove'}`);
        // Surface authorization/storage load failures before the websocket can
        // misleadingly report an initial synchronization of an empty document.
        const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
        expect(loaded.draft.kind).toBe('demo');
        if (loaded.draft.kind !== 'demo')
            throw Error('Expected the cropped Demo fixture to load');
        expect(loaded.draft.chapters[0]!.screens[0]).toEqual(s.source);
        const room = connect(s.actor.client, s.id);
        try {
            await room.ready();
            const cropItem = await cropOwnership(s.id, s.source.id), uuid = crypto.randomUUID();
            const originalAssets = await fixture.db`SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`;
            const initialHistory = (await fixture.db `SELECT encoded_state FROM content_history WHERE content_id=${s.id} AND revision=1`)[0].encoded_state;
            const proposal = {
                generation: 1, action: 'replace', screenId: s.source.id, expectedScreenDigest: sha(JSON.stringify(s.source)), replacement: {
                    assetId: s.replacementAssetId, altText: 'Portrait', keepGuides
                }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null
            };
            const saved = await request(s, uuid, proposal);
            expect(saved.status).toBe(200);
            const after = {
                ...s.source, assetId: s.replacementAssetId, altText: 'Portrait', width: 4, height: 11, overlays: keepGuides ? s.source.overlays : []
            };
            expect(saved.data.operation.history).toEqual({
                before: s.source, after
            });
            expect(saved.data.operation.afterDigest).toBe(sha(JSON.stringify(after)));
            // Exercise the actual forward SQL against a populated old-format table.
            // This isolated probe never rewrites the fixture's real receipt or schema tracking.
            const legacySource = { ...s.source }, legacyAfter = { ...after };
            delete legacySource.crop; delete legacyAfter.crop;
            const probe = 'crop_legacy_receipt_upgrade_probe';
            const oldMigration = (await Bun.file(new URL('./migrations/047-demo-screen-replacements.sql', import.meta.url)).text())
                .replaceAll('demo_screen_replacement_operations', probe)
                .replaceAll('demo_screen_replacement_latest', `${probe}_latest`);
            const forwardMigration = (await Bun.file(new URL('./migrations/048-demo-screen-replacement-crops.sql', import.meta.url)).text())
                .replaceAll('demo_screen_replacement_operations', probe);
            await fixture.db.begin(async tx => {
                await tx.unsafe(oldMigration);
                await tx`INSERT INTO crop_legacy_receipt_upgrade_probe(id,actor_id,operation_id,project_id,content_id,generation,screen_id,action,before_digest,after_digest,proposal_digest,revision,source_operation_id,before_screen,after_screen,causal_anchor)
                    SELECT id,actor_id,operation_id,project_id,content_id,generation,screen_id,action,${sha(JSON.stringify(legacySource))},${sha(JSON.stringify(legacyAfter))},proposal_digest,revision,source_operation_id,${JSON.stringify(legacySource)}::text::jsonb,${JSON.stringify(legacyAfter)}::text::jsonb,causal_anchor
                    FROM demo_screen_replacement_operations WHERE operation_id=${uuid}::uuid`;
                const before = await tx`SELECT to_jsonb(r) AS row FROM crop_legacy_receipt_upgrade_probe r`;
                expect(before).toHaveLength(1);
                await tx.unsafe(forwardMigration);
                expect(await tx`SELECT to_jsonb(r) AS row FROM crop_legacy_receipt_upgrade_probe r`).toEqual(before);
                await tx.unsafe('DROP TABLE crop_legacy_receipt_upgrade_probe');
            });
            const reordered = {
                ...Object.fromEntries(Object.entries(after).reverse()), crop: Object.fromEntries(Object.entries(after.crop!).reverse())
            };
            await fixture.db `UPDATE demo_screen_replacement_operations SET after_screen=${JSON.stringify(reordered)}::text::jsonb WHERE operation_id=${uuid}::uuid`;
            expect((await request(s, uuid)).data.operation).toEqual(saved.data.operation);
            const inverse = {
                ...proposal, replacement: null, expectedRevision: null, sourceOperationId: uuid, expectedOperationId: uuid
            };
            const undoId = crypto.randomUUID(), undone = await request(s, undoId, {
                ...inverse, action: 'undo', expectedScreenDigest: sha(JSON.stringify(after))
            });
            expect(undone.status).toBe(200);
            expect(undone.data.draft.chapters[0].screens[0]).toEqual(s.source);
            const redone = await request(s, crypto.randomUUID(), {
                ...inverse, action: 'redo', expectedOperationId: undoId, expectedScreenDigest: sha(JSON.stringify(s.source))
            });
            expect(redone.status).toBe(200);
            expect(redone.data.draft.chapters[0].screens[0]).toEqual(after);
            expect(await cropOwnership(s.id, s.source.id)).toEqual(cropItem);
            const pinned = (await fixture.db `SELECT before_screen,after_screen FROM demo_screen_replacement_operations WHERE operation_id=${uuid}::uuid`)[0];
            let boundaryReached = false;
            const floating = {
                x: .30000000000000004, y: .2, width: .7, height: .6
            };
            await expect(fixture.db.begin(async (tx) => {
                await tx `UPDATE demo_screen_replacement_operations SET before_screen=${JSON.stringify({
                    ...s.source, crop: floating
                })}::text::jsonb,after_screen=${JSON.stringify({
                    ...after, crop: floating
                })}::text::jsonb WHERE operation_id=${uuid}::uuid`;
                boundaryReached = true;
                throw Error('rollback floating crop probe');
            })).rejects.toThrow('rollback floating crop probe');
            expect(boundaryReached).toBe(true);
            for (const crop of [null, {
                    x: .2, y: .2, width: .7, height: .6
                }, {
                    x: 1, y: 0, width: Number.MIN_VALUE, height: 1
                }, {
                    x: 0, y: 0, width: 0, height: 1
                }, {
                    x: 0, y: 0, width: 2, height: 1
                }, {
                    x: 0, y: 0, width: 1, height: 1, extra: true
                }]) {
                await expect((async () => {
                    await fixture.db `UPDATE demo_screen_replacement_operations SET after_screen=${JSON.stringify({
                        ...after, crop
                    })}::text::jsonb WHERE operation_id=${uuid}::uuid`;
                })()).rejects.toThrow();
            }
            const absent = {
                ...after
            };
            delete absent.crop;
            await expect((async () => {
                await fixture.db `UPDATE demo_screen_replacement_operations SET after_screen=${JSON.stringify(absent)}::text::jsonb WHERE operation_id=${uuid}::uuid`;
            })()).rejects.toThrow();
            // Equal invalid crops must fail validation rather than only the equality guard.
            for (const crop of [null, { x: null, y: 0, width: 1, height: 1 },
                { x: 0, width: 1, height: 1 }, { x: 0, y: 0, width: 1, height: 1, extra: true },
                { x: 0, y: 0, width: 0, height: 1 }]) {
                await expect((async () => {
                    await fixture.db`UPDATE demo_screen_replacement_operations SET before_screen=${JSON.stringify({ ...s.source, crop })}::text::jsonb,after_screen=${JSON.stringify({ ...after, crop })}::text::jsonb WHERE operation_id=${uuid}::uuid`;
                })()).rejects.toThrow();
            }
            expect((await fixture.db `SELECT before_screen,after_screen FROM demo_screen_replacement_operations WHERE operation_id=${uuid}::uuid`)[0]).toEqual(pinned);
            const history: { id: string; revision: number; encoded_state: Uint8Array; operation: string }[] = await fixture.db `SELECT h.id::text,h.revision,h.encoded_state,a.operation FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`;
            expect(history.map(row => row.revision)).toEqual([1, 2, 3, 4]);
            expect(history.slice(1).map(row => row.operation)).toEqual(['content.draft.demo_screen_replaced', 'content.draft.demo_screen_replacement_undone', 'content.draft.demo_screen_replacement_redone']);
            expect(history[0]!.encoded_state).toEqual(initialHistory);
            const expectedScreens = [s.source, after, s.source, after];
            history.forEach((row, index) => expect((decodeDraft(row.encoded_state) as DemoDraft).chapters[0]!.screens[0]).toEqual(expectedScreens[index]));
            const expectedClaims = history.map((row, index) => `history:${row.id}:${expectedScreens[index]!.assetId}`);
            expectedClaims.push(`draft:${s.id}:${s.replacementAssetId}`);
            const refs: { reference_kind: string; reference_id: string; asset_id: string }[] = await fixture.db `SELECT reference_kind,reference_id::text,asset_id::text FROM media_references WHERE project_id=${s.projectId}`;
            expect(refs.map(row => `${row.reference_kind}:${row.reference_id}:${row.asset_id}`).sort()).toEqual(expectedClaims.sort());
            expect(await fixture.db`SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`).toEqual(originalAssets);
            expect(await Bun.file(join(storageRoot, s.sourceAsset.key)).bytes()).toEqual(s.sourceAsset.bytes);
            expect(await Bun.file(join(storageRoot, s.replacementAsset.key)).bytes()).toEqual(s.replacementAsset.bytes);
        }
        finally {
            await room.close();
        }
    });
