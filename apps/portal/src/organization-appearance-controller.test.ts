import { expect, test } from 'bun:test';
import { canonicalAppearanceProposal, type AppearanceProposal, type OrganizationAppearance } from '@ossie/shared';
import { api, ApiError } from './api';
import { OrganizationAppearanceController } from './organization-appearance-controller';
const org = '01M42KX1QWGDZ4426A3XNFS4BW', actor = { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Admin' };
const initial: OrganizationAppearance = { organization: { id: org, name: 'Research team', slug: 'research-team' }, canManage: true, revision: 1, internal: { preset: 'ossie-pop', fontPair: 'ossie-pop', savedAt: '2026-10-04T00:00:00.000Z', savedBy: null }, publication: { preset: 'confetti', fontPair: 'confetti', savedAt: '2026-10-04T00:00:00.000Z', savedBy: null } };
const choice = { preset: 'midnight-signal', fontPair: 'atelier' } as const;
const request = (fn: (path: string, body?: unknown) => Promise<unknown>): typeof api => async <T>(path: string, body?: unknown) => await fn(path, body) as T;
async function receipt(path: string, body: unknown, changed = true) {
  const proposal = body as AppearanceProposal, committedAt = '2026-10-04T00:00:01.000Z';
  const proposalDigest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalAppearanceProposal(proposal))))].map(b => b.toString(16).padStart(2, '0')).join('');
  const saved = (scope: 'internal' | 'publication') => proposal[scope].preset !== initial[scope].preset || proposal[scope].fontPair !== initial[scope].fontPair
    ? { ...proposal[scope], savedAt: committedAt, savedBy: actor } : initial[scope];
  return { operationId: path.split('/').at(-1), organizationId: org, actor, proposal, proposalDigest, changed, revision: proposal.expectedRevision + (changed ? 1 : 0), internal: saved('internal'), publication: saved('publication'), committedAt, auditId: changed ? '01M42KX1YAJFA2YDJ5KA94KB70' : null };
}
function setup(fn: (path: string, body?: unknown) => Promise<unknown>, changed: () => void = () => {}) {
  const authority = { actorId: actor.id as string | null, read: true, manage: true, online: true };
  const controller = new OrganizationAppearanceController(org, { actorId: () => authority.actorId, canRead: () => authority.read, canManage: () => authority.manage, online: () => authority.online }, changed, request(fn));
  return { controller, authority };
}
test('strict current identity and refreshed candidates do not falsely become confirmed', async () => {
  const bad = setup(async () => ({ ...initial, organization: { ...initial.organization, id: actor.id } }));
  await bad.controller.load(); expect(bad.controller.view.current).toBeNull(); expect(bad.controller.view.error).not.toBe('');
  let read = initial;
  const { controller } = setup(async () => read);
  await controller.load(); controller.stage('internal', choice);
  read = { ...initial, revision: 2, internal: { ...initial.internal, preset: 'citrus-field' } };
  await controller.load(); expect(controller.view.choices?.internal).toEqual(choice); expect(controller.view.reviewRequired).toBe(true);
  controller.review(); expect(controller.view.reviewRequired).toBe(false);
  controller.cancel(); expect(controller.view.choices?.internal).toEqual({ preset: 'citrus-field', fontPair: 'ossie-pop' });
});
test('wrong Organization, actor, operation, digest or frozen pair cannot confirm a successful HTTP receipt', async () => {
  const faults = [(r: Awaited<ReturnType<typeof receipt>>) => ({ ...r, organizationId: actor.id }), (r: Awaited<ReturnType<typeof receipt>>) => ({ ...r, actor: { ...actor, id: org } }), (r: Awaited<ReturnType<typeof receipt>>) => ({ ...r, operationId: '12345678-1234-4234-8234-123456789abc' }), (r: Awaited<ReturnType<typeof receipt>>) => ({ ...r, proposalDigest: 'b'.repeat(64) }), (r: Awaited<ReturnType<typeof receipt>>) => ({ ...r, internal: { ...r.internal, fontPair: 'quiet-current' } })];
  for (const fault of faults) {
    const { controller } = setup(async (path, body) => body === undefined ? initial : { receipt: fault(await receipt(path, body)) });
    await controller.load(); controller.stage('internal', choice); await controller.save();
    expect(controller.view.phase).toBe('unknown'); expect(controller.view.operation).toBeNull(); expect(controller.view.current).toBeNull();
  }
});
test('no edits send no write; frozen candidate and duplicate callback cannot create a second operation', async () => {
  let writes = 0; const bodies: AppearanceProposal[] = [];
  let controller!: OrganizationAppearanceController;
  ({ controller } = setup(async (path, body) => {
    if (body === undefined) return initial;
    writes++; bodies.push(body as AppearanceProposal); return { receipt: await receipt(path, body) };
  }, () => { if (controller?.view.phase === 'saving') { controller.view.choices!.internal.fontPair = 'quiet-current'; void controller.save(); controller.cancel(); } }));
  await controller.load(); await controller.save(); expect(writes).toBe(0);
  controller.stage('internal', choice); await controller.save();
  expect(writes).toBe(1); expect(bodies[0]?.internal).toEqual(choice); expect(controller.view.current?.internal.fontPair).toBe('atelier');
});
test('false no-op and rewritten unchanged-scope attribution cannot confirm the frozen change', async () => {
  for (const fault of ['noop', 'metadata']) {
    const { controller } = setup(async (path, body) => {
      if (body === undefined) return initial;
      const value = await receipt(path, body);
      return { receipt: fault === 'noop' ? { ...value, changed: false, auditId: null, revision: value.proposal.expectedRevision }
        : { ...value, publication: { ...value.publication, savedAt: value.committedAt, savedBy: actor } } };
    });
    await controller.load(); controller.stage('internal', choice); await controller.save();
    expect(controller.view.phase).toBe('unknown'); expect(controller.view.current).toBeNull(); expect(controller.view.operation).toBeNull();
  }
});
test('conflict loads fresh current but retains candidate until explicit review of that fresh revision', async () => {
  let reads = 0, writes = 0;
  const { controller } = setup(async (_path, body) => { if (body !== undefined) { writes++; throw new ApiError('Changed', 409); } return ++reads === 1 ? initial : { ...initial, revision: 2 }; });
  await controller.load(); controller.stage('internal', choice); await controller.save();
  expect(reads).toBe(2); expect(controller.view.current?.revision).toBe(2); expect(controller.view.choices?.internal).toEqual(choice); expect(controller.view.reviewRequired).toBe(true);
  await controller.save(); expect(writes).toBe(1); controller.review(); expect(controller.view.reviewRequired).toBe(false);
});
test('unknown blocks resend/cancel and Check binds the original own outcome after role loss', async () => {
  let frozen: unknown, operationPath = '', writes = 0;
  const { controller, authority } = setup(async (path, body) => {
    if (path.endsWith('/appearance')) return { ...initial, canManage: authority.manage, revision: writes ? 2 : 1, internal: writes ? { ...initial.internal, ...choice } : initial.internal };
    if (body !== undefined) { writes++; frozen = body; operationPath = path; throw new ApiError('Lost connection'); }
    expect(path).toBe(operationPath); return { receipt: await receipt(path, frozen) };
  });
  await controller.load(); controller.stage('internal', choice); await controller.save(); expect(controller.view.phase).toBe('unknown');
  controller.cancel(); controller.stage('publication', choice); await controller.save(); expect(writes).toBe(1);
  authority.manage = false; controller.contextChanged(); await controller.check();
  expect(controller.view.phase).toBe('confirmed'); expect(controller.view.current?.revision).toBe(2); expect(controller.view.managementDenied).toBe(true); expect(controller.view.choices?.publication).toEqual({ preset: 'confetti', fontPair: 'confetti' });
});
test('confirmed absent Check requires a fresh successful read before review/new explicit write', async () => {
  let reads = 0, writes = 0;
  const { controller } = setup(async (path, body) => {
    if (path.endsWith('/appearance')) { if (++reads === 2) throw new ApiError('Offline'); return initial; }
    if (body !== undefined) { writes++; throw new ApiError('Lost response'); }
    return { receipt: null };
  });
  await controller.load(); controller.stage('internal', choice); await controller.save(); await controller.check();
  controller.review(); await controller.save(); expect(writes).toBe(1); expect(controller.view.reviewRequired).toBe(true); expect(controller.view.choices?.internal).toEqual(choice);
  await controller.load(); controller.review(); await controller.save(); expect(writes).toBe(2);
});
test('membership/session loss and late/disposed responses cannot restore private settings', async () => {
  for (const status of [401, 404]) {
    let reads = 0; const { controller } = setup(async () => ++reads === 1 ? initial : Promise.reject(new ApiError('Unavailable', status)));
    await controller.load(); controller.stage('internal', choice); await controller.load(); expect(controller.view.current).toBeNull(); expect(controller.view.choices).toBeNull(); expect(controller.view.accessDenied).toBe(true);
  }
  let finish!: (value: unknown) => void;
  const { controller, authority } = setup(async () => new Promise(resolve => { finish = resolve; }));
  const loading = controller.load(); authority.actorId = org; controller.contextChanged(); finish(initial); await loading;
  expect(controller.view.choices).toBeNull(); expect(controller.view.accessDenied).toBe(true);
  const disposed = setup(async () => new Promise(resolve => { finish = resolve; })); const late = disposed.controller.load(); disposed.controller.dispose(); finish(initial); await late; expect(disposed.controller.view.current).toBeNull();
});

test('clean refresh follows newer saved choices instead of manufacturing a dirty preview', async () => {
  let current = initial, writes = 0;
  const { controller } = setup(async (_path, body) => { if (body !== undefined) writes++; return current; });
  await controller.load(); current = { ...initial, revision: 2, internal: { ...initial.internal, ...choice } };
  await controller.load(); expect(controller.view.choices?.internal).toEqual(choice); expect(controller.view.reviewRequired).toBe(false);
  await controller.save(); expect(writes).toBe(0);
});
test('recovered outcome remains historical until a fresh read confirms the latest choices', async () => {
  let proposal: unknown, path = '', reads = 0;
  const newer = { ...initial, revision: 3, internal: { ...initial.internal, preset: 'citrus-field' as const } };
  const { controller } = setup(async (url, body) => {
    if (url.endsWith('/appearance')) return ++reads === 1 ? initial : newer;
    if (body !== undefined) { proposal = body; path = url; throw new ApiError('Lost receipt'); }
    return { receipt: await receipt(path, proposal) };
  });
  await controller.load(); controller.stage('internal', choice); await controller.save(); await controller.check();
  expect(controller.view.operation?.revision).toBe(2); expect(controller.view.current?.revision).toBe(3);
  expect(controller.view.current?.internal.preset).toBe('citrus-field'); expect(controller.view.choices?.internal).toEqual(choice); expect(controller.view.reviewRequired).toBe(true);
});
test('known recovered outcome survives a failed current read without exposing receipt choices as current', async () => {
  let proposal: unknown, path = '', reads = 0;
  const { controller } = setup(async (url, body) => {
    if (url.endsWith('/appearance')) { if (++reads > 1) throw new ApiError('Unavailable', 503); return initial; }
    if (body !== undefined) { proposal = body; path = url; throw new ApiError('Lost receipt'); }
    return { receipt: await receipt(path, proposal) };
  });
  await controller.load(); controller.stage('internal', choice); await controller.save(); await controller.check();
  expect(controller.view.operation?.revision).toBe(2); expect(controller.view.current).toBeNull(); expect(controller.view.error).not.toBe('');
});
