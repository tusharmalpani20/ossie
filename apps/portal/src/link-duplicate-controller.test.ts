import { expect, test } from "bun:test";
import { createId, type DocumentLinkCreateProposal } from "@ossie/shared";
import { ApiError } from "./api";
import { LinkDuplicateController, type LinkDuplicateTarget } from "./link-duplicate-controller";

function fixture() {
  const projectId = createId();
  const document: LinkDuplicateTarget = { projectId, contentId: createId(), kind: "document", publicationId: createId() };
  const demo: LinkDuplicateTarget = { projectId, contentId: createId(), kind: "demo", publicationId: createId() };
  const proposal: DocumentLinkCreateProposal = {
    publicationId: document.publicationId, name: "Reference copy", slug: "reference-copy", expiresAt: null,
  };
  const calls: { path: string; body: unknown }[] = [];
  let readable = true, manageable = true, online = true;
  let changed = () => {};
  let handler: (path: string, body?: unknown) => Promise<unknown> = async path => receipt(path, document, proposal);
  const receipt = (path: string, target: LinkDuplicateTarget, input: DocumentLinkCreateProposal) => ({
    operation: {
      operationId: path.split("/").at(-1), action: "create",
      link: {
        id: createId(), projectId, contentId: target.contentId, publicationId: target.publicationId,
        kind: target.kind, name: input.name, slug: input.slug,
        path: { organizationSlug: "research-team", projectSlug: "references", linkSlug: input.slug },
        createdAt: "2026-10-05T00:00:00.000Z", createdBy: { id: createId(), name: "Owner" },
        expiresAt: input.expiresAt, revokedAt: null, revision: 1,
      },
    },
  });
  const controller = new LinkDuplicateController(projectId, {
    canRead: () => readable, canManage: () => manageable, online: () => online,
  }, () => changed(), async <T>(path: string, body?: unknown) => {
    calls.push({ path, body });
    return await handler(path, body) as T;
  });
  return {
    controller, document, demo, proposal, calls, receipt,
    respond: (next: typeof handler) => { handler = next; },
    changed: (next: typeof changed) => { changed = next; },
    deny: () => { readable = false; },
    demote: () => { manageable = false; },
    offline: () => { online = false; },
  };
}

test("unknown cross-kind target changes retain the exact Create UUID for read-only recovery", async () => {
  const f = fixture();
  expect(f.controller.choose(f.document)).toBe(true);
  f.respond(async () => { throw new ApiError("Connection ended"); });
  await f.controller.create(f.proposal);
  const original = f.calls[0]!;
  expect(f.controller.snapshot.view?.phase).toBe("unknown");
  expect(f.controller.choose(f.demo)).toBe(false);
  expect(f.controller.snapshot.target).toEqual(f.document);
  f.demote();
  f.controller.contextChanged();
  f.controller.dismissError();
  expect(f.controller.snapshot.view?.phase).toBe("unknown");
  f.respond(async path => f.receipt(path, f.document, f.proposal));
  const recovered = await f.controller.check();
  expect(recovered?.link.kind).toBe("document");
  expect(recovered?.operationId).toBe(original.path.split("/").at(-1)!);
  expect(f.calls).toEqual([original, { path: original.path, body: undefined }]);
  expect(f.controller.snapshot.view?.managementDenied).toBe(true);
  expect(f.controller.choose(f.demo)).toBe(true);
});

test("pending callback reentrancy cannot switch target or send a second Create", async () => {
  const f = fixture();
  f.controller.choose(f.demo);
  const proposal = { ...f.proposal, publicationId: f.demo.publicationId };
  let resolve!: (value: unknown) => void;
  f.respond(() => new Promise(done => { resolve = done; }));
  let attempted = false, switched = true;
  f.changed(() => {
    if (f.controller.snapshot.view?.phase !== "pending" || attempted) return;
    attempted = true;
    switched = f.controller.choose(f.document);
    f.controller.dismissError();
    void f.controller.create(f.proposal);
  });
  const pending = f.controller.create(proposal);
  proposal.name = "Changed caller proposal";
  expect(attempted).toBe(true);
  expect(switched).toBe(false);
  expect(f.calls).toHaveLength(1);
  expect(f.controller.snapshot.target).toEqual(f.demo);
  expect(f.controller.snapshot.view?.proposal).toEqual({
    action: "create", value: { ...f.proposal, publicationId: f.demo.publicationId },
  });
  resolve(f.receipt(f.calls[0]!.path, f.demo, { ...f.proposal, publicationId: f.demo.publicationId }));
  expect((await pending)?.link.kind).toBe("demo");
  expect(f.controller.choose(f.document)).toBe(true);
});

test("target scope and selected Publication are checked before any network mutation", async () => {
  const f = fixture();
  for (const invalid of [
    { ...f.document, projectId: createId() },
    { ...f.document, contentId: f.document.contentId.toLowerCase() },
    { ...f.document, publicationId: "invalid" },
    { ...f.document, kind: "pdf" },
    { ...f.document, canManage: true },
    Object.assign(Object.create({ kind: "document" }), f.document),
  ]) expect(f.controller.choose(invalid as LinkDuplicateTarget)).toBe(false);
  expect(f.controller.choose(f.document)).toBe(true);
  expect(await f.controller.create({ ...f.proposal, publicationId: f.demo.publicationId })).toBeNull();
  expect(f.calls).toHaveLength(0);
  const snapshot = f.controller.snapshot;
  snapshot.target!.contentId = createId();
  f.document.publicationId = createId();
  expect(f.controller.snapshot.target?.publicationId).toBe(f.proposal.publicationId);
  expect(f.controller.snapshot.target?.contentId).not.toBe(snapshot.target?.contentId);
});

test("both concrete kinds reject foreign receipt scope without releasing uncertainty", async () => {
  for (const kind of ["document", "demo"] as const) {
    for (const corruption of ["kind", "content", "publication"] as const) {
      const f = fixture(), target = f[kind];
      const proposal = { ...f.proposal, publicationId: target.publicationId };
      f.controller.choose(target);
      f.respond(async path => {
        const response = f.receipt(path, target, proposal);
        if (corruption === "kind") response.operation.link.kind = kind === "demo" ? "document" : "demo";
        if (corruption === "content") response.operation.link.contentId = createId();
        if (corruption === "publication") response.operation.link.publicationId = createId();
        return response;
      });
      expect(await f.controller.create(proposal)).toBeNull();
      expect(f.controller.snapshot.view?.phase).toBe("unknown");
      expect(f.controller.choose(f[kind === "demo" ? "document" : "demo"])).toBe(false);
      f.respond(async path => f.receipt(path, target, proposal));
      expect((await f.controller.check())?.link.kind).toBe(kind);
      expect(f.calls[1]).toEqual({ path: f.calls[0]!.path, body: undefined });
    }
  }
});

test("full read loss cancels pending work, clears target and fences late receipts", async () => {
  const f = fixture();
  expect(f.controller.accessDenied).toBe(false);
  f.controller.choose(f.document);
  let resolve!: (value: unknown) => void;
  f.respond(() => new Promise(done => { resolve = done; }));
  const pending = f.controller.create(f.proposal);
  f.deny();
  f.controller.contextChanged();
  expect(f.controller.accessDenied).toBe(true);
  expect(await pending).toBeNull();
  expect(f.controller.snapshot).toEqual({ kind: null, target: null, view: null });
  resolve(f.receipt(f.calls[0]!.path, f.document, f.proposal));
  await Promise.resolve();
  expect(f.controller.snapshot.target).toBeNull();
  expect(f.controller.choose(f.demo)).toBe(false);
  expect(await f.controller.check()).toBeNull();
  expect(f.calls).toHaveLength(1);
});

test("destroy cancels pending work and source defaults never become mutable operation state", async () => {
  const f = fixture();
  const original = { target: structuredClone(f.document), name: "Original label", status: "revoked", revision: 8 };
  const pinned = structuredClone(original);
  f.controller.choose(original.target);
  let resolve!: (value: unknown) => void;
  f.respond(() => new Promise(done => { resolve = done; }));
  const pending = f.controller.create({ ...f.proposal, name: original.name });
  f.controller.destroy();
  expect(f.controller.accessDenied).toBe(false);
  expect(await pending).toBeNull();
  resolve(f.receipt(f.calls[0]!.path, f.document, { ...f.proposal, name: original.name }));
  await Promise.resolve();
  expect(original).toEqual(pinned);
  expect(f.controller.snapshot).toEqual({ kind: null, target: null, view: null });
  expect(f.controller.choose(f.demo)).toBe(false);
});

test("server read denial clears private scope and exposes the access-loss latch", async () => {
  for (const status of [401, 404]) {
    const f = fixture();
    f.controller.choose(f.demo);
    f.respond(async () => { throw new ApiError("Content unavailable", status); });
    expect(await f.controller.create({ ...f.proposal, publicationId: f.demo.publicationId })).toBeNull();
    expect(f.controller.accessDenied).toBe(true);
    expect(f.controller.snapshot).toEqual({ kind: null, target: null, view: null });
    expect(f.controller.choose(f.document)).toBe(false);
  }
});

test("definite rejection permits a different reviewed target, while offline never starts a write", async () => {
  const f = fixture();
  f.controller.choose(f.document);
  f.respond(async () => { throw new ApiError("Slug was already reserved", 409); });
  expect(await f.controller.create(f.proposal)).toBeNull();
  expect(f.controller.snapshot.view?.phase).toBe("failed");
  expect(f.controller.choose(f.demo)).toBe(true);
  f.offline();
  expect(await f.controller.create({ ...f.proposal, publicationId: f.demo.publicationId })).toBeNull();
  expect(f.calls).toHaveLength(1);
  expect(f.controller.snapshot.kind).toBe("demo");
});
