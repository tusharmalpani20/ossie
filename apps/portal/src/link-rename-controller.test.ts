import { expect, test } from 'bun:test';
import { createId, type DocumentLink, type DemoLink, type DocumentLinkRenameProposal } from '@ossie/shared';
import { ApiError } from './api';
import { DocumentLinkController } from './document-link-controller';
import { DemoLinkController } from './demo-link-controller';

function fixture(kind: 'document' | 'demo') {
  const contentId = createId(), projectId = createId();
  const original: DocumentLink | DemoLink = {
    id: createId(), contentId, projectId, publicationId: createId(), kind,
    name: 'Original training Link', slug: 'training-link',
    path: { organizationSlug: 'ossie-team', projectSlug: 'training', linkSlug: 'training-link' },
    createdAt: '2026-10-01T10:00:00.000Z', createdBy: { id: createId(), name: 'Owner' },
    expiresAt: null, revokedAt: null, revision: 4,
  };
  const proposal: DocumentLinkRenameProposal = { linkId: original.id, revision: 4, name: '  Training for editors  ' };
  const expected = structuredClone(proposal);
  const calls: { path: string; body: unknown }[] = [];
  let manage = true, read = true, changed = () => {};
  const receipt = (path: string) => ({ operationId: path.split('/').at(-1)!, action: 'rename',
    link: { ...structuredClone(original), name: expected.name, revision: 5 } });
  let respond: (path: string, body?: unknown) => Promise<unknown> = async path => ({ operation: receipt(path) });
  const Controller = kind === 'document' ? DocumentLinkController : DemoLinkController;
  const controller = new Controller(contentId, projectId,
    { canManage: () => manage, canRead: () => read, online: () => true }, () => changed(),
    async <T>(path: string, body?: unknown) => { calls.push({ path, body }); return await respond(path, body) as T; });
  return { controller, contentId, projectId, original, proposal, expected, calls, receipt,
    respond: (next: typeof respond) => { respond = next; }, changed: (next: () => void) => { changed = next; },
    demote: () => { manage = false; }, deny: () => { read = false; } };
}

test('both Rename wrappers use the exact family and freeze caller and visible proposals before notifications', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const f = fixture(kind);
    let resolve!: (value: unknown) => void;
    f.respond(() => new Promise(r => { resolve = r; }));
    f.changed(() => { if (f.controller.view.phase === 'pending') void f.controller.rename(f.proposal); });
    const pending = f.controller.rename(f.proposal);
    f.proposal.name = 'Changed caller'; f.proposal.revision = 99;
    if (f.controller.view.proposal?.action === 'rename') f.controller.view.proposal.value.name = 'Changed visible proposal';
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.path).toStartWith(`/api/contents/${f.contentId}/link-rename-operations/`);
    expect(f.calls[0]!.body).toEqual(f.expected);
    expect(await f.controller.revoke({ linkId: f.original.id, revision: 4 })).toBeNull();
    resolve({ operation: f.receipt(f.calls[0]!.path) });
    expect((await pending)?.link.name).toBe(f.expected.name);
    expect(f.controller.view.phase).toBe('confirmed');
  }
});

test('unknown Rename blocks other writes and recovers only the same exact GET after management loss', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const f = fixture(kind);
    f.respond(async () => { throw new ApiError('Connection ended'); });
    await f.controller.rename(f.proposal);
    expect(f.controller.view.phase).toBe('unknown');
    f.demote(); f.controller.contextChanged();
    expect(await f.controller.rename(f.proposal)).toBeNull();
    expect(await f.controller.revoke({ linkId: f.original.id, revision: 4 })).toBeNull();
    expect(await f.controller.create({ publicationId: f.original.publicationId, name: 'Another', slug: 'another-link', expiresAt: null })).toBeNull();
    f.respond(async path => ({ operation: f.receipt(path) }));
    expect((await f.controller.check())?.link.name).toBe(f.expected.name);
    expect(f.calls[1]).toEqual({ path: f.calls[0]!.path, body: undefined });
    expect(f.calls).toHaveLength(2);
    expect(f.controller.view.managementDenied).toBe(true);
  }
});

test('Rename never confirms a foreign kind/scope/Link/name/revision/action or nonexact envelope', async () => {
  for (const kind of ['document', 'demo'] as const) for (const wrong of ['kind', 'uuid', 'content', 'project', 'link', 'name', 'revision', 'action', 'bare', 'extra']) {
    const f = fixture(kind);
    f.respond(async path => {
      const value = f.receipt(path);
      if (wrong === 'kind') value.link.kind = kind === 'demo' ? 'document' : 'demo';
      if (wrong === 'uuid') value.operationId = crypto.randomUUID();
      if (wrong === 'content') value.link.contentId = createId();
      if (wrong === 'project') value.link.projectId = createId();
      if (wrong === 'link') value.link.id = createId();
      if (wrong === 'name') value.link.name = 'Newer peer name';
      if (wrong === 'revision') value.link.revision = 6;
      if (wrong === 'action') { value.action = 'create'; value.link.revision = 1; }
      return wrong === 'bare' ? value : wrong === 'extra' ? { operation: value, canManage: true } : { operation: value };
    });
    expect(await f.controller.rename(f.proposal)).toBeNull();
    expect(f.controller.view.phase).toBe('unknown');
    expect(f.controller.view.operation).toBeNull();
  }
});

test('only authoritative Rename absence releases a new UUID; access loss cancels and clears a hanging Check', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const f = fixture(kind);
    f.respond(async () => ({ operation: null }));
    await f.controller.rename(f.proposal);
    expect(f.controller.view.phase).toBe('unknown');
    expect(await f.controller.rename(f.proposal)).toBeNull();
    await f.controller.check();
    expect(f.controller.view.absent).toBe(true);
    f.respond(async () => { throw new ApiError('Connection ended'); });
    await f.controller.rename(f.proposal);
    expect(f.calls[2]!.path).not.toBe(f.calls[0]!.path);
    let resolve!: (value: unknown) => void;
    f.respond(() => new Promise(r => { resolve = r; }));
    const checking = f.controller.check();
    f.deny(); f.controller.contextChanged();
    expect(await checking).toBeNull();
    expect(f.controller.view.accessDenied).toBe(true);
    expect(f.controller.view.proposal).toBeNull();
    expect(f.controller.view.operation).toBeNull();
    resolve({ operation: f.receipt(f.calls[2]!.path) });
    await Promise.resolve();
    expect(f.controller.view.operation).toBeNull();
  }
});
