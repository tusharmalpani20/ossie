import { requireScreenshot } from "./test-demo-screenshot";
import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  createId,
  createDemoScreen,
  removeDemoScreen,
  restoreDemoScreen,
  decodeDraft,
  canonicalInitialDemoScreen,
  initialDemoCard,
  createDemoCardNative,
  type DemoCardInput,
  type DemoDraft,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
async function hash(value: string) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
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
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const gap = {
      chapterId: draft.chapters[0]!.id,
      previousScreenId: null,
      nextScreenId: null,
    },
    screenId = createId(),
    input = {
      assetId: createId(),
      title: "  Library Screen  ",
      altText: "  Original image  ",
    },
    dimensions = { width: 800, height: 600 };
  const content = {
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
  async function saved(
    uuid: string,
    malformed = "",
    generation = 1,
    revision = 4,
  ) {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    try {
      createDemoScreen(copy, screenId, input, 800, 600, gap, {});
      const operation = {
        operationId: uuid,
        action: "create" as const,
        screenId,
        placement: { ...gap },
        screenDigest: await hash(
          canonicalInitialDemoScreen(screenId, input, 800, 600),
        ),
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      };
      if (malformed === "digest") operation.screenDigest = "0".repeat(64);
      if (malformed === "extra") Object.assign(operation, { extra: true });
      if (malformed === "gap")
        Object.assign(operation.placement, { extra: true });
      if (malformed === "revision") operation.revision = 5;
      if (malformed === "source")
        operation.sourceOperationId = crypto.randomUUID() as never;
      if (malformed === "position")
        createDemoScreen(
          copy,
          createId(),
          {
            assetId: createId(),
            title: "Unrelated Screen",
            altText: "Another image",
          },
          800,
          600,
          { ...gap, previousScreenId: screenId },
          {},
        );
      if (malformed === "payload") {
        const map = (
          copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
        ).get(screenId)!;
        map.set("width", 801);
      }
      return {
        ...current(),
        content: { ...content, generation, revision },
        draft: decodeDraft(Y.encodeStateAsUpdate(copy)),
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation,
      };
    } finally {
      copy.destroy();
    }
  }
  return { doc, gap, screenId, input, dimensions, content, current, saved };
}
function controller(
  f: Pick<ReturnType<typeof fixture>, "content" | "doc">,
  request: typeof api,
  older = () => {},
  flush = async () => {},
) {
  return new DraftDemoScreenController(
    f.content.id,
    1,
    f.doc,
    { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider,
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
test("Screen insertion freezes Library input/dimensions/revision and checks lost commit by exact GET only", async () => {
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
          screenId: null,
          screen: {
            assetId: f.input.assetId,
            title: "Library Screen",
            altText: "Original image",
          },
          placement: f.gap,
          expectedRevision: 3,
          sourceOperationId: null,
          expectedOperationId: null,
        });
        throw new ApiError("Lost response");
      }
      gets++;
      expect(path).toBe(
        `/api/contents/${f.content.id}/demo-screen-operations/${uuid}?generation=1`,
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
    dimensions = { ...f.dimensions };
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(input, f.gap, 3, dimensions);
    input.title = "Caller mutation";
    dimensions.width = 1;
    release();
    await until(() => c.view.unknown);
    await c.check();
    expect((await pending).screenId).toBe(f.screenId);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(
      requireScreenshot((decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).chapters[0]!.screens[0]!).width,
    ).toBe(800);
  } finally {
    c.destroy();
    await pending?.catch(() => {});
    f.doc.destroy();
  }
});
test("Screen malformed immutable/static or same-revision payload stays unknown without bytes merge", async () => {
  for (const bad of [
    "digest",
    "extra",
    "gap",
    "revision",
    "source",
    "payload",
    "position",
  ]) {
    const f = fixture(),
      before = Y.encodeStateAsUpdate(f.doc);
    const c = controller(f, (async (path: string) =>
      path.endsWith(f.content.id)
        ? f.current()
        : f.saved(path.split("/").at(-1)!, bad)) as typeof api);
    let pending: Promise<any> | undefined;
    try {
      pending = c
        .create(f.input, f.gap, 3, f.dimensions)
        .catch((e: Error) => e);
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally {
      c.destroy();
      await pending;
      f.doc.destroy();
    }
  }
});
test("Screen absence ends immutable attempt and never automatically resends", async () => {
  const f = fixture();
  let posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) {
      posts++;
      throw new ApiError("Lost");
    }
    return f.current();
  }) as typeof api);
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(f.input, f.gap, 3, f.dimensions).catch((e: Error) => e);
    await until(() => c.view.unknown);
    await c.check();
    expect(await pending).toBeInstanceOf(Error);
    expect(c.view).toMatchObject({ unknown: false, conflict: true });
    expect(posts).toBe(1);
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});

test("Screen review flushes and validates explicit adjacent gap; disposed review cannot return Draft", async () => {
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
      c.review({ ...f.gap, previousScreenId: createId() }),
    ).rejects.toThrow("position changed");
  } finally {
    c.destroy();
    f.doc.destroy();
  }
  const other = fixture();
  let release = () => {};
  const closed = controller(
    other,
    (async () => other.current()) as typeof api,
    undefined,
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const pending = closed.review(other.gap);
  closed.destroy();
  release();
  await expect(pending).rejects.toThrow("closed");
  other.doc.destroy();
});
test("Screen recovery validates immutable digest even for newer current state", async () => {
  const f = fixture(),
    before = Y.encodeStateAsUpdate(f.doc);
  const c = controller(f, (async (path: string) =>
    path.endsWith(f.content.id)
      ? f.current()
      : f.saved(path.split("/").at(-1)!, "digest", 1, 9)) as typeof api);
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(f.input, f.gap, 3, f.dimensions).catch((e: Error) => e);
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});
test("Screen current generation room becoming stale during status cannot settle inverse into history", async () => {
  const f = fixture();
  let current = true;
  const c = new DraftDemoScreenController(
    f.content.id,
    1,
    f.doc,
    {} as HocuspocusProvider,
    () => {},
    async () => {},
    () => true,
    async () => {},
    (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      current = false;
      return f.saved(path.split("/").at(-1)!);
    }) as typeof api,
    () => {},
    () => current,
  );
  try {
    await expect(c.create(f.input, f.gap, 3, f.dimensions)).rejects.toThrow(
      "no longer current",
    );
    expect(
      (decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).chapters[0]!
        .screens,
    ).toHaveLength(0);
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});

test("Screen insertion inverse freezes source/digest and validates retained hidden payload", async () => {
  const f = fixture();
  createDemoScreen(f.doc, f.screenId, f.input, 800, 600, f.gap, {});
  const source = crypto.randomUUID(),
    screenDigest = await hash(
      canonicalInitialDemoScreen(f.screenId, f.input, 800, 600),
    );
  const entry = {
    operationId: source,
    action: "create" as const,
    screenId: f.screenId,
    placement: { ...f.gap },
    screenDigest,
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
        screenId: f.screenId,
        screen: null,
        placement: f.gap,
        expectedRevision: null,
        sourceOperationId: source,
        expectedOperationId: source,
      });
      const copy = new Y.Doc();
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
      try {
        removeDemoScreen(copy, f.screenId, f.gap, {});
        return {
          ...f.current(),
          content: { ...f.content, revision: 4 },
          stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
            "base64",
          ),
          operation: {
            ...entry,
            operationId: path.split("/").at(-1)!,
            action: "remove",
            screenDigest,
            placement: f.gap,
            sourceOperationId: source,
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
    entry.screenDigest = "0".repeat(64);
    entry.placement.chapterId = createId();
    release();
    expect((await pending).action).toBe("remove");
    expect(
      (decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).chapters[0]!
        .screens,
    ).toHaveLength(0);
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("Screen Redo cannot confirm correct payload restored in another actual gap", async () => {
  const f = fixture();
  createDemoScreen(f.doc, f.screenId, f.input, 800, 600, f.gap, {});
  removeDemoScreen(f.doc, f.screenId, f.gap, {});
  const source = crypto.randomUUID(),
    screenDigest = await hash(
      canonicalInitialDemoScreen(f.screenId, f.input, 800, 600),
    );
  const entry = {
    operationId: source,
    action: "create" as const,
    screenId: f.screenId,
    placement: f.gap,
    screenDigest,
    sourceOperationId: source,
    generation: 1,
    revision: 2,
  };
  const c = controller(f, (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    try {
      const other = createId();
      createDemoScreen(
        copy,
        other,
        { assetId: createId(), title: "Other", altText: "Other image" },
        800,
        600,
        f.gap,
        {},
      );
      restoreDemoScreen(
        copy,
        f.screenId,
        { ...f.gap, previousScreenId: other },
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
  const before = Y.encodeStateAsUpdate(f.doc);
  let pending: Promise<any> | undefined;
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

test("missing Screen status operation is malformed uncertainty rather than authoritative absence", async () => {
  const f = fixture();
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) throw new ApiError("Lost response");
    const value = { ...f.current() } as any;
    delete value.operation;
    return value;
  }) as typeof api);
  let pending: Promise<any> | undefined;
  try {
    pending = c.create(f.input, f.gap, 3, f.dimensions).catch((e: Error) => e);
    await until(() => c.view.unknown);
    await c.check();
    expect(c.view).toMatchObject({ unknown: true, conflict: false });
  } finally {
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});


function cardFixture() {
  const f = fixture(), actionId = createId();
  const input: DemoCardInput = {
    cardKind: "welcome", title: "  Welcome to research  ",
    body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Review the sources.", marks: [{ type: "bold" }] }] }] },
    action: { title: "  Begin  ", accessibleText: "Begin research", style: "primary", destination: { type: "next" } },
  };
  const initial = structuredClone(input);
  async function saved(uuid: string, malformed = "", newer = false) {
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
      const card = initialDemoCard(f.screenId, actionId, initial), native = createDemoCardNative(card), root = copy.getMap("draft");
      (root.get("screens") as Y.Map<unknown>).set(card.id, native.screen);
      (root.get("overlays") as Y.Map<unknown>).set(actionId, native.action);
      const chapter = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(f.gap.chapterId)!;
      (chapter.get("screenOrder") as Y.Array<string>).push([card.id]);
      const operation = { operationId: uuid, action: "create" as const, screenId: card.id,
        placement: { ...f.gap }, screenDigest: await hash(JSON.stringify(card)),
        sourceOperationId: null, generation: 1, revision: 4,
        cardSource: { cardKind: initial.cardKind, actionId },
      };
      if (malformed === "kind") operation.cardSource.cardKind = "finish";
      if (malformed === "action") operation.cardSource.actionId = f.gap.chapterId;
      if (malformed === "extra") Object.assign(operation.cardSource, { ignored: true });
      if (malformed === "body") (native.screen.get("title") as Y.Text).insert(0, "Changed ");
      if (malformed === "newer-kind") {
        native.screen.set("cardKind", "finish");
        native.action.set("destination", new Y.Map([["type", "finish"]]));
      }
      if (newer) (native.screen.get("title") as Y.Text).insert(0, "Peer edit ");
      return { ...f.current(), content: { ...f.content, revision: newer ? 5 : 4 },
        draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation };
    } finally { copy.destroy(); }
  }
  return { ...f, input, initial, actionId, saved };
}

test("card insertion freezes literal body/action and recovers lost response using one exact GET", async () => {
  const f = cardFixture(); let posts = 0, gets = 0, uuid = "", release = () => {};
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; uuid = path.split("/").at(-1)!;
      expect(body).toMatchObject({ action: "create", screen: f.initial, expectedRevision: 3 });
      expect(body).not.toHaveProperty("dimensions"); throw new ApiError("Lost response"); }
    gets++; expect(path).toBe(`/api/contents/${f.content.id}/demo-screen-operations/${uuid}?generation=1`);
    return f.saved(uuid);
  }) as typeof api, () => {}, () => new Promise<void>(resolve => { release = resolve; }));
  let pending: ReturnType<typeof c.createCard> | undefined;
  try {
    pending = c.createCard(f.input, f.gap, 3);
    f.input.title = "Caller changed"; f.input.action.title = "Changed action"; f.input.body.content = [];
    release(); await until(() => c.view.unknown); await c.check();
    const operation = await pending;
    expect(posts).toBe(1); expect(gets).toBe(1); expect(operation.cardSource).toEqual({ cardKind: "welcome", actionId: f.actionId });
    const saved = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (saved.kind !== "demo") throw Error("Expected Demo");
    expect(saved.chapters[0]!.screens[0]).toEqual(initialDemoCard(f.screenId, f.actionId, f.initial));
    expect(saved.chapters[0]!.screens[0]).not.toHaveProperty("assetId");
  } finally { c.destroy(); if (pending) await pending.catch(() => {}); f.doc.destroy(); }
});

test.each(["kind", "action", "extra", "body"])("card receipt rejects %s corruption without merge or blind resend", async malformed => {
  const f = cardFixture(), before = Y.encodeStateAsUpdate(f.doc); let posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; return f.saved(path.split("/").at(-1)!, malformed); }
    return f.saved(path.split("/").at(-1)!.split("?")[0]!, malformed);
  }) as typeof api);
  const pending = c.createCard(f.input, f.gap, 3).catch(reason => reason);
  try { await until(() => c.view.unknown); await c.check(); expect(posts).toBe(1); expect(c.view.unknown).toBe(true); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
  finally { c.destroy(); await pending; f.doc.destroy(); }
});

test("newer card recovery verifies original kind/action/digest while preserving peer-edited payload", async () => {
  const f = cardFixture(); let uuid = "", posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; uuid = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
    return f.saved(uuid, "", true);
  }) as typeof api);
  const pending = c.createCard(f.input, f.gap, 3);
  try { await until(() => c.view.unknown); await c.check(); expect((await pending).cardSource?.actionId).toBe(f.actionId); expect(posts).toBe(1);
    const saved = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (saved.kind !== "demo") throw Error("Expected Demo"); expect(saved.chapters[0]!.screens[0]!.title).toBe(`Peer edit ${f.initial.title}`); }
  finally { c.destroy(); await pending.catch(() => {}); f.doc.destroy(); }
});

test("newer recovery refuses a current card with rewritten kind despite a correct original receipt", async () => {
  const f = cardFixture(), before = Y.encodeStateAsUpdate(f.doc); let uuid = "";
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { uuid = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
    return f.saved(uuid, "newer-kind", true);
  }) as typeof api);
  const pending = c.createCard(f.input, f.gap, 3).catch(reason => reason);
  try { await until(() => c.view.unknown); await c.check(); expect(c.view.error).toContain("recovered card identity"); expect(c.view.unknown).toBe(true); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
  finally { c.destroy(); await pending; f.doc.destroy(); }
});

test("card insertion refuses changed revision or adjacent gap before sending", async () => {
  for (const changed of ["revision", "gap"] as const) {
    const f = cardFixture(); let posts = 0;
    const c = controller(f, (async (_path: string, body?: unknown) => {
      if (body) { posts++; throw Error("Must not send"); }
      return { ...f.current(), content: { ...f.content, revision: changed === "revision" ? 4 : 3 } };
    }) as typeof api);
    try { const gap = changed === "gap" ? { ...f.gap, previousScreenId: createId() } : f.gap;
      await expect(c.createCard(f.input, gap, 3)).rejects.toThrow("changed"); expect(posts).toBe(0); }
    finally { c.destroy(); f.doc.destroy(); }
  }
});
