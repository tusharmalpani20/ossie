import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test, spyOn } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  createDemoGuide,
  removeDemoGuide,
  restoreDemoGuide,
  canonicalInitialDemoGuide,
  type DemoDraft,
  type DemoGuideOperation,
  type DemoGuideInput,
  type DemoGuidePlacement,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoGuideController } from "./draft-demo-guide-controller";
import { demoGuideDigest } from "./draft-demo-guide-result";
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "Original summary", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Captured",
        altText: "Workspace",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft().chapters[0]!.screens[0]!,
    id = createId(),
    content = {
      id: createId(),
      projectId: createId(),
      kind: "demo" as const,
      generation: 1,
      revision: 3,
    },
    gap: DemoGuidePlacement = {
      screenId: screen.id,
      previousGuideId: requireGuide(screen.overlays[0]!).id,
      nextGuideId: null,
    },
    input: DemoGuideInput = {
      title: " Added ",
      accessibleText: " Added target ",
      point: { x: 0.5, y: 0.75 },
      destination: { type: "finish" },
    };
  return {
    doc,
    draft,
    screen,
    id,
    content,
    gap,
    input,
    current() {
      return {
        content,
        draft: draft(),
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
        operation: null,
      };
    },
  };
}
function saved(f: ReturnType<typeof fixture>) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc));
  createDemoGuide(doc, f.id, f.input, f.gap, {});
  return doc;
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  older = () => {},
  authority = async () => {},
  flush = async () => {},
) {
  return new DraftDemoGuideController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    authority,
    () => true,
    flush,
    request,
    () => {},
    () => true,
    older,
  );
}
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
async function receipt(
  f: ReturnType<typeof fixture>,
  id: string,
): Promise<DemoGuideOperation> {
  return {
    operationId: id,
    action: "create",
    guideId: f.id,
    placement: f.gap,
    guideDigest: await demoGuideDigest(
      canonicalInitialDemoGuide(f.id, f.input),
    ),
    sourceOperationId: null,
    generation: 1,
    revision: 4,
  };
}
test("Guide creation freezes full input/gap; one lost acknowledgement resolves by exact UUID GET without resend", async () => {
  const f = fixture(),
    copy = saved(f);
  let sent: any,
    uuid = "",
    posts = 0,
    gets = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${f.content.id}`) return f.current();
    if (body) {
      sent = body;
      uuid = path.split("/").at(-1)!;
      posts++;
      throw Error("Lost saved response");
    }
    gets++;
    expect(path).toBe(
      `/api/contents/${f.content.id}/demo-guide-operations/${uuid}?generation=1`,
    );
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation: await receipt(f, uuid),
    };
  }) as typeof api;
  const c = controller(f, request),
    input = structuredClone(f.input),
    gap = { ...f.gap },
    outcome = c.create(input, gap, 3);
  input.title = "Hostile";
  input.point.x = 0;
  input.destination = { type: "next" };
  gap.previousGuideId = null;
  try {
    expect(c.view.pending).toBe(true);
    await until(() => c.view.unknown);
    expect(sent.guide).toEqual({
      title: "Added",
      accessibleText: "Added target",
      point: { x: 0.5, y: 0.75 },
      destination: { type: "finish" },
    });
    expect(sent.placement).toEqual(f.gap);
    expect((await c.check(), await outcome).guideId).toBe(f.id);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[1]!).body).toBe("");
  } finally {
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
test("Guide receipt shape/source/staticdigest/revision and actual payload/gap/owner/lifecycle must match", async () => {
  for (const kind of [
    "shape",
    "source",
    "digest",
    "revision",
    "payload",
    "gap",
    "owner",
    "lifecycle",
  ] as const) {
    const f = fixture(),
      copy = saved(f);
    const overlays = copy.getMap("draft").get("overlays") as Y.Map<
        Y.Map<unknown>
      >,
      guide = overlays.get(f.id)!;
    if (kind === "payload")
      copy.transact(
        () => (guide.get("body") as Y.Text).insert(0, "Unexpected"),
        {},
      );
    if (kind === "gap") {
      const order = (
        copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
      )
        .get(f.screen.id)!
        .get("overlayOrder") as Y.Array<string>;
      copy.transact(() => {
        order.delete(1, 1);
        order.insert(0, [f.id]);
      }, {});
    }
    if (kind === "owner")
      copy.transact(() => guide.set("screenId", createId()), {});
    if (kind === "lifecycle") removeDemoGuide(copy, f.id, f.gap, {});
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      const r = await receipt(f, path.split("/").at(-1)!);
      return {
        ...f.current(),
        content: { ...f.content, revision: 4 },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          ...r,
          ...(kind === "shape"
            ? { extra: true }
            : kind === "source"
              ? { sourceOperationId: crypto.randomUUID() }
              : kind === "digest"
                ? { guideDigest: "a".repeat(64) }
                : kind === "revision"
                  ? { revision: 5 }
                  : {}),
        },
      };
    }) as typeof api;
    const c = controller(f, request),
      bytes = Y.encodeStateAsUpdate(f.doc),
      outcome = c.create(f.input, f.gap, 3).catch((e) => e);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {
      c.destroy();
      await outcome;
      copy.destroy();
      f.doc.destroy();
    }
  }
});
test("authoritative absence releases unknown without a second POST or automatic creation", async () => {
  const f = fixture();
  let posts = 0,
    gets = 0;
  const request = (async (path: string, body?: unknown) => {
      if (path === `/api/contents/${f.content.id}`) return f.current();
      if (body) {
        posts++;
        throw Error("Lost outcome");
      }
      gets++;
      return f.current();
    }) as typeof api,
    c = controller(f, request),
    outcome = c.create(f.input, f.gap, 3).catch((e) => e);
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
test("newer current state still validates immutable initial Guide digest, allowing subsequent peer body without inferring source from it", async () => {
  for (const corrupt of [false, true]) {
    const f = fixture(),
      copy = saved(f),
      guide = (
        copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.id)!;
    copy.transact(
      () => (guide.get("body") as Y.Text).insert(0, "Peer body"),
      {},
    );
    const request = (async (path: string, body?: unknown) => {
        if (!body) return f.current();
        const r = await receipt(f, path.split("/").at(-1)!);
        return {
          ...f.current(),
          content: { ...f.content, revision: 6 },
          stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
            "base64",
          ),
          operation: {
            ...r,
            ...(corrupt ? { guideDigest: "b".repeat(64) } : {}),
          },
        };
      }) as typeof api,
      c = controller(f, request),
      outcome = c.create(f.input, f.gap, 3).catch((e) => e);
    try {
      if (corrupt) {
        await until(() => c.view.unknown);
        expect(f.draft().chapters[0]!.screens[0]!.overlays).toHaveLength(1);
      } else {
        expect(((await outcome) as DemoGuideOperation).guideId).toBe(f.id);
        expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[1]!).body).toBe(
          "Peer body",
        );
      }
    } finally {
      c.destroy();
      if (corrupt) await outcome;
      copy.destroy();
      f.doc.destroy();
    }
  }
});
test("older generation is synchronously fenced before deferred digest and never resolves into old room history", async () => {
  const f = fixture(),
    r = await receipt(f, crypto.randomUUID());
  let stale = false,
    release!: () => void;
  const original = crypto.subtle.digest.bind(crypto.subtle),
    held = new Promise<void>((resolve) => (release = resolve));
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return {
      ...f.current(),
      content: { ...f.content, generation: 2, revision: 1 },
      operation: { ...r, operationId: path.split("/").at(-1) },
    };
  }) as typeof api;
  const spy = spyOn(crypto.subtle, "digest").mockImplementation(
    async (...args: Parameters<typeof crypto.subtle.digest>) => {
      await held;
      return original(...args);
    },
  );
  const c = controller(f, request, () => {
      stale = true;
    }),
    bytes = Y.encodeStateAsUpdate(f.doc),
    outcome = c.create(f.input, f.gap, 3).catch((e) => e);
  try {
    await until(() => stale);
    expect(c.view.pending).toBe(true);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    release();
    expect(await outcome).toBeInstanceOf(Error);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  } finally {
    release();
    spy.mockRestore();
    c.destroy();
    f.doc.destroy();
  }
});
test("Guide insertion review flushes native edits and returns exact adjacent fresh gap and copied Screen", async () => {
  const f = fixture();
  let flushed = false;
  const request = (async () => {
      expect(flushed).toBe(true);
      return f.current();
    }) as typeof api,
    c = controller(
      f,
      request,
      () => {},
      async () => {},
      async () => {
        flushed = true;
      },
    );
  try {
    const r = await c.review(f.gap);
    expect(r.placement).toEqual(f.gap);
    expect(r.revision).toBe(3);
    expect(r.screen.id).toBe(f.screen.id);
    r.screen.title = "Caller mutation";
    expect(f.screen.title).not.toBe("Caller mutation");
    await expect(c.review({ ...f.gap, previousGuideId: null })).rejects.toThrow(
      "adjacent",
    );
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("Guide inverse freezes original source and gap, and verifies retained hidden payload before applying", async () => {
  const f = fixture();
  createDemoGuide(f.doc, f.id, f.input, f.gap, {});
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
  removeDemoGuide(copy, f.id, f.gap, {});
  let release!: () => void, sent: any;
  const held = new Promise<void>((r) => (release = r)),
    source = crypto.randomUUID(),
    latest = crypto.randomUUID(),
    original = await receipt(f, source);
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    sent = body;
    return {
      ...f.current(),
      content: { ...f.content, revision: 5 },
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation: {
        ...original,
        operationId: path.split("/").at(-1),
        action: "remove",
        sourceOperationId: source,
        revision: 5,
      },
    };
  }) as typeof api;
  const c = controller(
      f,
      request,
      () => {},
      async () => {},
      () => held,
    ),
    entry = { ...original, sourceOperationId: source },
    outcome = c.inverse(entry, "undo", latest);
  entry.sourceOperationId = crypto.randomUUID();
  entry.placement = { ...entry.placement, previousGuideId: null };
  try {
    expect(c.view.pending).toBe(true);
    release();
    expect((await outcome).action).toBe("remove");
    expect(sent.sourceOperationId).toBe(source);
    expect(sent.expectedOperationId).toBe(latest);
    expect(sent.placement).toEqual(f.gap);
    expect(f.draft().chapters[0]!.screens[0]!.overlays).toHaveLength(1);
  } finally {
    release();
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
test("inverse receipts reject altered hidden payload or restored membership in a different gap", async () => {
  for (const kind of ["hiddenPayload", "restoredGap"] as const) {
    const f = fixture();
    createDemoGuide(f.doc, f.id, f.input, f.gap, {});
    if (kind === "restoredGap") removeDemoGuide(f.doc, f.id, f.gap, {});
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    if (kind === "hiddenPayload") {
      removeDemoGuide(copy, f.id, f.gap, {});
      const guide = (
        copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.id)!;
      copy.transact(
        () => (guide.get("body") as Y.Text).insert(0, "Wrong retained payload"),
        {},
      );
    } else {
      restoreDemoGuide(copy, f.id, f.gap, {});
      const order = (
        copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
      )
        .get(f.screen.id)!
        .get("overlayOrder") as Y.Array<string>;
      copy.transact(() => {
        order.delete(1, 1);
        order.insert(0, [f.id]);
      }, {});
    }
    const source = crypto.randomUUID(),
      original = await receipt(f, source);
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {
        ...f.current(),
        content: { ...f.content, revision: 5 },
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          ...original,
          operationId: path.split("/").at(-1),
          action: kind === "hiddenPayload" ? "remove" : "restore",
          sourceOperationId: source,
          revision: 5,
        },
      };
    }) as typeof api;
    const c = controller(f, request),
      bytes = Y.encodeStateAsUpdate(f.doc),
      outcome = c
        .inverse(
          { ...original, sourceOperationId: source },
          kind === "hiddenPayload" ? "undo" : "redo",
          source,
        )
        .catch((e) => e);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {
      c.destroy();
      await outcome;
      copy.destroy();
      f.doc.destroy();
    }
  }
});
