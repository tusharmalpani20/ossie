import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { expect, test } from 'bun:test';
import { SQL } from 'bun';

const actor = '01K00000000000000000000001';
const peer = '01K00000000000000000000002';
const project = '01K00000000000000000000003';
const content = '01K00000000000000000000004';
const screenId = '01K00000000000000000000005';
const asset = '01K00000000000000000000006';
const crop = { x: 0.1, y: 0.2, width: 0.8, height: 0.7 };
const screen = { id: screenId, title: 'Original', assetId: asset, altText: 'Original pixels', width: 1280,
  height: 800, fit: 'contain', overlays: [{ id: '01K00000000000000000000007', type: 'guide', point: { x: 0.99, y: 0.99 } }] };

test('Crop migration fences literal snapshots, actor UUIDs, inverses and complete private tombstones', async () => {
  const connection = Bun.env.DATABASE_URL;
  if (!connection) throw new Error('Run with --env-file=.env.local.');
  const target = new URL(connection);
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname)) {
    throw new Error('Crop migration fixture requires the approved local database.');
  }
  const db = new SQL(connection);
  const schema = `ossie_crop_migration_072_${crypto.randomUUID().replaceAll('-', '')}`;
  try {
    await db.begin(async tx => {
      await tx.unsafe(`CREATE SCHEMA ${schema}`);
      await tx.unsafe(`SET LOCAL search_path TO ${schema}, public`);
      // Only FK parents are stubbed; the receipt table/constraint/index are actual forward SQL.
      await tx`CREATE TABLE users(id ulid PRIMARY KEY)`;
      await tx`CREATE TABLE projects(id ulid PRIMARY KEY)`;
      await tx`CREATE TABLE contents(id ulid PRIMARY KEY, project_id ulid NOT NULL REFERENCES projects(id), UNIQUE(id,project_id))`;
      await tx`INSERT INTO users VALUES(${actor}),(${peer})`;
      await tx`INSERT INTO projects VALUES(${project})`;
      await tx`INSERT INTO contents VALUES(${content},${project})`;
      await tx.unsafe(await Bun.file(new URL('./migrations/072-demo-screen-crops.sql', import.meta.url)).text());
      const originalOperation = crypto.randomUUID();
      type Row = { actor: string; operation: string; project: string | null; content: string | null; generation: number | null;
        screen: string | null; action: string | null; beforeDigest: string | null; afterDigest: string | null;
        proposalDigest: string | null; revision: number | null; source: string | null;
        before: object | null; after: object | null; anchor: number | null };
      const valid: Row = { actor, operation: originalOperation, project, content, generation: 1, screen: screenId,
        action: 'save', beforeDigest: 'a'.repeat(64), afterDigest: 'b'.repeat(64), proposalDigest: 'c'.repeat(64),
        revision: 1, source: null, before: screen, after: { ...screen, crop }, anchor: 1 };
      async function insert(row: Row) {
        return tx`INSERT INTO demo_screen_crop_operations(actor_id,operation_id,project_id,content_id,generation,screen_id,
          action,before_digest,after_digest,proposal_digest,revision,source_operation_id,before_screen,after_screen,causal_anchor)
          VALUES(${row.actor},${row.operation},${row.project},${row.content},${row.generation},${row.screen},${row.action},
          ${row.beforeDigest},${row.afterDigest},${row.proposalDigest},${row.revision},${row.source},
          ${row.before === null ? null : JSON.stringify(row.before)}::text::jsonb,${row.after === null ? null : JSON.stringify(row.after)}::text::jsonb,${row.anchor}) RETURNING *`;
      }
      await insert(valid);
      const saved = (await tx`SELECT * FROM demo_screen_crop_operations WHERE operation_id=${originalOperation}`)[0];
      expect(saved.before_screen).toEqual(screen);
      expect(saved.after_screen).toEqual({ ...screen, crop });
      expect(saved.before_screen.overlays).toEqual(saved.after_screen.overlays);
      // Clear, change and explicit full-source crop retain their literal distinction from absence.
      for (const [before, after] of [
        [{ ...screen, crop }, screen],
        [{ ...screen, crop }, { ...screen, crop: { x: 0, y: 0, width: 1, height: 1 } }],
        [screen, { ...screen, crop: { x: 0, y: 0, width: 1, height: 1 } }],
        [screen, { ...screen, crop: { x: 0.3, y: 0, width: 0.7000000000000001, height: 1 } }],
      ] as const) {
        const [row] = await insert({ ...valid, operation: crypto.randomUUID(), before, after });
        expect(row.before_screen).toEqual(before);
        expect(row.after_screen).toEqual(after);
      }
      for (const action of ['undo', 'redo']) {
        const [row] = await insert({ ...valid, operation: crypto.randomUUID(), action, source: originalOperation,
          before: null, after: null, anchor: null });
        expect(row.action).toBe(action);
        expect(row.source_operation_id).toBe(originalOperation);
      }
      await expect(tx.savepoint(() => insert(valid))).rejects.toThrow('demo_screen_crop_actor_operation_unique');
      const [peerRow] = await insert({ ...valid, actor: peer });
      expect(peerRow.operation_id).toBe(originalOperation);
      async function rejected(change: Partial<Row>) {
        await expect(tx.savepoint(() => insert({ ...valid, operation: crypto.randomUUID(), ...change })))
          .rejects.toThrow();
      }
      const invalidCrops = [null, {}, { ...crop, extra: true }, { ...crop, x: -0.1 }, { ...crop, x: 1 },
        { ...crop, y: 1 }, { ...crop, width: 0 }, { ...crop, height: -1 }, { ...crop, width: 1 },
        { ...crop, x: '0.1' }, { ...crop, height: 0.9 }];
      for (const bad of invalidCrops) {
        await rejected({ after: { ...screen, crop: bad } });
        await rejected({ before: { ...screen, crop: bad }, after: screen });
      }
      for (const change of [
        { after: screen }, { before: { ...screen, crop }, after: { ...screen, crop } },
        { after: { ...screen, crop, title: 'Peer title' } },
        { after: { ...screen, crop, assetId: peer } }, { after: { ...screen, crop, overlays: [] } },
        { after: { ...screen, crop, width: 1200 } }, { after: { ...screen, crop, extra: true } },
        { before: { ...screen, width: 1.5 }, after: { ...screen, width: 1.5, crop } },
        { before: { ...screen, fit: 'cover' }, after: { ...screen, fit: 'cover', crop } },
        { source: originalOperation }, { anchor: null }, { before: null }, { generation: 0 },
        { revision: null }, { screen: peer }, { beforeDigest: null }, { proposalDigest: 'invalid' },
        { action: 'replace' }, { action: 'undo', source: originalOperation, before: null, after: null },
        { action: 'redo', before: null, after: null, anchor: null },
      ] satisfies Partial<Row>[]) await rejected(change);
      // Upgrade an existing populated receipt table: old immutable rows stay literal,
      // while a new Save can remove exactly the source geometry cut off by its crop.
      await tx.unsafe(await Bun.file(new URL('./migrations/076-demo-screen-crop-removals.sql', import.meta.url)).text());
      const inside = { id: 'inside', type: 'guide', point: { x: 0.1, y: 0.2 } };
      const partial = { id: 'partial', type: 'highlight', rect: { x: 0.05, y: 0.3, width: 0.1, height: 0.1 } };
      const outside = { id: 'outside', type: 'cta', rect: { x: 0.95, y: 0.3, width: 0.04, height: 0.1 } };
      const note = { id: 'note', type: 'text', rect: { x: 0.2, y: 0.3, width: 0.1, height: 0.1 }, body: { type: 'doc' } };
      const mixed = { ...screen, overlays: [screen.overlays[0], inside, partial, outside, note] };
      const removed = { ...mixed, crop, overlays: [inside, note] };
      const [removal] = await insert({ ...valid, operation: crypto.randomUUID(), before: mixed, after: removed });
      expect(removal.before_screen).toEqual(mixed);
      expect(removal.after_screen).toEqual(removed);
      const [allRemoved] = await insert({ ...valid, operation: crypto.randomUUID(), after: { ...screen, crop, overlays: [] } });
      expect(allRemoved.after_screen.overlays).toEqual([]);
      // Crop-only legacy receipts remain valid even with out-of-crop overlays.
      await insert({ ...valid, operation: crypto.randomUUID(), before: mixed, after: { ...mixed, crop } });
      for (const overlays of [
        [], [inside], [note, inside], [inside, partial, note],
        [inside, { ...note, body: { type: 'changed' } }],
        [inside, note, { ...inside, id: 'new' }],
      ]) await rejected({ before: mixed, after: { ...mixed, crop, overlays } });
      await rejected({ before: { ...mixed, crop }, after: { ...mixed, overlays: [inside, note] } });
      await rejected({ before: mixed, after: { ...removed, title: 'Changed' } });
      await rejected({ before: mixed, after: { ...removed, crop: { ...crop, width: 1 } } });
      // Complete tombstones keep actor/UUID collision reservations; partial erasure must reject.
      const tombstone: Row = { ...valid, operation: crypto.randomUUID(), project: null, content: null, generation: null,
        screen: null, action: null, beforeDigest: null, afterDigest: null, proposalDigest: null, revision: null,
        source: null, before: null, after: null, anchor: null };
      await rejected({ ...tombstone, before: screen });
      const [erased] = await insert(tombstone);
      expect(erased.actor_id).toBe(actor);
      for (const key of ['project_id', 'content_id', 'generation', 'screen_id', 'action', 'before_digest', 'after_digest',
        'proposal_digest', 'revision', 'source_operation_id', 'before_screen', 'after_screen', 'causal_anchor']) {
        expect(erased[key]).toBeNull();
      }
      expect((await tx`SELECT * FROM demo_screen_crop_operations WHERE id=${saved.id}`)[0]).toEqual(saved);
      expect((await tx`SELECT indexname FROM pg_indexes WHERE schemaname=${schema} AND indexname='demo_screen_crop_latest'`).length).toBe(1);
      await tx.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    });
    expect((await db`SELECT nspname FROM pg_namespace WHERE nspname=${schema}`).length).toBe(0);
  } finally {
    // Creation and every test insert roll back together on failure.
    await db.close();
  }
});
