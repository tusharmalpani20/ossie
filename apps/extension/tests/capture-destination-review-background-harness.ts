// The real worker handles messages; only Chrome APIs and HTTP are modeled.
import assert from 'node:assert/strict';
import type { CaptureDestination } from '@ossie/shared';

const scenario = Bun.argv[2];
const id = (n: number) => String(n).padStart(26, '0');
const extensionId = 'a'.repeat(32);
const popup = `chrome-extension://${extensionId}/popup.html`;
const origin = 'https://fixture.example';
const credential = 'A'.repeat(43);
const organization = { id: id(2), name: 'Selected Organization', slug: 'selected', role: 'member', internalTheme: 'ossie-pop' };
const project = { id: id(3), organizationId: organization.id, name: 'Selected Project', slug: 'selected-project', role: 'member' };
const connection: Record<string, unknown> = {
  version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: { id: id(1), name: 'Fixture user', email: 'fixture@example.test' }, credential,
  sessionExpiresAt: '2099-01-01T00:00:00.000Z', organization, project, handoff: null, signoutUnknown: false,
};
const capture = {
  version: 1, scope: { instanceId: id(4), origin, actorId: id(1), organizationId: id(2), projectId: id(3),
    kind: 'demo', instanceLabel: 'Fixture', organizationName: organization.name, projectName: project.name },
  createOperationId: '3b749df4-2b8a-45b1-89e4-a11f9ce4e612', serverReceipt: null, localState: 'paused',
  pendingAction: null, finish: null, saved: null, error: null,
};
const storage = { 'ossie.connection': connection, 'ossie.capture': capture };
const before = JSON.stringify(storage);
const originalConnection = structuredClone(connection);
type Reply = { ok: boolean; data?: unknown; error?: string; status?: number; fields?: unknown };
type Sender = { id: string; url: string };
let listener!: (message: unknown, sender: Sender, respond: (reply: Reply) => void) => boolean;
let reads = 0, writes = 0;
const requests: { url: URL; options?: RequestInit }[] = [];
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: {
    setAccessLevel: async () => {},
    get: async () => { reads++; return structuredClone(storage); },
    set: async () => { writes++; throw new Error('Unexpected state write'); },
  } },
  permissions: { contains: async ({ origins }: { origins: string[] }) => {
    assert.deepEqual(origins, [`${origin}/*`]); return scenario !== 'permission';
  } },
  commands: { getAll: async () => [] },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener: (fn: typeof listener) => listener = fn } },
};
let wire: unknown;
let status = 200;
let releaseResponse: (() => void) | null = null;
let responseStarted: (() => void) | null = null;
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(String(input)); requests.push({ url, options });
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, `/api/extension/projects/${project.id}/capture-destinations/${id(10)}/review`);
  assert.equal(options?.method, 'GET'); assert.equal(options?.credentials, 'omit');
  assert.equal(options?.redirect, 'error'); assert.equal(options?.body, undefined);
  assert.equal(new Headers(options?.headers).get('Authorization'), `Bearer ${credential}`);
  assert(options?.signal instanceof AbortSignal);
  if (scenario === 'network') throw new Error(`private server diagnostic ${credential}`);
  if (responseStarted) {
    responseStarted(); await new Promise<void>(resolve => releaseResponse = resolve);
  }
  if (scenario === 'oversized') return new Response('x'.repeat(262145));
  if (scenario === 'malformed') return new Response('{invalid');
  return Response.json(wire, { status });
}) as typeof fetch;
await import('../src/background.ts');
function dispatch(destination: unknown, extra: Record<string, unknown> = {}, sender = { id: extensionId, url: popup }) {
  return new Promise<Reply>(resolve => listener({ action: 'captureDestinationReview', destination, ...extra }, sender, resolve));
}
function fixture(kind: 'document' | 'demo' = 'document', empty = false) {
  const destination: Extract<CaptureDestination, { type: 'existing' }> = kind === 'document'
    ? { type: 'existing', kind, contentId: id(10), expectedGeneration: 2, expectedRevision: 7,
      placement: { sectionId: id(11), previousBlockId: empty ? null : id(12), nextBlockId: empty ? null : id(13) } }
    : { type: 'existing', kind, contentId: id(10), expectedGeneration: 2, expectedRevision: 7,
      placement: { chapterId: id(11), previousScreenId: empty ? null : id(12), nextScreenId: empty ? null : id(13) } };
  const review = {
    content: { id: id(10), projectId: project.id, kind, title: '  Current Draft  ', generation: 2, revision: 7 },
    gap: { kind, parent: { id: id(11), title: '  Source checks  ', position: 1 }, position: empty ? 1 : 2,
      previous: empty ? null : { id: id(12), type: kind === 'document' ? 'step' : 'screen', title: 'Open sources', position: 1, ordinal: 1 },
      next: empty ? null : { id: id(13), type: kind === 'document' ? 'step' : 'screen', title: 'Compare dates', position: 2, ordinal: 2 } },
  };
  return { destination, review };
}
function safeFailure(reply: Reply) {
  assert.equal(reply.ok, false);
  const text = JSON.stringify(reply);
  assert(!text.includes(credential)); assert(!text.includes('private server diagnostic'));
  assert.equal(reply.data, undefined);
  assert(!reply.fields || Object.keys(reply.fields as object).length === 0);
}
if (scenario === 'valid') {
  for (const kind of ['document', 'demo'] as const) for (const empty of [false, true]) {
    const { destination, review } = fixture(kind, empty); wire = review;
    const sender = { id: extensionId, url: `chrome-extension://${extensionId}/${kind === 'document' ? 'popup' : 'sidepanel'}.html?view=review#capture` };
    const reply = await dispatch(destination, {}, sender);
    assert.equal(reply.ok, true); assert.deepEqual(reply.data, review);
    const params = requests.at(-1)!.url.searchParams;
    assert.deepEqual([...params.keys()].sort(), ['generation', 'kind', 'nextId', 'parentId', 'previousId', 'revision']);
    assert.equal(params.get('kind'), kind); assert.equal(params.get('generation'), '2');
    assert.equal(params.get('revision'), '7'); assert.equal(params.get('parentId'), id(11));
    assert.equal(params.get('previousId'), empty ? '' : id(12)); assert.equal(params.get('nextId'), empty ? '' : id(13));
    (reply.data as typeof review).gap.parent.title = 'Changed locally';
    assert.equal(review.gap.parent.title, '  Source checks  ');
  }
} else if (scenario === 'sender') {
  for (const sender of [{ id: extensionId, url: `${origin}/page` }, { id: 'b'.repeat(32), url: popup },
    { id: extensionId, url: `chrome-extension://${extensionId}/content.html` }]) safeFailure(await dispatch(fixture().destination, {}, sender));
  assert.equal(reads, 0); assert.equal(requests.length, 0);
} else if (scenario === 'arguments') {
  for (const extra of [{ origin: 'https://foreign.example' }, { organizationId: id(20) }, { projectId: id(21) },
    { credential: 'foreign' }, { fallback: true }]) safeFailure(await dispatch(fixture().destination, extra));
  for (const destination of [null, [], { type: 'new', kind: 'document' }, { ...fixture().destination, kind: 'other' },
    { ...fixture().destination, expectedGeneration: 0 }, { ...fixture().destination, expectedRevision: '7' },
    { ...fixture().destination, contentId: 'invalid' }, { ...fixture().destination, private: 'private server diagnostic' },
    { ...fixture().destination, placement: { sectionId: id(11), previousBlockId: id(12), nextBlockId: id(12) } }]) {
    safeFailure(await dispatch(destination));
  }
  assert.equal(requests.length, 0);
} else if (scenario === 'scope') {
  for (const patch of [{ project: null }, { organization: null }, { user: null }, { credential: null },
    { signoutUnknown: true }, { project: { ...project, organizationId: id(20) } }]) {
    Object.assign(connection, structuredClone(originalConnection), patch);
    safeFailure(await dispatch(fixture().destination));
  }
  Object.assign(connection, originalConnection); assert.equal(requests.length, 0);
} else if (scenario === 'late-scope' || scenario === 'caller-mutation') {
  const changes = scenario === 'caller-mutation' ? [{}] : [
    { project: { ...project, id: id(20) } }, { project: { ...project, organizationId: id(20) } },
    { project: null }, { organization: { ...organization, id: id(20) } },
    { instance: { ...(connection.instance as object), id: id(20) } },
    { instance: { ...(connection.instance as object), origin: 'https://changed.example' } },
    { user: { id: id(20), name: 'Different actor' } }, { credential: 'B'.repeat(43) }, { signoutUnknown: true },
  ];
  for (const patch of changes) {
    const { destination, review } = fixture(); wire = review;
    const started = new Promise<void>(resolve => responseStarted = resolve);
    const pending = dispatch(destination); await started;
    if (scenario === 'caller-mutation') {
      destination.contentId = id(20); destination.expectedRevision = 8;
      if (destination.kind === 'document') destination.placement.previousBlockId = id(20);
    } else Object.assign(connection, patch);
    releaseResponse!(); responseStarted = null;
    const reply = await pending;
    if (scenario === 'caller-mutation') { assert.equal(reply.ok, true); assert.deepEqual(reply.data, review); }
    else safeFailure(reply);
    Object.assign(connection, structuredClone(originalConnection));
  }
} else if (scenario === 'invalid') {
  const { destination, review } = fixture();
  for (const bad of [null, { ...review, draft: 'private server diagnostic' },
    ...[{ id: id(20) }, { projectId: id(20) }, { kind: 'demo' }, { generation: 3 }, { revision: 8 },
      { summary: 'private server diagnostic' }].map(patch => ({ ...review, content: { ...review.content, ...patch } })),
    { ...review, gap: { ...review.gap, parent: { ...review.gap.parent, id: id(20) } } },
    { ...review, gap: { ...review.gap, previous: null } },
    { ...review, gap: { ...review.gap, next: { ...review.gap.next, id: id(20) } } },
    { ...review, gap: { ...review.gap, guideDestination: 'finish' } }]) {
    wire = bad; safeFailure(await dispatch(destination));
  }
} else if (scenario === 'denied') {
  for (const code of [401, 403, 404, 409, 410, 503]) {
    status = code; wire = { error: `private server diagnostic ${credential}`, fields: { secret: 'private server diagnostic' } };
    const reply = await dispatch(fixture().destination); safeFailure(reply); assert.equal(reply.status, code);
  }
} else {
  assert(['permission', 'network', 'oversized', 'malformed'].includes(scenario!));
  const reply = await dispatch(fixture().destination); safeFailure(reply);
  assert.equal(requests.length, scenario === 'permission' ? 0 : 1);
  if (scenario === 'permission') assert.equal(reply.status, 403);
}
assert.equal(writes, 0);
assert.equal(JSON.stringify(storage), before, 'Read conserves connection and paused capture');
console.log(JSON.stringify({ passed: true, scenario }));
