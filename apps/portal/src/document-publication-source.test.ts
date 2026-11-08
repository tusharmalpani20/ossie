import { createHash } from 'node:crypto';
import { SavedPublicationSource, type SavedPublicationSourceDeadline } from "./saved-publication-source";
import { expect, test } from "bun:test";
import {
  createId,
  documentPublicationReadiness,
  type DocumentDraft,
  type DocumentPublicationReview,
} from "@ossie/shared";
import { DocumentPublicationController } from "./document-publication-controller";
import { ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import {
  DocumentPublicationSource,
  publicationDraftDigest,
} from "./document-publication-source";

async function fixture(deadline?: SavedPublicationSourceDeadline) {
  const contentId = createId(),
    projectId = createId(),
    organizationId = createId(),
    actorId = createId();
  const draft: DocumentDraft = {
    schemaVersion: 1,
    kind: "document",
    title: "Setup",
    summary: "",
    locale: "en",
    cover: null,
    icon: null,
    tags: [],
    sections: [
      {
        id: createId(),
        title: "Instructions",
        blocks: [{ id: createId(), type: "header", title: "Install" }],
      },
    ],
  };
  const receipt: ContentReceipt = {
    content: {
      id: contentId,
      projectId,
      organizationId,
      kind: "document",
      title: draft.title,
      summary: "",
      status: "draft",
      revision: 19,
      generation: 2,
      createdAt: "2026-10-04T10:00:00.000Z",
      updatedAt: "2026-10-04T10:00:00.000Z",
      createdBy: { id: actorId, name: "Owner" },
      updatedBy: { id: actorId, name: "Owner" },
    },
    draft,
  };
  const project = { id: projectId, role: "owner" };
  let current: DocumentDraft | null = structuredClone(draft),
    generation = 2,
    safe = true,
    readable = true,
    lost = 0;
  let handler: (path: string) => Promise<unknown> = async (path) =>
    path.startsWith("/api/projects/") ? { project } : structuredClone(receipt);
  const calls: string[] = [];
  let hash: (canonical: string) => Promise<string> = publicationDraftDigest;
  const makeSource = (...args: ConstructorParameters<typeof DocumentPublicationSource>) => deadline
    ? new SavedPublicationSource("document", args[0], args[1], args[2], args[3], args[4], deadline)
    : new DocumentPublicationSource(...args);
  const source = makeSource(
    contentId,
    projectId,
    {
      generation: () => generation,
      safe: () => safe,
      canRead: () => readable,
      currentDraft: () => current,
      onAccessLost: () => {
        lost++;
      },
    },
    async <T>(path: string) => {
      calls.push(path);
      return (await handler(path)) as T;
    },
    (canonical) => hash(canonical),
  );
  return {
    source,
    receipt,
    project,
    calls,
    draft,
    contentId,
    projectId,
    setHash: (next: typeof hash) => {
      hash = next;
    },
    lost: () => lost,
    setHandler: (next: typeof handler) => {
      handler = next;
    },
    edit: () => {
      current!.summary = "Peer edit";
    },
    replaceEqual: () => {
      current = structuredClone(draft);
    },
    unsaved: () => {
      safe = false;
    },
    retire: () => {
      generation = 3;
    },
    deny: () => {
      readable = false;
    },
    clear: () => {
      current = null;
    },
  };
}

test("uses the fresh saved revision only when the mounted canonical Document matches", async () => {
  const f = await fixture();
  const prepared = await f.source.prepare();
  expect(prepared?.revision).toBe(19);
  expect(prepared?.draftDigest).toBe(createHash("sha256").update(JSON.stringify(f.draft)).digest("hex"));
  expect(f.calls).toEqual([
    `/api/contents/${f.contentId}`,
    `/api/projects/${f.projectId}`,
  ]);
});

test("rejects stale, wrong-scope and retired-generation saved receipts", async () => {
  for (const change of ["edit", "scope", "generation"] as const) {
    const f = await fixture();
    if (change === "edit") f.edit();
    if (change === "scope") f.receipt.content.projectId = createId();
    if (change === "generation") f.retire();
    await expect(f.source.prepare()).rejects.toThrow();
  }
});

test("unsaved or unavailable mounted state cannot even start preparation", async () => {
  for (const action of ["unsaved", "clear", "deny"] as const) {
    const f = await fixture();
    f[action]();
    await expect(f.source.prepare()).rejects.toThrow();
    expect(f.calls).toEqual([]);
  }
});

test("identical canonical rerenders preserve the candidate but edits and generation changes invalidate it", async () => {
  const f = await fixture();
  const source = await f.source.prepare();
  f.replaceEqual();
  expect(f.source.observe()).toBe(false);
  expect(f.source.source()).toEqual(source);
  f.edit();
  expect(f.source.source()).toBeNull();
  expect(f.source.observe()).toBe(true);
  f.replaceEqual();
  f.source.observe();
  expect(f.source.source()).toBeNull();
  await f.source.prepare();
  f.retire();
  expect(f.source.source()).toBeNull();
  expect(f.source.observe()).toBe(true);
});

test("peer change during the asynchronous hash rejects the candidate", async () => {
  const f = await fixture();
  let resolve!: (value: string) => void;
  let started!: (value: void) => void;
  const hashing = new Promise<void>((r) => {
    started = r;
  });
  f.setHash(() => {
    started();
    return new Promise((r) => {
      resolve = r;
    });
  });
  const pending = f.source.prepare();
  await hashing;
  f.edit();
  resolve("a".repeat(64));
  await expect(pending).rejects.toThrow("changed");
  expect(f.source.source()).toBeNull();
});

test("role preflight blocks publishing for Members without denying readable content", async () => {
  const f = await fixture();
  f.project.role = "member";
  expect(await f.source.prepare()).not.toBeNull();
  expect(f.source.canPublish()).toBe(false);
  expect(f.source.canRead()).toBe(true);
  expect(f.lost()).toBe(0);
});

test("Project-only 403 and transient failures retain read access; full denial clears it", async () => {
  for (const status of [403, 500, 401, 404]) {
    const f = await fixture();
    await f.source.prepare();
    f.setHandler(async (path) => {
      if (path.startsWith("/api/projects/"))
        throw new ApiError("Denied", status);
      return structuredClone(f.receipt);
    });
    if (status === 401 || status === 404) {
      expect(await f.source.prepare()).toBeNull();
      expect(f.source.canRead()).toBe(false);
      expect(f.lost()).toBe(1);
    } else {
      await expect(f.source.prepare()).rejects.toThrow("Denied");
      expect(f.source.canRead()).toBe(true);
      expect(f.lost()).toBe(0);
    }
    expect(f.source.source()).toBeNull();
  }
});

test("destroy cancels hanging preparation and ignores a late access-denied response", async () => {
  const f = await fixture();
  let reject!: (error: unknown) => void;
  f.setHandler(
    () =>
      new Promise((_resolve, r) => {
        reject = r;
      }),
  );
  const pending = f.source.prepare();
  f.source.destroy();
  expect(await pending).toBeNull();
  reject(new ApiError("Late denial", 401));
  await Promise.resolve();
  expect(f.source.source()).toBeNull();
  expect(f.lost()).toBe(0);
});

test("invalidation cancels hashing and never resurrects a retired candidate", async () => {
  const f = await fixture();
  let started!: (value: void) => void;
  const hashing = new Promise<void>((r) => {
    started = r;
  });
  f.setHash(() => {
    started();
    return new Promise(() => {});
  });
  const pending = f.source.prepare();
  await hashing;
  f.retire();
  f.source.observe();
  expect(await pending).toBeNull();
  expect(f.source.source()).toBeNull();
});

test("an unknown operation remains HTTP-recoverable after its collaboration generation retires", async () => {
  const f = await fixture();
  const frozen = (await f.source.prepare())!;
  const review: DocumentPublicationReview = {
    content: {
      id: f.contentId,
      projectId: f.projectId,
      kind: "document",
      title: f.draft.title,
      generation: frozen.generation,
      revision: frozen.revision,
    },
    draft: f.draft,
    source: frozen,
    readiness: documentPublicationReadiness(f.draft),
    canPublish: true,
    latestPublication: null,
    publications: [],
    changedSincePublication: null,
  };
  const calls: { path: string; body: unknown }[] = [];
  const controller = new DocumentPublicationController(
    f.contentId,
    f.projectId,
    {
      source: () => f.source.source(),
      online: () => true,
      canPublish: () => f.source.canPublish(),
      canRead: () => f.source.canRead(),
    },
    () => {},
    async <T>(path: string, body?: unknown) => {
      calls.push({ path, body });
      if (path.endsWith("/publication-review"))
        return structuredClone(review) as T;
      if (body) throw new ApiError("Connection ended");
      return {
        operation: {
          operationId: path.split("/").at(-1)!,
          publication: {
            id: createId(),
            contentId: f.contentId,
            projectId: f.projectId,
            kind: "document",
            title: f.draft.title,
            summary: f.draft.summary,
            publishedAt: "2026-10-04T10:00:00.000Z",
            publishedBy: f.receipt.content.createdBy,
            source: frozen,
            sectionCount: 1,
            blockCount: 1,
            stepCount: 0,
            mediaCount: 0,
          },
        },
      } as T;
    },
  );
  await controller.review();
  await controller.publish();
  expect(controller.view.phase).toBe("unknown");
  f.retire();
  f.unsaved();
  f.source.observe();
  controller.sourceChanged();
  expect(f.source.source()).toBeNull();
  expect((await controller.check())?.publication.source).toEqual(frozen);
  expect(calls).toHaveLength(3);
  expect(calls[2]).toEqual({ path: calls[1]!.path, body: undefined });
  expect(controller.view.phase).toBe("confirmed");
  controller.destroy();
  f.source.destroy();
});


test("Document saved-source deadline settles ignored reads and allows a fresh explicit retry", async () => {
  const deadlines: (() => void)[] = []; let cancelled = 0;
  const f = await fixture(expire => { deadlines.push(expire); return () => { cancelled++; }; });
  let finish!: (value: unknown) => void;
  f.setHandler(() => new Promise(resolve => { finish = resolve; }));
  const pending = f.source.prepare();
  try {
    expect(deadlines).toHaveLength(1); deadlines[0]!();
    await expect(pending).rejects.toThrow("timed out");
    expect(f.source.source()).toBeNull(); expect(f.source.canPublish()).toBe(false);
    expect(f.source.canRead()).toBe(true); expect(cancelled).toBe(1);
    f.setHandler(async path => path.startsWith('/api/projects/') ? { project: f.project } : structuredClone(f.receipt));
    const prepared = await f.source.prepare(); expect(prepared?.revision).toBe(19);
    finish(structuredClone(f.receipt)); deadlines[0]!(); await Promise.resolve();
    expect(f.source.source()).toEqual(prepared); expect(cancelled).toBe(2);
  } finally { f.source.destroy(); await pending.catch(() => {}); }
});


test("Document deadline cancels a hanging digest; a retired deadline cannot interrupt a newer preparation", async () => {
  const deadlines: (() => void)[] = [];
  const f = await fixture(expire => { deadlines.push(expire); return () => {}; });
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
