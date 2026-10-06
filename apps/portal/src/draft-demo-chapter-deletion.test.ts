import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  demoChapterPlacement,
  createDemoChapter,
  type DemoDraft,
  type DemoChapterPlacement,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoChapterController } from "./draft-demo-chapter-controller";
const hash = async (v: string) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)),
  ).toString("hex");
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft(
      "demo",
      "Demo",
      "Peer summary",
      [0, 1].map((i) => ({
        assetId: createId(),
        width: i ? 600 : 800,
        height: i ? 800 : 600,
        instruction: `Choose ${i}`,
        altText: `Image ${i}`,
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      })),
    ).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const chapterId = draft().chapters[0]!.id,
    root = doc.getMap("draft"),
    map = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(chapterId)!;
  createDemoChapter(
    doc,
    createId(),
    { title: "Surviving Chapter" },
    { previousChapterId: chapterId, nextChapterId: null },
    {},
  );
  doc.transact(() => {
    const title = map.get("title") as Y.Text;
    title.insert(0, "  ");
    title.insert(title.length, "  ");
  }, {});
  const chapter = structuredClone(draft().chapters[0]!),
    placement: DemoChapterPlacement = demoChapterPlacement(draft(), chapterId),
    content = {
      id: createId(),
      projectId: createId(),
      kind: "demo" as const,
      generation: 1,
      revision: 3,
    };
  const current = () => ({
    content,
    draft: draft(),
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    operation: null,
  });
  return { doc, draft, chapterId, map, chapter, placement, content, current };
}
// Independent browser-response fixture keeps parent order and all child containers.
function hidden(f: ReturnType<typeof fixture>) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc));
  doc.transact(() => {
    const root = doc.getMap("draft"),
      map = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(f.chapterId)!;
    const order = root.get("chapterOrder") as Y.Array<string>;
    order.delete(order.toArray().indexOf(f.chapterId), 1);
    map.set("deleted", true);
    for (const id of (map.get("screenOrder") as Y.Array<string>).toArray())
      (root.get("screens") as Y.Map<Y.Map<unknown>>)
        .get(id)!
        .set("deleted", true);
  }, {});
  return doc;
}
function controller(f: ReturnType<typeof fixture>, request: typeof api) {
  return new DraftDemoChapterController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    async () => {},
    () => true,
    async () => {},
    request,
  );
}
test("Captured Chapter deletion freezes full padded labels/Guides and resolves exactly one lost receipt through GET", async () => {
  const f = fixture(),
    copy = hidden(f);
  let posts = 0,
    gets = 0,
    id = "",
    proposal: any;
  const expected = await hash(JSON.stringify(f.chapter));
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`)
      return { ...f.current(), content: { ...f.content, revision: 9 } };
    if (body) {
      posts++;
      proposal = body;
      id = path.split("/").at(-1)!;
      throw Error("Lost");
    }
    gets++;
    expect(path).toBe(
      `/api/contents/${f.content.id}/demo-chapter-operations/${id}?generation=1`,
    );
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation: {
        operationId: id,
        action: "delete",
        chapterId: f.chapterId,
        placement: f.placement,
        chapterDigest: expected,
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = controller(f, request),
    snapshot = structuredClone(f.chapter),
    gap = { ...f.placement };
  const outcome = c.delete(f.chapterId, gap, 3, snapshot);
  snapshot.title = "Hostile";
  requireGuide(snapshot.screens[0]!.overlays[0]!).accessibleText = "Hostile Guide";
  gap.nextChapterId = null;
  try {
    expect(c.view.pending).toBe(true);
    await until(() => c.view.unknown);
    expect(proposal).toEqual({
      generation: 1,
      action: "delete",
      chapterId: f.chapterId,
      chapter: null,
      placement: f.placement,
      expectedRevision: 3,
      sourceOperationId: null,
      expectedOperationId: null,
    });
    await c.check();
    expect((await outcome).action).toBe("delete");
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(f.map.get("deleted")).toBe(true);
    expect((f.map.get("title") as Y.Text).toString()).toBe(f.chapter.title);
    expect(f.draft().chapters).toHaveLength(1);
  } finally {
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
test("Same-revision hidden deletion receipts reject changed Guide payload, missing adoption and malformed exact fields", async () => {
  for (const kind of [
    "guide",
    "visible",
    "extra",
    "gap",
    "source",
    "revision",
    "childVisible",
    "order",
  ] as const) {
    const f = fixture(),
      copy = hidden(f);
    const expected = await hash(JSON.stringify(f.chapter));
    if (kind === "guide") {
      const guide = (
        copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.chapter.screens[0]!.overlays[0]!.id)!;
      copy.transact(() => {
        (guide.get("accessibleText") as Y.Text).insert(0, "Changed ");
      }, {});
    }
    if (kind === "childVisible")
      (copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>)
        .get(f.chapter.screens[0]!.id)!
        .set("deleted", false);
    if (kind === "order") {
      const order = (
        copy.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>
      )
        .get(f.chapterId)!
        .get("screenOrder") as Y.Array<string>;
      const ids = order.toArray();
      order.delete(0, order.length);
      order.insert(0, ids.reverse());
    }
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {
        ...f.current(),
        content: { ...f.content, revision: 4 },
        stateBase64:
          kind === "visible"
            ? f.current().stateBase64
            : Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: {
          operationId: path.split("/").at(-1),
          action: "delete",
          chapterId: f.chapterId,
          placement: {
            ...f.placement,
            ...(kind === "gap" ? { extra: true } : {}),
          },
          chapterDigest: expected,
          sourceOperationId: kind === "source" ? crypto.randomUUID() : null,
          generation: 1,
          revision: kind === "revision" ? 5 : 4,
          ...(kind === "extra" ? { extra: true } : {}),
        },
      };
    }) as typeof api;
    const c = controller(f, request),
      before = Y.encodeStateAsUpdate(f.doc),
      outcome = c
        .delete(f.chapterId, f.placement, 3, f.chapter)
        .catch((e) => e);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally {
      c.destroy();
      await outcome;
      copy.destroy();
      f.doc.destroy();
    }
  }
});
test("Newer and older current views still reject a corrupt immutable deletion digest", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let fenced = false;
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {
        ...f.current(),
        content: { ...f.content, generation, revision: 9 },
        operation: {
          operationId: path.split("/").at(-1),
          action: "delete",
          chapterId: f.chapterId,
          placement: f.placement,
          chapterDigest: "0".repeat(64),
          sourceOperationId: null,
          generation: 1,
          revision: 4,
        },
      };
    }) as typeof api;
    const c = new DraftDemoChapterController(
      f.content.id,
      1,
      f.doc,
      {} as never,
      () => {},
      async () => {},
      () => true,
      async () => {},
      request,
      () => {},
      () => true,
      () => {
        fenced = true;
      },
    );
    const before = Y.encodeStateAsUpdate(f.doc),
      outcome = c
        .delete(f.chapterId, f.placement, 3, f.chapter)
        .catch((e) => e);
    try {
      await until(() => c.view.unknown);
      expect(fenced).toBe(generation === 2);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally {
      c.destroy();
      await outcome;
      f.doc.destroy();
    }
  }
});
test("Fresh deletion review flushes native labels, returns copied full payload/gap/revision and refuses after disposal", async () => {
  const f = fixture();
  let flushed = false,
    hold = false,
    release = () => {};
  const request = (async () => {
    expect(flushed).toBe(true);
    if (hold) await new Promise<void>((r) => (release = r));
    return { ...f.current(), content: { ...f.content, revision: 7 } };
  }) as typeof api;
  const c = new DraftDemoChapterController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    async () => {},
    () => true,
    async () => {
      flushed = true;
    },
    request,
  );
  try {
    const review = await c.reviewDeletion(f.chapterId);
    expect(review.chapter).toEqual(f.chapter);
    expect(review.placement).toEqual(f.placement);
    expect(review.revision).toBe(7);
    review.chapter.screens[0]!.overlays[0]!.title = "Caller";
    expect(f.draft().chapters[0]!.screens[0]!.overlays[0]!.title).not.toBe(
      "Caller",
    );
    hold = true;
    const outcome = c.reviewDeletion(f.chapterId).catch((e) => e);
    await until(() => c.view.pending);
    await new Promise((r) => setTimeout(r, 1));
    c.destroy();
    release();
    expect((await outcome).message).toContain("closed");
  } finally {
    release();
    c.destroy();
    f.doc.destroy();
  }
});
import { spyOn } from "bun:test";
test("Deletion owns serialization before deferred digest and rechecks liveness before POST", async () => {
  const f = fixture();
  let posts = 0,
    release = () => {},
    digestStarted = false,
    allowed = true;
  const original = crypto.subtle.digest.bind(crypto.subtle);
  const spy = spyOn(crypto.subtle, "digest").mockImplementation(
    (...args: Parameters<SubtleCrypto["digest"]>) => {
      digestStarted = true;
      return new Promise<void>((r) => (release = r)).then(() =>
        original(...args),
      );
    },
  );
  const request = (async (_path: string, body?: unknown) => {
      if (body) posts++;
      return f.current();
    }) as typeof api,
    c = new DraftDemoChapterController(
      f.content.id,
      1,
      f.doc,
      {} as never,
      () => {},
      async () => {},
      () => allowed,
      async () => {},
      request,
    );
  const outcome = c
    .delete(f.chapterId, f.placement, 3, f.chapter)
    .catch((e) => e);
  try {
    expect(c.view.pending).toBe(true);
    await until(() => digestStarted);
    await expect(
      c.delete(f.chapterId, f.placement, 3, f.chapter),
    ).rejects.toThrow("Resolve");
    allowed = false;
    release();
    expect((await outcome).message).toContain("room changed");
    expect(posts).toBe(0);
  } finally {
    release();
    spy.mockRestore();
    c.destroy();
    f.doc.destroy();
  }
});
import { ActorDraftUndo } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftDemoChapterActions } from "./draft-demo-chapter-actions";
import { generationOperationView } from "./draft-generation-operation-view";
for (const phase of ["pending", "unknown"] as const)
  test(`Deletion ${phase} generation retirement keeps exactly one GET and rejects old facade history/bytes`, async () => {
    const f = fixture(),
      before = Y.encodeStateAsUpdate(f.doc),
      undo = new ActorDraftUndo(f.doc),
      history = new DraftSessionHistory(undo, () => {});
    let posts = 0,
      gets = 0,
      id = "",
      release = () => {},
      fenced = false;
    const expected = await hash(JSON.stringify(f.chapter));
    const request = (async (path: string, body?: unknown) => {
      if (path === `/api/contents/${f.content.id}`) return f.current();
      if (body) {
        posts++;
        id = path.split("/").at(-1)!;
        await new Promise<void>((r) => (release = r));
        throw Error("Lost");
      }
      gets++;
      expect(path).toBe(
        `/api/contents/${f.content.id}/demo-chapter-operations/${id}?generation=1`,
      );
      return {
        ...f.current(),
        content: { ...f.content, generation: 2, revision: 1 },
        operation: {
          operationId: id,
          action: "delete",
          chapterId: f.chapterId,
          placement: f.placement,
          chapterDigest: expected,
          sourceOperationId: null,
          generation: 1,
          revision: 4,
        },
      };
    }) as typeof api;
    const c = new DraftDemoChapterController(
      f.content.id,
      1,
      f.doc,
      {} as never,
      () => {},
      async () => {
        throw Error("Authority unavailable");
      },
      () => true,
      async () => {},
      request,
      () => {},
      () => !fenced,
      () => {
        fenced = true;
      },
    );
    const room = {
        denied: false,
        stale: false,
        undo,
        history,
        demoChapters: c,
      },
      actions = createDraftDemoChapterActions(() => room),
      outcome = actions
        .deleteDemoChapter(f.chapterId, f.placement, 3, f.chapter)
        .catch((e) => e);
    try {
      await until(() => posts === 1);
      if (phase === "unknown") {
        release();
        await until(() => c.view.unknown);
      }
      const copied = generationOperationView(
        c,
        { pending: false, unknown: false, conflict: false, error: "" },
        true,
      );
      expect(copied[phase]).toBe(true);
      copied.error = "Caller";
      expect(c.view.error).not.toBe("Caller");
      room.stale = true;
      if (phase === "pending") {
        release();
        await until(() => c.view.unknown);
      }
      await actions.checkDemoChapter();
      expect((await outcome).message).toContain("earlier Draft");
      expect(fenced).toBe(true);
      expect(posts).toBe(1);
      expect(gets).toBe(1);
      expect(history.undo).toHaveLength(0);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally {
      release();
      c.destroy();
      await outcome;
      history.destroy();
      undo.destroy();
      f.doc.destroy();
    }
  });
test("Explicit absence rejects old attempt and requires review without automatic resend", async () => {
  const f = fixture();
  let posts = 0,
    gets = 0;
  const request = (async (path: string, body?: unknown) => {
      if (path === `/api/contents/${f.content.id}`) return f.current();
      if (body) {
        posts++;
        throw Error("Lost");
      }
      gets++;
      return f.current();
    }) as typeof api,
    c = controller(f, request),
    outcome = c.delete(f.chapterId, f.placement, 3, f.chapter).catch((e) => e);
  try {
    await until(() => c.view.unknown);
    await c.check();
    expect(await outcome).toBeInstanceOf(Error);
    expect(c.view.conflict).toBe(true);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
  } finally {
    c.destroy();
    await outcome;
    f.doc.destroy();
  }
});
test("Deletion Undo requests restore with copied original source/gap and verifies exact visible retained payload", async () => {
  const f = fixture(),
    copy = hidden(f),
    source = crypto.randomUUID(),
    latest = crypto.randomUUID(),
    expected = await hash(JSON.stringify(f.chapter));
  copy.transact(() => {
    const root = copy.getMap("draft"),
      map = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(f.chapterId)!;
    map.set("deleted", false);
    for (const id of (map.get("screenOrder") as Y.Array<string>).toArray())
      (root.get("screens") as Y.Map<Y.Map<unknown>>)
        .get(id)!
        .set("deleted", false);
    (root.get("chapterOrder") as Y.Array<string>).insert(0, [f.chapterId]);
  }, {});
  let sent: any;
  const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      sent = body;
      return {
        ...f.current(),
        content: { ...f.content, revision: 4 },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          operationId: path.split("/").at(-1),
          action: "restore",
          chapterId: f.chapterId,
          placement: f.placement,
          chapterDigest: expected,
          sourceOperationId: source,
          generation: 1,
          revision: 4,
        },
      };
    }) as typeof api,
    c = controller(f, request);
  const entry = {
    operationId: source,
    action: "delete" as const,
    chapterId: f.chapterId,
    placement: { ...f.placement },
    chapterDigest: expected,
    sourceOperationId: source,
    generation: 1,
    revision: 2,
  };
  const outcome = c.inverse(entry, "undo", latest);
  void outcome.catch(() => {});
  Object.assign(entry, { action: "create" });
  entry.sourceOperationId = crypto.randomUUID();
  entry.placement.nextChapterId = null;
  try {
    await until(() => !c.view.pending);
    expect(c.view.unknown).toBe(false);
    expect((await outcome).action).toBe("restore");
    expect(sent).toEqual({
      generation: 1,
      action: "restore",
      chapterId: f.chapterId,
      chapter: null,
      placement: f.placement,
      expectedRevision: null,
      sourceOperationId: source,
      expectedOperationId: latest,
    });
    expect(f.map.get("deleted")).toBe(false);
    expect(f.draft().chapters[0]).toEqual(f.chapter);
  } finally {
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
import { DraftDemoChapterMoveController } from "./draft-demo-chapter-move-controller";
import { createDraftDemoChapterMoveActions } from "./draft-demo-chapter-move-actions";
test("Deletion facades reject pending/unknown other structural work and expose no network side effects", async () => {
  for (const status of ["pending", "unknown"] as const) {
    const f = fixture(),
      undo = new ActorDraftUndo(f.doc),
      history = new DraftSessionHistory(undo, () => {});
    let requests = 0;
    const request = (async () => {
      requests++;
      throw Error("Unexpected network");
    }) as typeof api;
    const c = controller(f, request),
      moves = new DraftDemoChapterMoveController(
        f.content.id,
        1,
        f.doc,
        {} as never,
        () => {},
        async () => {},
        () => true,
        async () => {},
        request,
      ),
      room = {
        denied: false,
        stale: false,
        undo,
        history,
        demoChapters: c,
        demoChapterMoves: moves,
      },
      actions = createDraftDemoChapterActions(() => room),
      moveActions = createDraftDemoChapterMoveActions(() => room);
    try {
      moves.view[status] = true;
      await expect(
        actions.reviewDemoChapterDeletion(f.chapterId),
      ).rejects.toThrow("Resolve");
      await expect(
        actions.deleteDemoChapter(f.chapterId, f.placement, 3, f.chapter),
      ).rejects.toThrow("Resolve");
      moves.view[status] = false;
      c.view[status] = true;
      await expect(
        moveActions.reviewDemoChapterMove(f.chapterId, f.placement),
      ).rejects.toThrow("Resolve");
      expect(requests).toBe(0);
    } finally {
      c.destroy();
      moves.destroy();
      history.destroy();
      undo.destroy();
      f.doc.destroy();
    }
  }
});
test("Newer confirmed deletion receipt binds reviewed unit without overwriting newer restored Chapter payload", async () => {
  const f = fixture(),
    copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
  const expected = await hash(JSON.stringify(f.chapter));
  const title = (copy.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>)
    .get(f.chapterId)!
    .get("title") as Y.Text;
  copy.transact(() => {
    title.delete(0, title.length);
    title.insert(0, "Newer restored Chapter");
  }, {});
  const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {
        ...f.current(),
        content: { ...f.content, revision: 9 },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          operationId: path.split("/").at(-1),
          action: "delete",
          chapterId: f.chapterId,
          placement: f.placement,
          chapterDigest: expected,
          sourceOperationId: null,
          generation: 1,
          revision: 4,
        },
      };
    }) as typeof api,
    c = controller(f, request);
  try {
    expect(
      (await c.delete(f.chapterId, f.placement, 3, f.chapter)).action,
    ).toBe("delete");
    expect(c.view.unknown).toBe(false);
    expect(f.draft().chapters[0]!.title).toBe("Newer restored Chapter");
    expect(f.draft().chapters[0]!.screens).toHaveLength(2);
  } finally {
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
test("Same-revision Undo deletion rejects restored full unit at an unconfirmed adjacent Chapter gap", async () => {
  const f = fixture(),
    source = crypto.randomUUID(),
    expected = await hash(JSON.stringify(f.chapter)),
    copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
  const order = copy.getMap("draft").get("chapterOrder") as Y.Array<string>;
  copy.transact(() => {
    const ids = order.toArray();
    order.delete(0, order.length);
    order.insert(0, ids.reverse());
    (copy.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>)
      .get(f.chapterId)!
      .set("deleted", false);
  }, {});
  const request = (async (path: string, body?: unknown) =>
      !body
        ? f.current()
        : {
            ...f.current(),
            content: { ...f.content, revision: 4 },
            stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
              "base64",
            ),
            operation: {
              operationId: path.split("/").at(-1),
              action: "restore",
              chapterId: f.chapterId,
              placement: f.placement,
              chapterDigest: expected,
              sourceOperationId: source,
              generation: 1,
              revision: 4,
            },
          }) as typeof api,
    c = controller(f, request),
    before = Y.encodeStateAsUpdate(f.doc);
  const outcome = c
    .inverse(
      {
        operationId: source,
        action: "delete",
        chapterId: f.chapterId,
        placement: f.placement,
        chapterDigest: expected,
        sourceOperationId: source,
        generation: 1,
        revision: 3,
      },
      "undo",
      source,
    )
    .catch((e) => e);
  try {
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally {
    c.destroy();
    await outcome;
    copy.destroy();
    f.doc.destroy();
  }
});
