import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  type DemoDraft,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Continue",
        altText: "Workspace",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const guide = requireGuide(draft().chapters[0]!.screens[0]!.overlays[0]!);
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
  return { doc, draft, guide, content, current };
}
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  older = () => {},
  authority = async () => {},
) {
  return new DraftDemoGuideDestinationController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    authority,
    () => true,
    async () => {},
    request,
    () => {},
    () => true,
    older,
  );
}
function changed(f: ReturnType<typeof fixture>) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc));
  const guide = (
    doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
  ).get(f.guide.id)!;
  doc.transact(() => {
    (guide.get("destination") as Y.Map<unknown>).set("type", "next");
  }, {});
  return doc;
}
test("destination change freezes caller fields; lost response recovers with one exact GET and no resend", async () => {
  const f = fixture(),
    saved = changed(f);
  let posts = 0,
    gets = 0,
    id = "",
    sent: any;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`) return f.current();
    if (body) {
      posts++;
      sent = body;
      id = path.split("/").at(-1)!;
      throw Error("Lost success");
    }
    gets++;
    expect(path).toBe(
      `/api/contents/${f.content.id}/demo-guide-destination-operations/${id}?generation=1`,
    );
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(saved)).toString("base64"),
      operation: {
        operationId: id,
        action: "change",
        guideId: f.guide.id,
        before: { type: "finish" },
        after: { type: "next" },
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = controller(f, request),
    before = { type: "finish" as const },
    after = { type: "next" as const };
  const outcome = c.change(f.guide.id, before, after, 3);
  (before as any).type = "next";
  (after as any).type = "finish";
  try {
    expect(c.view.pending).toBe(true);
    await until(() => c.view.unknown);
    expect(sent.before).toEqual({ type: "finish" });
    expect(sent.after).toEqual({ type: "next" });
    await c.check();
    expect((await outcome).guideId).toBe(f.guide.id);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual(
      { type: "next" },
    );
  } finally {
    c.destroy();
    saved.destroy();
    f.doc.destroy();
  }
});
test("inverse reverses original destinations and validates actual saved state without changing point or labels", async () => {
  const f = fixture();
  let sent: any;
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    sent = body;
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      operation: {
        operationId: path.split("/").at(-1),
        action: "undo",
        guideId: f.guide.id,
        before: { type: "next" },
        after: { type: "finish" },
        sourceOperationId: sent.sourceOperationId,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = controller(f, request),
    source = crypto.randomUUID(),
    latest = crypto.randomUUID();
  try {
    const result = await c.inverse(
      {
        operationId: source,
        action: "change",
        guideId: f.guide.id,
        before: { type: "finish" },
        after: { type: "next" },
        sourceOperationId: source,
        generation: 1,
        revision: 2,
      },
      "undo",
      latest,
    );
    expect(result.action).toBe("undo");
    expect(sent.before).toEqual({ type: "next" });
    expect(sent.after).toEqual({ type: "finish" });
    expect(sent.expectedOperationId).toBe(latest);
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).point).toEqual({
      x: 0.25,
      y: 0.75,
    });
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("malformed receipt and wrong actual destination remain unknown without applying state", async () => {
  for (const kind of ["extra", "actual", "revision", "orientation"] as const) {
    const f = fixture();
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {
        ...f.current(),
        content: { ...f.content, revision: 4 },
        operation: {
          operationId: path.split("/").at(-1),
          action: "change",
          guideId: f.guide.id,
          before: { type: "finish" },
          after: { type: kind === "orientation" ? "finish" : "next" },
          sourceOperationId: null,
          generation: 1,
          revision: kind === "revision" ? 5 : 4,
          ...(kind === "extra" ? { extra: true } : {}),
        },
      };
    }) as typeof api;
    const c = controller(f, request),
      bytes = Y.encodeStateAsUpdate(f.doc),
      outcome = c
        .change(f.guide.id, { type: "finish" }, { type: "next" }, 3)
        .catch((e) => e);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {
      c.destroy();
      await outcome;
      f.doc.destroy();
    }
  }
});
test("old generation receipt fences immediately and rejects outcome before facade registration", async () => {
  const f = fixture();
  let stale = false,
    release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return {
      ...f.current(),
      content: { ...f.content, generation: 2, revision: 1 },
      operation: {
        operationId: path.split("/").at(-1),
        action: "change",
        guideId: f.guide.id,
        before: { type: "finish" },
        after: { type: "next" },
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = controller(
      f,
      request,
      () => {
        stale = true;
      },
      () => held,
    ),
    bytes = Y.encodeStateAsUpdate(f.doc),
    outcome = c
      .change(f.guide.id, { type: "finish" }, { type: "next" }, 3)
      .catch((e) => e);
  try {
    await until(() => stale);
    expect(c.view.pending).toBe(true);
    release();
    expect(await outcome).toBeInstanceOf(Error);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  } finally {
    release();
    c.destroy();
    f.doc.destroy();
  }
});
test("authoritative absence releases unknown for explicit fresh review and never resends", async () => {
  const f = fixture();
  let posts = 0,
    gets = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`) return f.current();
    if (body) {
      posts++;
      throw Error("Lost response");
    }
    gets++;
    return f.current();
  }) as typeof api;
  const c = controller(f, request),
    outcome = c
      .change(f.guide.id, { type: "finish" }, { type: "next" }, 3)
      .catch((e) => e);
  try {
    await until(() => c.view.unknown);
    await c.check();
    expect(await outcome).toBeInstanceOf(Error);
    expect(c.view.unknown).toBe(false);
    expect(c.view.conflict).toBe(true);
    await c.check();
    expect(posts).toBe(1);
    expect(gets).toBe(1);
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("newer current state still requires the exact original receipt destination fields", async () => {
  const f = fixture();
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return {
      ...f.current(),
      content: { ...f.content, revision: 6 },
      operation: {
        operationId: path.split("/").at(-1),
        action: "change",
        guideId: f.guide.id,
        before: { type: "finish" },
        after: { type: "finish" },
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = controller(f, request),
    outcome = c
      .change(f.guide.id, { type: "finish" }, { type: "next" }, 3)
      .catch((e) => e);
  try {
    await until(() => c.view.unknown);
    expect(c.view.unknown).toBe(true);
  } finally {
    c.destroy();
    await outcome;
    f.doc.destroy();
  }
});
test("fresh review flushes native edits, returns copies, and never returns after disposal", async () => {
  const f = fixture();
  let flushed = false;
  const request = (async () => {
    expect(flushed).toBe(true);
    return f.current();
  }) as typeof api;
  const c = new DraftDemoGuideDestinationController(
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
    const review = await c.review(f.guide.id);
    expect(review.revision).toBe(3);
    expect(review.before).toEqual({ type: "finish" });
    review.guide.title = "Changed caller";
    expect(f.guide.title).toBe("Continue");
  } finally {
    c.destroy();
    f.doc.destroy();
  }
  const g = fixture();
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r)),
    d = new DraftDemoGuideDestinationController(
      g.content.id,
      1,
      g.doc,
      {} as never,
      () => {},
      async () => {},
      () => true,
      () => held,
      (async () => g.current()) as typeof api,
    );
  const outcome = d.review(g.guide.id).catch((e) => e);
  d.destroy();
  release();
  try {
    expect(await outcome).toBeInstanceOf(Error);
  } finally {
    g.doc.destroy();
  }
});
test("inverse freezes original orientation before an asynchronous native flush", async () => {
  const f = fixture();
  let release!: () => void, sent: any;
  const held = new Promise<void>((r) => (release = r));
  const source = crypto.randomUUID(),
    latest = crypto.randomUUID();
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    sent = body;
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      operation: {
        operationId: path.split("/").at(-1),
        action: "undo",
        guideId: f.guide.id,
        before: { type: "next" },
        after: { type: "finish" },
        sourceOperationId: source,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = new DraftDemoGuideDestinationController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    async () => {},
    () => true,
    () => held,
    request,
  );
  const entry = {
    operationId: source,
    action: "change" as const,
    guideId: f.guide.id,
    before: { type: "finish" as const },
    after: { type: "next" as const },
    sourceOperationId: source,
    generation: 1,
    revision: 2,
  };
  const result = c.inverse(entry, "undo", latest);
  (entry.before as any).type = "next";
  entry.sourceOperationId = crypto.randomUUID();
  entry.action = "redo" as never;
  try {
    expect(c.view.pending).toBe(true);
    release();
    await result;
    expect(sent.before).toEqual({ type: "next" });
    expect(sent.after).toEqual({ type: "finish" });
    expect(sent.sourceOperationId).toBe(source);
    expect(sent.expectedOperationId).toBe(latest);
  } finally {
    release();
    c.destroy();
    f.doc.destroy();
  }
});
