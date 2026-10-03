import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  createId,
  decodeDraft,
  type DemoDraft,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftDemoChapterController } from "./draft-demo-chapter-controller";
async function hash(value: unknown) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(value)),
      ),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "Peer summary").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    id = createId(),
    input = { title: "  New Chapter  " },
    gap = { previousChapterId: draft.chapters[0]!.id, nextChapterId: null },
    content = {
      id: createId(),
      projectId: createId(),
      kind: "demo" as const,
      generation: 1,
      revision: 3,
    };
  const current = () => ({
    content,
    draft: decodeDraft(Y.encodeStateAsUpdate(doc)),
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    operation: null,
  });
  async function saved(uuid: string, bad = "", generation = 1, revision = 4) {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    try {
      const root = copy.getMap("draft"),
        chapters = root.get("chapters") as Y.Map<Y.Map<unknown>>,
        order = root.get("chapterOrder") as Y.Array<string>;
      chapters.set(
        id,
        new Y.Map<unknown>([
          ["id", id],
          ["title", new Y.Text("New Chapter")],
          ["screenOrder", new Y.Array<string>()],
          ["deleted", false],
        ]),
      );
      order.insert(order.length, [id]);
      const operation = {
        operationId: uuid,
        action: "create",
        chapterId: id,
        placement: { ...gap },
        chapterDigest: await hash({ id, title: "New Chapter", screens: [] }),
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      };
      if (bad === "digest") operation.chapterDigest = "0".repeat(64);
      if (bad === "extra") Object.assign(operation, { extra: true });
      if (bad === "source")
        operation.sourceOperationId = crypto.randomUUID() as never;
      if (bad === "revision") operation.revision = 5;
      if (bad === "gap") Object.assign(operation.placement, { extra: true });
      if (bad === "payload")
        (chapters.get(id)!.get("title") as Y.Text).insert(0, "Changed ");
      if (bad === "position") {
        order.delete(0, order.length);
        order.insert(0, [id, gap.previousChapterId]);
      }
      if (bad === "lifecycle") chapters.get(id)!.delete("deleted");
      return {
        ...current(),
        content: { ...content, generation, revision },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation,
      };
    } finally {
      copy.destroy();
    }
  }
  return { doc, id, input, gap, content, current, saved };
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  older = () => {},
  flush = async () => {},
) {
  return new DraftDemoChapterController(
    f.content.id,
    1,
    f.doc,
    {} as HocuspocusProvider,
    () => {},
    async () => {},
    () => true,
    flush,
    request,
    () => {},
    () => true,
    older,
  );
}
test("Chapter creates with frozen normalized title/gap/review revision and one exact unknown GET", async () => {
  const f = fixture();
  let posts = 0,
    gets = 0,
    uuid = "",
    release = () => {};
  const c = controller(
    f,
    (async (path: string, body?: any) => {
      if (path.endsWith(f.content.id))
        return { ...f.current(), content: { ...f.content, revision: 9 } };
      if (body) {
        posts++;
        uuid = path.split("/").at(-1)!;
        expect(body).toEqual({
          generation: 1,
          action: "create",
          chapterId: null,
          chapter: { title: "New Chapter" },
          placement: f.gap,
          expectedRevision: 3,
          sourceOperationId: null,
          expectedOperationId: null,
        });
        throw new ApiError("Lost response");
      }
      gets++;
      expect(path).toBe(
        `/api/contents/${f.content.id}/demo-chapter-operations/${uuid}?generation=1`,
      );
      return f.saved(uuid);
    }) as typeof api,
    undefined,
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const input = { ...f.input },
    gap = { ...f.gap };
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(input, gap, 3).catch((e: Error) => e);
    input.title = "Caller mutated";
    gap.previousChapterId = null as never;
    release();
    await until(() => c.view.unknown);
    await c.check();
    expect((await pending).chapterId).toBe(f.id);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});

test("Chapter strict static receipt and retained same-revision payload/gap never falsely confirm", async () => {
  for (const bad of [
    "digest",
    "extra",
    "source",
    "revision",
    "gap",
    "payload",
    "position",
    "lifecycle",
  ]) {
    const f = fixture(),
      before = Y.encodeStateAsUpdate(f.doc);
    const c = controller(f, (async (path: string) =>
      path.endsWith(f.content.id)
        ? f.current()
        : f.saved(path.split("/").at(-1)!, bad)) as typeof api);
    let pending: Promise<any> | undefined;
    try {
      pending = c.create(f.input, f.gap, 3).catch((e: Error) => e);
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally {
      c.destroy();
      await pending;
      f.doc.destroy();
    }
  }
});
test("Chapter newer current state still requires immutable creation digest", async () => {
  const f = fixture(),
    before = Y.encodeStateAsUpdate(f.doc);
  const c = controller(f, (async (path: string) =>
    path.endsWith(f.content.id)
      ? f.current()
      : f.saved(path.split("/").at(-1)!, "digest", 1, 9)) as typeof api);
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(f.input, f.gap, 3).catch((e: Error) => e);
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});
test("Chapter exact absence clears proposal without POST while missing operation remains unknown", async () => {
  for (const absent of [true, false]) {
    const f = fixture();
    let posts = 0;
    const c = controller(f, (async (path: string, body?: unknown) => {
      if (path.endsWith(f.content.id)) return f.current();
      if (body) {
        posts++;
        throw new ApiError("Lost response");
      }
      const current = { ...f.current() } as any;
      if (!absent) delete current.operation;
      return current;
    }) as typeof api);
    let pending: Promise<any> | undefined;
    try {
      pending = c.create(f.input, f.gap, 3).catch((e: Error) => e);
      await until(() => c.view.unknown);
      await c.check();
      expect(c.view).toMatchObject({ unknown: !absent, conflict: absent });
      expect(posts).toBe(1);
      if (absent) expect(await pending).toBeInstanceOf(Error);
    } finally {
      c.destroy();
      await pending;
      f.doc.destroy();
    }
  }
});
test("Chapter review flushes valid explicit gap and refuses closed/current stale room", async () => {
  const f = fixture();
  let flushed = false;
  const c = controller(
    f,
    (async () => {
      expect(flushed).toBe(true);
      return f.current();
    }) as typeof api,
    undefined,
    async () => {
      flushed = true;
    },
  );
  try {
    expect(await c.review(f.gap)).toMatchObject({
      revision: 3,
      placement: f.gap,
    });
    await expect(
      c.review({ previousChapterId: createId(), nextChapterId: null }),
    ).rejects.toThrow("position changed");
  } finally {
    c.destroy();
    f.doc.destroy();
  }
  const next = fixture();
  let release = () => {};
  const closed = controller(
    next,
    (async () => next.current()) as typeof api,
    undefined,
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const pending = closed.review(next.gap);
  closed.destroy();
  release();
  await expect(pending).rejects.toThrow("closed");
  next.doc.destroy();
});

test("Chapter inverse copies immutable source and exact original gap before asynchronous flush", async () => {
  const { createDemoChapter, removeDemoChapter } =
      await import("@ossie/shared"),
    f = fixture();
  createDemoChapter(f.doc, f.id, f.input, f.gap, {});
  const source = crypto.randomUUID(),
    chapterDigest = await hash({ id: f.id, title: "New Chapter", screens: [] }),
    entry = {
      operationId: source,
      action: "create" as const,
      chapterId: f.id,
      placement: { ...f.gap },
      chapterDigest,
      sourceOperationId: source,
      generation: 1,
      revision: 2,
    };
  let release = () => {};
  const c = controller(
    f,
    (async (path: string, body?: any) => {
      if (path.endsWith(f.content.id)) return f.current();
      expect(body).toEqual({
        generation: 1,
        action: "remove",
        chapterId: f.id,
        chapter: null,
        placement: f.gap,
        expectedRevision: null,
        sourceOperationId: source,
        expectedOperationId: source,
      });
      const copy = new Y.Doc();
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
      try {
        removeDemoChapter(copy, f.id, f.gap, {});
        return {
          ...f.current(),
          content: { ...f.content, revision: 4 },
          stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
            "base64",
          ),
          operation: {
            operationId: path.split("/").at(-1)!,
            action: "remove",
            chapterId: f.id,
            placement: f.gap,
            chapterDigest,
            sourceOperationId: source,
            generation: 1,
            revision: 4,
          },
        };
      } finally {
        copy.destroy();
      }
    }) as typeof api,
    undefined,
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  try {
    const pending = c.inverse(entry, "undo", source);
    entry.sourceOperationId = crypto.randomUUID();
    entry.chapterDigest = "0".repeat(64);
    entry.placement.previousChapterId = createId();
    release();
    expect((await pending).action).toBe("remove");
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("Chapter Redo correct empty snapshot in another actual gap remains unknown without merge", async () => {
  const { createDemoChapter, removeDemoChapter, restoreDemoChapter } =
      await import("@ossie/shared"),
    f = fixture();
  createDemoChapter(f.doc, f.id, f.input, f.gap, {});
  removeDemoChapter(f.doc, f.id, f.gap, {});
  const source = crypto.randomUUID(),
    chapterDigest = await hash({ id: f.id, title: "New Chapter", screens: [] }),
    entry = {
      operationId: source,
      action: "create" as const,
      chapterId: f.id,
      placement: f.gap,
      chapterDigest,
      sourceOperationId: source,
      generation: 1,
      revision: 2,
    };
  const c = controller(f, (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    try {
      restoreDemoChapter(
        copy,
        f.id,
        { previousChapterId: null, nextChapterId: f.gap.previousChapterId },
        {},
      );
      return {
        ...f.current(),
        content: { ...f.content, revision: 4 },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          ...entry,
          operationId: path.split("/").at(-1)!,
          action: "restore",
          sourceOperationId: source,
          revision: 4,
        },
      };
    } finally {
      copy.destroy();
    }
  }) as typeof api);
  let pending: Promise<any> | undefined;
  const before = Y.encodeStateAsUpdate(f.doc);
  try {
    pending = c.inverse(entry, "redo", source).catch((e: Error) => e);
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});
