import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildBlankDraft,
  createId,
  createDemoScreen,
  decodeDraft,
  type DemoDraft,
  type DemoScreenPlacement,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoScreenMoveController } from "./draft-demo-screen-move-controller";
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
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "Peer summary").state);
  const chapterId = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft)
    .chapters[0]!.id;
  const ids = [createId(), createId(), createId()];
  ids.forEach((id, i) =>
    createDemoScreen(
      doc,
      id,
      { assetId: createId(), title: `Screen ${i}`, altText: "Original" },
      800,
      600,
      { chapterId, previousScreenId: ids[i - 1] ?? null, nextScreenId: null },
      {},
    ),
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const screen = structuredClone(draft().chapters[0]!.screens[1]!);
  const from: DemoScreenPlacement = {
      chapterId,
      previousScreenId: ids[0]!,
      nextScreenId: ids[2]!,
    },
    to: DemoScreenPlacement = {
      chapterId,
      previousScreenId: null,
      nextScreenId: ids[0]!,
    };
  const content = {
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
  return { doc, ids, screen, from, to, content, current };
}
test("Screen move freezes full payload/gaps/review revision and resolves one lost response via exact GET only", async () => {
  const f = fixture();
  let posts = 0,
    gets = 0,
    operationId = "",
    proposal: any;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`)
      return { ...f.current(), content: { ...f.content, revision: 9 } };
    if (body) {
      posts++;
      proposal = body;
      operationId = path.split("/").at(-1)!;
      throw new Error("lost acknowledgement");
    }
    gets++;
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    const order = (
      copy.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>
    )
      .get(f.from.chapterId)!
      .get("screenOrder") as Y.Array<string>;
    copy.transact(() => {
      order.delete(1, 1);
      order.insert(0, [f.screen.id]);
    });
    const result = {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation: {
        operationId,
        action: "move",
        screenId: f.screen.id,
        from: proposal.from,
        to: proposal.to,
        screenDigest: await hash(JSON.stringify(f.screen)),
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
    copy.destroy();
    return result;
  }) as typeof api;
  const c = new DraftDemoScreenMoveController(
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
  const screen = structuredClone(f.screen),
    from = { ...f.from },
    to = { ...f.to };
  const pending = c.move(screen, from, to, 3);
  screen.title = "Hostile";
  from.previousScreenId = null;
  to.previousScreenId = f.ids[2]!;
  await until(() => c.view.unknown);
  expect(posts).toBe(1);
  expect(proposal.expectedRevision).toBe(3);
  expect(proposal.from).toEqual(f.from);
  expect(proposal.to).toEqual(f.to);
  expect(proposal.screenDigest).toBe(await hash(JSON.stringify(f.screen)));
  await c.check();
  expect((await pending).screenId).toBe(f.screen.id);
  expect(gets).toBe(1);
  expect(posts).toBe(1);
  expect(
    (decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).chapters[0]!
      .screens[0]!.id,
  ).toBe(f.screen.id);
  c.destroy();
  f.doc.destroy();
});
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  older = () => {},
  flush = async () => {},
) {
  return new DraftDemoScreenMoveController(
    f.content.id,
    1,
    f.doc,
    {} as never,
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
async function outcome(
  f: ReturnType<typeof fixture>,
  id: string,
  p: any,
  malformed = "",
  generation = 1,
  revision = 4,
) {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
  const order = (copy.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>)
    .get(f.from.chapterId)!
    .get("screenOrder") as Y.Array<string>;
  if (malformed !== "position")
    copy.transact(() => {
      order.delete(1, 1);
      order.insert(0, [f.screen.id]);
    });
  if (malformed === "payload")
    (
      (copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>)
        .get(f.screen.id)!
        .get("title") as Y.Text
    ).insert(0, "Peer ");
  const op = {
    operationId: id,
    action: p.action,
    screenId: p.screenId,
    from: { ...p.from },
    to: { ...p.to },
    screenDigest: p.screenDigest,
    sourceOperationId: p.sourceOperationId,
    generation: 1,
    revision: 4,
  };
  if (malformed === "digest") op.screenDigest = "0".repeat(64);
  if (malformed === "extra") Object.assign(op, { extra: true });
  if (malformed === "gap") Object.assign(op.to, { extra: true });
  if (malformed === "source") op.sourceOperationId = crypto.randomUUID();
  if (malformed === "orientation") [op.from, op.to] = [op.to, op.from];
  if (malformed === "revision") op.revision = 5;
  const result = {
    ...f.current(),
    content: { ...f.content, generation, revision },
    operation: op,
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
  };
  copy.destroy();
  return result;
}
test("all strict move receipts reject malformed identity/orientation/payload and same-revision wrong actual gap without merge", async () => {
  for (const malformed of [
    "digest",
    "extra",
    "gap",
    "source",
    "orientation",
    "revision",
    "payload",
    "position",
  ]) {
    const f = fixture(),
      before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string, p: any) =>
      p
        ? outcome(f, path.split("/").at(-1)!, p, malformed)
        : f.current()) as typeof api;
    const c = controller(f, request);
    const pending = c.move(f.screen, f.from, f.to, 3).catch((e) => e);
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    c.destroy();
    expect(await pending).toBeInstanceOf(Error);
    f.doc.destroy();
  }
});
test("newer immutable receipt remains strict and old-generation notice fences before retained-payload hashing", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let stale = false;
    const request = (async (path: string, p: any) =>
      p
        ? outcome(f, path.split("/").at(-1)!, p, "digest", generation, 8)
        : f.current()) as typeof api;
    const c = controller(f, request, () => {
      stale = true;
    });
    const pending = c.move(f.screen, f.from, f.to, 3).catch((e) => e);
    await until(() => c.view.unknown);
    expect(stale).toBe(generation !== 1);
    expect(
      (
        decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft
      ).chapters[0]!.screens.map((s) => s.id),
    ).toEqual(f.ids);
    c.destroy();
    await pending;
    f.doc.destroy();
  }
});
test("absence is explicit null only; Check never resends or accepts a missing operation key", async () => {
  for (const missing of [false, true]) {
    const f = fixture();
    let posts = 0,
      gets = 0;
    const request = (async (path: string, p: any) => {
      if (path === `/api/contents/${f.content.id}`) return f.current();
      if (p) {
        posts++;
        throw Error("lost");
      }
      gets++;
      const result: any = f.current();
      if (missing) delete result.operation;
      return result;
    }) as typeof api;
    const c = controller(f, request),
      pending = c.move(f.screen, f.from, f.to, 3).catch((e) => e);
    await until(() => c.view.unknown);
    await c.check();
    expect(c.view.unknown).toBe(missing);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    if (missing) c.destroy();
    expect(await pending).toBeInstanceOf(Error);
    c.destroy();
    f.doc.destroy();
  }
});
test("fresh move review includes unchanged initial gap, full Screen and copied target; disposed review cannot return", async () => {
  const f = fixture();
  let flushes = 0;
  const c = controller(
    f,
    (async () => f.current()) as typeof api,
    () => {},
    async () => {
      flushes++;
    },
  );
  const review = await c.review(f.screen.id, f.from);
  expect(review.from).toEqual(f.from);
  expect(review.to).toEqual(f.from);
  expect(review.screen).toEqual(f.screen);
  expect(flushes).toBe(1);
  review.screen.title = "Hostile";
  expect(f.screen.title).not.toBe("Hostile");
  c.destroy();
  f.doc.destroy();
  const g = fixture();
  let release!: () => void;
  const d = controller(
    g,
    (async () => g.current()) as typeof api,
    () => {},
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const pending = d.review(g.screen.id, g.to).catch((e) => e);
  d.destroy();
  release();
  expect(await pending).toBeInstanceOf(Error);
  g.doc.destroy();
});
test("inverse preserves original forward orientation and source UUID despite caller mutation before flush", async () => {
  const f = fixture();
  let release!: () => void, p: any;
  const c = controller(
    f,
    (async (_path: string, body?: unknown) => {
      if (body) {
        p = body;
        throw Error("lost");
      }
      return f.current();
    }) as typeof api,
    () => {},
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const source = {
    operationId: crypto.randomUUID(),
    action: "move" as const,
    screenId: f.screen.id,
    from: { ...f.from },
    to: { ...f.to },
    screenDigest: await hash(JSON.stringify(f.screen)),
    sourceOperationId: crypto.randomUUID(),
    generation: 1,
    revision: 4,
  };
  const frozen = structuredClone(source),
    latest = crypto.randomUUID();
  const pending = c.inverse(source, "undo", latest).catch((e) => e);
  source.from.chapterId = createId();
  source.screenDigest = "0".repeat(64);
  release();
  await until(() => c.view.unknown);
  expect(p.action).toBe("undo");
  expect(p.from).toEqual(frozen.from);
  expect(p.to).toEqual(frozen.to);
  expect(p.sourceOperationId).toBe(frozen.sourceOperationId);
  expect(p.expectedOperationId).toBe(latest);
  expect(p.screenDigest).toBe(frozen.screenDigest);
  c.destroy();
  await pending;
  f.doc.destroy();
});
test("known older-generation recovery settles old promise without merging while authority read is deferred", async () => {
  const f = fixture(),
    before = Y.encodeStateAsUpdate(f.doc);
  let posts = 0,
    gets = 0,
    id = "",
    p: any,
    stale = false,
    release!: () => void,
    authorityStarted = false;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`) return f.current();
    if (body) {
      posts++;
      id = path.split("/").at(-1)!;
      p = body;
      throw Error("lost");
    }
    gets++;
    return outcome(f, id, p, "", 2, 1);
  }) as typeof api;
  const c = new DraftDemoScreenMoveController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    () => {
      authorityStarted = true;
      return new Promise<void>((r) => {
        release = r;
      });
    },
    () => !stale,
    async () => {},
    request,
    () => {},
    () => !stale,
    () => {
      stale = true;
    },
  );
  const pending = c.move(f.screen, f.from, f.to, 3).catch((e) => e);
  await until(() => c.view.unknown);
  const checking = c.check();
  await until(() => authorityStarted);
  expect(stale).toBe(true);
  expect(c.view.pending).toBe(true);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  release();
  await checking;
  expect(await pending).toBeInstanceOf(Error);
  expect(c.view.unknown).toBe(false);
  expect(c.view.error).toContain("earlier Draft");
  expect(posts).toBe(1);
  expect(gets).toBe(1);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  c.destroy();
  f.doc.destroy();
});
