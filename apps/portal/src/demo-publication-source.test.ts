import { createHash } from 'node:crypto';
import { SavedPublicationSource, type SavedPublicationSourceDeadline } from "./saved-publication-source";
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, type Draft } from '@ossie/shared';
import { DemoPublicationSource, publicationDraftDigest } from './demo-publication-source';
import { ApiError } from './api';
import type { ContentReceipt } from './content-types';

function fixture(deadline?: SavedPublicationSourceDeadline) {
  const contentId = createId(), projectId = createId(), actorId = createId();
  const draft = buildCaptureDraft('demo', 'Research tour', '', [{ assetId: createId(), width: 800, height: 600,
    instruction: 'Inspect references', altText: 'Article reference list', sourceUrl: null, click: { x: .2, y: .4 } }]).canonical;
  const receipt: ContentReceipt = { content: { id: contentId, projectId, organizationId: createId(), kind: 'demo', title: draft.title,
    summary: draft.summary, status: 'draft', revision: 27, generation: 4, createdAt: '2026-10-04T10:00:00.000Z', updatedAt: '2026-10-04T10:00:00.000Z',
    createdBy: { id: actorId, name: 'Owner' }, updatedBy: { id: actorId, name: 'Owner' } }, draft };
  const project = { id: projectId, role: 'owner' };
  let current: Draft | null = structuredClone(draft), generation = 4, safe = true, readable = true, lost = 0;
  let handler: (path: string) => Promise<unknown> = async path => path.startsWith('/api/projects/') ? { project } : structuredClone(receipt);
  let hash = publicationDraftDigest;
  const calls: string[] = [];
  const makeSource = (...args: ConstructorParameters<typeof DemoPublicationSource>) => deadline
    ? new SavedPublicationSource("demo", args[0], args[1], args[2], args[3], args[4], deadline)
    : new DemoPublicationSource(...args);
  const source = makeSource(contentId, projectId, { generation: () => generation, safe: () => safe,
    canRead: () => readable, currentDraft: () => current, onAccessLost: () => lost++ },
    async <T>(path: string) => { calls.push(path); return await handler(path) as T; }, value => hash(value));
  return { source, draft, receipt, project, contentId, projectId, calls, lost: () => lost,
    setHandler: (next: typeof handler) => { handler = next; }, setHash: (next: typeof hash) => { hash = next; },
    edit: () => { current!.summary = 'Peer changed source'; }, equal: () => { current = structuredClone(draft); },
    retire: () => { generation++; }, unsafe: () => { safe = false; }, deny: () => { readable = false; },
    wrongKind: () => { current = { schemaVersion: 1, kind: 'document', title: draft.title, summary: '', locale: 'en', cover: null, icon: null, tags: [], sections: [] }; } };
}

test('fresh Demo saved revision/hash equals the exact mounted visible canonical source; equal rerenders retain it', async () => {
  const f = fixture(), before = JSON.stringify(f.draft), source = await f.source.prepare();
  expect(source).toEqual({ generation: 4, revision: 27, draftDigest: createHash("sha256").update(before).digest("hex") });
  expect(f.calls).toEqual([`/api/contents/${f.contentId}`, `/api/projects/${f.projectId}`]);
  f.equal(); expect(f.source.observe()).toBe(false); expect(f.source.source()).toEqual(source);
  expect(JSON.stringify(f.draft)).toBe(before);
  f.receipt.content.revision = 29;
  expect((await f.source.prepare())?.revision).toBe(29);
});

test('wrong kind, wrong Project, stale saved projection/generation/revision and malformed digest cannot prepare', async () => {
  for (const change of ['mounted-kind','receipt-kind','project','saved-draft','generation','revision','digest'] as const) {
    const f = fixture();
    if (change === 'mounted-kind') f.wrongKind();
    if (change === 'receipt-kind') f.receipt.content.kind = 'document';
    if (change === 'project') f.receipt.content.projectId = createId();
    if (change === 'saved-draft') f.receipt.draft.summary = 'Different saved source';
    if (change === 'generation') f.retire();
    if (change === 'revision') f.receipt.content.revision = 0;
    if (change === 'digest') f.setHash(async () => 'Not a sha256');
    await expect(f.source.prepare()).rejects.toThrow(); expect(f.source.source()).toBeNull();
  }
});

test('unsafe or unreadable Demo never begins saved-source reads', async () => {
  for (const change of ['unsafe','deny'] as const) {
    const f = fixture(); f[change](); await expect(f.source.prepare()).rejects.toThrow('Demo'); expect(f.calls).toEqual([]);
  }
});

test('peer, generation or safety change across the asynchronous hash cannot install a candidate', async () => {
  for (const change of ['edit','retire','unsafe'] as const) {
    const f = fixture(); let finish!: (digest: string) => void, start!: () => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    f.setHash(() => { start(); return new Promise(resolve => { finish = resolve; }); });
    const pending = f.source.prepare(); await started; f[change](); finish('a'.repeat(64));
    await expect(pending).rejects.toThrow('saved Demo changed'); expect(f.source.source()).toBeNull();
  }
});

test('fresh role loss stops Publish while preserving authorized Demo source review', async () => {
  const f = fixture(); await f.source.prepare(); expect(f.source.canPublish()).toBe(true);
  f.project.role = 'member'; expect(await f.source.prepare()).not.toBeNull();
  expect(f.source.canPublish()).toBe(false); expect(f.source.canRead()).toBe(true); expect(f.lost()).toBe(0);
});

test('full saved-source denial clears private access once; Project403 withholds Publish without inventing full loss', async () => {
  for (const status of [401,404,403]) {
    const f = fixture(); await f.source.prepare();
    f.setHandler(async path => { if (path.startsWith('/api/projects/')) throw new ApiError('Access changed', status); return f.receipt; });
    if (status === 403) {
      await expect(f.source.prepare()).rejects.toThrow('Access changed'); expect(f.source.canRead()).toBe(true); expect(f.lost()).toBe(0);
    } else {
      expect(await f.source.prepare()).toBeNull(); expect(f.source.canRead()).toBe(false); expect(f.lost()).toBe(1);
    }
    expect(f.source.source()).toBeNull(); expect(f.source.canPublish()).toBe(false);
  }
});

test('generation observation and disposal cancel pending hash/read without accepting late source or denial', async () => {
  const f = fixture(); let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  f.setHash(() => { start(); return new Promise(() => {}); });
  const hashing = f.source.prepare(); await started; f.retire(); f.source.observe();
  expect(await hashing).toBeNull(); expect(f.source.source()).toBeNull();
  const g = fixture(); let reject!: (error: unknown) => void;
  g.setHandler(() => new Promise((_resolve, failed) => { reject = failed; }));
  const reading = g.source.prepare(); g.source.destroy(); expect(await reading).toBeNull();
  reject(new ApiError('Late denial',401)); await Promise.resolve();
  expect(g.lost()).toBe(0); expect(g.source.canRead()).toBe(false); expect(g.source.source()).toBeNull();
});


test("Demo saved-source deadline settles ignored reads and allows a fresh explicit retry", async () => {
  const deadlines: (() => void)[] = []; let cancelled = 0;
  const f = fixture(expire => { deadlines.push(expire); return () => { cancelled++; }; });
  let finish!: (value: unknown) => void;
  f.setHandler(() => new Promise(resolve => { finish = resolve; }));
  const pending = f.source.prepare();
  try {
    expect(deadlines).toHaveLength(1); deadlines[0]!();
    await expect(pending).rejects.toThrow("timed out");
    expect(f.source.source()).toBeNull(); expect(f.source.canPublish()).toBe(false);
    expect(f.source.canRead()).toBe(true); expect(cancelled).toBe(1);
    f.setHandler(async path => path.startsWith('/api/projects/') ? { project: f.project } : structuredClone(f.receipt));
    const prepared = await f.source.prepare(); expect(prepared?.revision).toBe(27);
    finish(structuredClone(f.receipt)); deadlines[0]!(); await Promise.resolve();
    expect(f.source.source()).toEqual(prepared); expect(cancelled).toBe(2);
  } finally { f.source.destroy(); await pending.catch(() => {}); }
});


test("Demo deadline cancels a hanging digest; a retired deadline cannot interrupt a newer preparation", async () => {
  const deadlines: (() => void)[] = [];
  const f = fixture(expire => { deadlines.push(expire); return () => {}; });
  await f.source.prepare();
  let start!: () => void, finish!: (digest: string) => void, settled = false;
  const hashing = new Promise<void>(resolve => { start = resolve; });
  f.setHash(() => { start(); return new Promise(resolve => { finish = resolve; }); });
  const pending = f.source.prepare(); pending.then(() => { settled = true; }, () => { settled = true; });
  await hashing; deadlines[0]!();
  for(let i = 0; i < 4; i++) await Promise.resolve();
  expect(settled).toBe(false);
  deadlines[1]!(); await expect(pending).rejects.toThrow("timed out");
  expect(f.source.source()).toBeNull(); expect(f.source.canPublish()).toBe(false);
  f.setHash(publicationDraftDigest);
  const next = await f.source.prepare(); finish('b'.repeat(64)); await Promise.resolve(); deadlines[1]!();
  expect(f.source.source()).toEqual(next); expect(f.lost()).toBe(0); f.source.destroy();
});

test('known source access denial wins over a deadline on the other stalled read', async () => {
  for (const status of [401, 404]) {
    let expire!: () => void;
    const f = fixture(callback => { expire = callback; return () => {}; });
    f.setHandler(async path => {
      if (path.startsWith('/api/contents/')) throw new ApiError('Source access removed', status);
      return new Promise(() => {});
    });
    const pending = f.source.prepare();
    try {
      for (let i = 0; i < 6; i++) await Promise.resolve();
      expire();
      expect(await pending.catch(error => error)).toBeNull();
      expect(f.source.canRead()).toBe(false); expect(f.lost()).toBe(1);
      expect(f.source.source()).toBeNull(); expect(f.source.canPublish()).toBe(false);
    } finally { f.source.destroy(); await pending.catch(() => {}); }
  }
});
