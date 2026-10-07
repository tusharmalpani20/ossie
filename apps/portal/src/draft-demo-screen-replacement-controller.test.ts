import { requireScreenshot } from "./test-demo-screenshot";
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft,
  createId,
  createDemoScreen,
  createDemoGuide,
  deleteDemoGuide,
  replaceDemoScreenImage,
  restoreDemoScreenImage,
  type DemoDraft,
  type DemoScreen,
  type DemoScreenReplacementProposal,
  type DemoScreenReplacementOperation,
} from "@ossie/shared";
import { materializeDraft } from "../../../packages/shared/src/draft-validation";
import { api, ApiError } from "./api";
import { DraftDemoScreenReplacementController } from "./draft-demo-screen-replacement-controller";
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
  const doc = new Y.Doc({ gc: false });
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "Summary").state);
  const chapter = (materializeDraft(doc) as DemoDraft).chapters[0]!.id,
    screenId = createId(),
    assetId = createId();
  createDemoScreen(
    doc,
    screenId,
    { assetId: createId(), title: "Source", altText: "Original" },
    800,
    600,
    { chapterId: chapter, previousScreenId: null, nextScreenId: null },
    {},
  );
  const guideId = createId(),
    hiddenId = createId();
  const input = {
    title: "Guide",
    accessibleText: "Continue",
    point: { x: 0.25, y: 0.67 },
    destination: { type: "next" as const },
  };
  createDemoGuide(
    doc,
    guideId,
    input,
    { screenId, previousGuideId: null, nextGuideId: null },
    {},
  );
  createDemoGuide(
    doc,
    hiddenId,
    { ...input, title: "Hidden" },
    { screenId, previousGuideId: guideId, nextGuideId: null },
    {},
  );
  deleteDemoGuide(
    doc,
    hiddenId,
    { screenId, previousGuideId: guideId, nextGuideId: null },
    {},
  );
  const guides = doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
  (guides.get(guideId)!.get("body") as Y.Text).insert(0, "  literal body  ");
  guides.get(guideId)!.set("bubblePlacement", "left");
  guides.get(guideId)!.set("pointerVisible", false);
  const content = {
    id: createId(),
    projectId: createId(),
    kind: "demo" as const,
    generation: 1,
    revision: 3,
  };
  const current = () => ({
    content: { ...content },
    draft: materializeDraft(doc),
  });
  const source = () =>
    structuredClone(
      requireScreenshot((materializeDraft(doc) as DemoDraft).chapters[0]!.screens[0]!),
    );
  const replacement = { assetId, altText: "Portrait", keepGuides: false },
    dimensions = { width: 360, height: 640 };
  async function saved(
    id: string,
    proposal: DemoScreenReplacementProposal,
    mutate?: (copy: Y.Doc, operation: DemoScreenReplacementOperation) => void,
  ) {
    const copy = new Y.Doc({ gc: false });
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    const before = source();
    const after =
      proposal.action === "replace"
        ? replaceDemoScreenImage(
            copy,
            screenId,
            before,
            { ...proposal.replacement!, ...dimensions, fit: "contain" },
            {},
          ).after
        : restoreDemoScreenImage(
            copy,
            screenId,
            before,
            proposal.action === "undo" ? original! : changed!,
            {},
          ).after;
    const operation: DemoScreenReplacementOperation = {
      operationId: id,
      action: proposal.action,
      screenId,
      beforeDigest: await hash(before),
      afterDigest: await hash(after),
      sourceOperationId: proposal.sourceOperationId,
      generation: 1,
      revision: content.revision + 1,
      history: proposal.action === "replace" ? { before, after } : null,
    };
    if (proposal.action === "replace") {
      original = before;
      changed = after;
    }
    mutate?.(copy, operation);
    const result = {
      content: { ...content, revision: operation.revision },
      draft: materializeDraft(copy),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation,
    };
    copy.destroy();
    return result;
  }
  let original: DemoScreen | null = null,
    changed: DemoScreen | null = null;
  return {
    doc,
    screenId,
    guideId,
    hiddenId,
    content,
    current,
    source,
    replacement,
    dimensions,
    saved,
  };
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  options: {
    authority?: () => Promise<void>;
    older?: () => void;
    denied?: () => void;
    room?: () => boolean;
  } = {},
) {
  return new DraftDemoScreenReplacementController(
    f.content.id,
    1,
    f.doc,
    {} as HocuspocusProvider,
    () => {},
    options.authority ?? (async () => {}),
    () => true,
    async () => {},
    request,
    options.denied ?? (() => {}),
    options.room ?? (() => true),
    options.older ?? (() => {}),
  );
}
test("fresh replacement review confirms authority and the exact native source", async () => {
  const f = fixture(),
    calls: string[] = [];
  const c = controller(
    f,
    (async () => {
      calls.push("read");
      return f.current();
    }) as typeof api,
    {
      authority: async () => {
        calls.push("authority");
      },
    },
  );
  const review = await c.review(f.screenId);
  expect(calls).toEqual(["authority", "read"]);
  expect(review.screen).toEqual(f.source());
  expect(review.revision).toBe(3);
  c.destroy();
  f.doc.destroy();
});
test("review refuses a stale projection rather than freezing mismatched native source", async () => {
  const f = fixture(),
    value = f.current();
  requireScreenshot((value.draft as DemoDraft).chapters[0]!.screens[0]!).width = 999;
  const c = controller(f, (async () => value) as typeof api);
  await expect(c.review(f.screenId)).rejects.toThrow("changed");
  c.destroy();
  f.doc.destroy();
});

test("replacement retains native Guide payloads and previously hidden children; Undo restores the same IDs", async () => {
  const f = fixture(),
    root = f.doc.getMap("draft"),
    maps = root.get("overlays") as Y.Map<Y.Map<unknown>>,
    guide = maps.get(f.guideId)!,
    hidden = maps.get(f.hiddenId)!;
  // A captured Guide has no managed flags; only explicit removal adopts ownership.
  guide.delete("screenId");
  guide.delete("deleted");
  const body = guide.get("body"),
    point = guide.get("point"),
    before = f.source();
  let posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    posts++;
    return f.saved(
      path.split("/").at(-1)!,
      body as DemoScreenReplacementProposal,
    );
  }) as typeof api);
  const operation = await c.replace(
    f.screenId,
    before,
    f.replacement,
    3,
    f.dimensions,
  );
  expect(operation.history!.before).toEqual(before);
  expect(f.source().overlays).toHaveLength(0);
  expect(guide.get("body")).toBe(body);
  expect(guide.get("point")).toBe(point);
  expect(guide.get("deleted")).toBe(true);
  expect(guide.get("screenId")).toBe(f.screenId);
  expect(hidden.get("deleted")).toBe(true);
  f.content.revision = 4;
  const inverse = await c.inverse(
    {
      screenId: f.screenId,
      sourceOperationId: operation.operationId,
      before: operation.history!.before,
      after: operation.history!.after,
    },
    "undo",
    operation.operationId,
  );
  expect(inverse.beforeDigest).toBe(operation.afterDigest);
  expect(inverse.afterDigest).toBe(operation.beforeDigest);
  expect(f.source()).toEqual(before);
  expect(maps.get(f.guideId)).toBe(guide);
  expect(hidden.get("deleted")).toBe(true);
  expect(posts).toBe(2);
  c.destroy();
  f.doc.destroy();
});

test("keep retains literal normalized points and source containers across aspect ratios", async () => {
  const f = fixture(),
    before = f.source();
  const c = controller(f, (async (path: string, body?: unknown) =>
    body
      ? f.saved(path.split("/").at(-1)!, body as DemoScreenReplacementProposal)
      : f.current()) as typeof api);
  await c.replace(
    f.screenId,
    before,
    { ...f.replacement, keepGuides: true },
    3,
    f.dimensions,
  );
  expect(f.source().overlays).toEqual(before.overlays);
  expect(f.source().width).toBe(360);
  expect(f.source().height).toBe(640);
  c.destroy();
  f.doc.destroy();
});

for (const forged of [
  "extra",
  "history",
  "beforeDigest",
  "source",
  "projection",
  "guide-native",
  "hidden-native",
  "alt-native",
  "order-native",
  "crop-tombstone",
] as const) {
  test(`a successful but forged ${forged} result remains unknown and merges no state`, async () => {
    const f = fixture(),
      before = f.source(),
      baseline = Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString("hex");
    let post = 0;
    const c = controller(f, (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      post++;
      const result = await f.saved(
        path.split("/").at(-1)!,
        body as DemoScreenReplacementProposal,
        (copy, operation) => {
          const root = copy.getMap("draft"),
            guides = root.get("overlays") as Y.Map<Y.Map<unknown>>,
            screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(
              f.screenId,
            )!;
          if (forged === "extra") Object.assign(operation, { extra: true });
          if (forged === "history")
            requireGuide(operation.history!.before.overlays[0]!).body = "trimmed";
          if (forged === "beforeDigest")
            operation.beforeDigest = "0".repeat(64);
          if (forged === "source")
            operation.sourceOperationId = crypto.randomUUID();
          if (forged === "guide-native") {
            const guide = guides.get(f.guideId)!,
              point = guide.get("point") as Y.Map<number>;
            guide.set("point", new Y.Map(Object.entries(point.toJSON())));
          }
          if (forged === "hidden-native") {
            const guide = guides.get(f.hiddenId)!,
              body = guide.get("body") as Y.Text;
            guide.set("body", new Y.Text(body.toString()));
          }
          if (forged === "alt-native")
            screen.set("altText", new Y.Text("Portrait"));
          if (forged === "order-native")
            screen.set("overlayOrder", new Y.Array<string>());
          if (forged === "crop-tombstone") {
            screen.set("crop", {
              x: 0.125,
              y: 0.125,
              width: 0.75,
              height: 0.75,
            });
            screen.delete("crop");
          }
        },
      );
      if (forged === "projection")
        requireScreenshot((result.draft as DemoDraft).chapters[0]!.screens[0]!).width = 800;
      return result;
    }) as typeof api);
    const promise = c
      .replace(f.screenId, before, f.replacement, 3, f.dimensions)
      .catch((error) => error);
    await until(() => c.view.unknown);
    expect(c.view.pending).toBe(false);
    expect(post).toBe(1);
    expect(Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString("hex")).toBe(
      baseline,
    );
    c.dismissError();
    expect(c.view.unknown).toBe(true);
    c.destroy();
    expect((await promise).message).toContain("closed");
    f.doc.destroy();
  });
}

test("unknown Check uses the original UUID GET once, never resends, and accepts frozen receipt with newer current Draft", async () => {
  const f = fixture(),
    before = f.source();
  let saved: Awaited<ReturnType<typeof f.saved>> | undefined,
    posts = 0,
    checks = 0,
    uuid = "",
    authorities = 0;
  const c = controller(
    f,
    (async (path: string, body?: unknown) => {
      if (body) {
        posts++;
        uuid = path.split("/").at(-1)!;
        saved = await f.saved(uuid, body as DemoScreenReplacementProposal);
        throw new ApiError("response lost");
      }
      if (!path.includes("demo-screen-replacement-operations"))
        return f.current();
      checks++;
      expect(path).toContain(`${uuid}?generation=1`);
      const value = structuredClone(saved!),
        copy = new Y.Doc({ gc: false });
      Y.applyUpdate(copy, Buffer.from(value.stateBase64, "base64"));
      const root = copy.getMap("draft"),
        summary = root.get("summary") as Y.Text;
      summary.insert(summary.length, " peer edit");
      value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
        "base64",
      );
      value.draft = materializeDraft(copy);
      value.content.revision = 5;
      copy.destroy();
      return value;
    }) as typeof api,
    {
      authority: async () => {
        authorities++;
      },
    },
  );
  const promise = c.replace(f.screenId, before, f.replacement, 3, f.dimensions);
  await until(() => c.view.unknown);
  expect(posts).toBe(1);
  await c.check();
  const op = await promise;
  expect(op.history!.before).toEqual(before);
  expect(f.source()).toEqual(op.history!.after);
  expect((materializeDraft(f.doc) as DemoDraft).summary).toContain("peer edit");
  expect(checks).toBe(1);
  expect(posts).toBe(1);
  expect(authorities).toBe(3);
  c.destroy();
  f.doc.destroy();
});

test("confirmed absence requires another explicit fresh review and keeps native state unchanged", async () => {
  const f = fixture(),
    baseline = Y.encodeStateAsUpdate(f.doc);
  let posts = 0,
    checks = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (body) {
      posts++;
      throw new ApiError("lost");
    }
    if (!path.includes("demo-screen-replacement-operations"))
      return f.current();
    checks++;
    return {
      ...f.current(),
      stateBase64: Buffer.from(baseline).toString("base64"),
      operation: null,
    };
  }) as typeof api);
  const promise = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => c.view.unknown);
  await c.check();
  expect((await promise).message).toContain("no saved receipt");
  expect(c.view.conflict).toBe(true);
  expect(c.view.unknown).toBe(false);
  expect(posts).toBe(1);
  expect(checks).toBe(1);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  c.destroy();
  f.doc.destroy();
});

test("earlier-generation exact receipt confirms history privately without merging or resolving operation", async () => {
  const f = fixture(),
    baseline = Y.encodeStateAsUpdate(f.doc);
  let saved: Awaited<ReturnType<typeof f.saved>> | undefined,
    older = 0;
  const c = controller(
    f,
    (async (path: string, body?: unknown) => {
      if (body) {
        saved = await f.saved(
          path.split("/").at(-1)!,
          body as DemoScreenReplacementProposal,
        );
        throw new ApiError("lost");
      }
      if (!path.includes("demo-screen-replacement-operations"))
        return f.current();
      return {
        ...saved!,
        content: { ...saved!.content, generation: 2, revision: 1 },
      };
    }) as typeof api,
    {
      older: () => {
        older++;
      },
    },
  );
  const promise = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => c.view.unknown);
  await c.check();
  expect((await promise).message).toContain("earlier Draft");
  expect(older).toBe(1);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  expect(c.view.unknown).toBe(false);
  c.destroy();
  f.doc.destroy();
});

test("dispose while POST is in flight clears the attempt and late success cannot merge", async () => {
  const f = fixture(),
    baseline = Y.encodeStateAsUpdate(f.doc);
  let finish: ((value: unknown) => void) | undefined,
    saved: Awaited<ReturnType<typeof f.saved>> | undefined;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    saved = await f.saved(
      path.split("/").at(-1)!,
      body as DemoScreenReplacementProposal,
    );
    return new Promise<unknown>((resolve) => {
      finish = resolve;
    });
  }) as typeof api);
  const promise = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => !!finish);
  c.destroy();
  expect((await promise).message).toContain("closed");
  finish!(saved);
  await new Promise((r) => setTimeout(r, 1));
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  expect(c.view.unknown).toBe(false);
  f.doc.destroy();
});

test("Check authorizes before recovery and session denial clears private attempt", async () => {
  const f = fixture();
  let denied = 0,
    checks = 0,
    authorities = 0;
  const c = controller(
    f,
    (async (path: string, body?: unknown) => {
      if (body) throw new ApiError("lost");
      if (path.includes("demo-screen-replacement-operations")) checks++;
      return f.current();
    }) as typeof api,
    {
      authority: async () => {
        authorities++;
        if (authorities === 3) throw new ApiError("expired", 401);
      },
      denied: () => {
        denied++;
      },
    },
  );
  const promise = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => c.view.unknown);
  await c.check();
  expect((await promise).message).toBe("expired");
  expect(denied).toBe(1);
  expect(checks).toBe(0);
  expect(c.view.unknown).toBe(false);
  c.destroy();
  f.doc.destroy();
});

test("disposal rejects an outstanding source read immediately, before its network response", async () => {
  const f = fixture();
  let finish: ((value: unknown) => void) | undefined;
  const c = controller(
    f,
    (async () =>
      new Promise<unknown>((resolve) => {
        finish = resolve;
      })) as typeof api,
  );
  const promise = c.review(f.screenId).catch((error) => error);
  await until(() => !!finish);
  c.destroy();
  const result = await Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve("still pending"), 15)),
  ]);
  expect(result).toBeInstanceOf(Error);
  expect((result as Error).message).toContain("closed");
  finish!(f.current());
  f.doc.destroy();
});

test("replacement freezes review, destination and dimensions before flush; stale source never POSTs", async () => {
  const f = fixture(),
    before = f.source(),
    replacement = { ...f.replacement },
    dimensions = { ...f.dimensions };
  let posts = 0;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    posts++;
    return f.saved(
      path.split("/").at(-1)!,
      body as DemoScreenReplacementProposal,
    );
  }) as typeof api);
  const promise = c.replace(f.screenId, before, replacement, 3, dimensions);
  requireGuide(before.overlays[0]!).body = "changed by caller";
  replacement.altText = "changed";
  dimensions.width = 999;
  const operation = await promise;
  expect(requireGuide(operation.history!.before.overlays[0]!).body).toBe("  literal body  ");
  expect(operation.history!.after.altText).toBe("Portrait");
  expect(operation.history!.after.width).toBe(360);
  expect(posts).toBe(1);
  c.destroy();
  f.doc.destroy();
  const next = fixture(),
    stale = next.source();
  stale.altText = "old source";
  let stalePosts = 0;
  const staleController = controller(next, (async (
    _path: string,
    body?: unknown,
  ) => {
    if (body) stalePosts++;
    return next.current();
  }) as typeof api);
  await expect(
    staleController.replace(
      next.screenId,
      stale,
      next.replacement,
      3,
      next.dimensions,
    ),
  ).rejects.toThrow("changed");
  expect(stalePosts).toBe(0);
  staleController.destroy();
  next.doc.destroy();
});

test("strict inverse receipt needs actual reversed transition and no original history field", async () => {
  const f = fixture();
  let forged = false;
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return f.saved(
      path.split("/").at(-1)!,
      body as DemoScreenReplacementProposal,
      (_copy, operation) => {
        if (forged) {
          const old = operation.beforeDigest;
          operation.beforeDigest = operation.afterDigest;
          operation.afterDigest = old;
        }
      },
    );
  }) as typeof api);
  const operation = await c.replace(
    f.screenId,
    f.source(),
    f.replacement,
    3,
    f.dimensions,
  );
  f.content.revision = 4;
  forged = true;
  const before = Y.encodeStateAsUpdate(f.doc),
    promise = c
      .inverse(
        {
          screenId: f.screenId,
          sourceOperationId: operation.operationId,
          ...operation.history!,
        },
        "undo",
        operation.operationId,
      )
      .catch((error) => error);
  await until(() => c.view.unknown);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  c.destroy();
  expect((await promise).message).toContain("closed");
  f.doc.destroy();
});

test("exact authorized absence after generation retirement clears the old attempt without merging", async () => {
  const f = fixture(),
    baseline = Y.encodeStateAsUpdate(f.doc);
  let older = 0,
    posts = 0;
  const c = controller(
    f,
    (async (path: string, body?: unknown) => {
      if (body) {
        posts++;
        throw new ApiError("lost");
      }
      if (!path.includes("demo-screen-replacement-operations"))
        return f.current();
      return {
        ...f.current(),
        content: { ...f.content, generation: 2, revision: 1 },
        stateBase64: Buffer.from(baseline).toString("base64"),
        operation: null,
      };
    }) as typeof api,
    {
      older: () => {
        older++;
      },
    },
  );
  const promise = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => c.view.unknown);
  await c.check();
  expect((await promise).message).toContain("earlier Draft");
  expect(c.view.unknown).toBe(false);
  expect(c.view.pending).toBe(false);
  expect(older).toBe(1);
  expect(posts).toBe(1);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  c.destroy();
  f.doc.destroy();
});

for (const present of [false, true])
  test(`replacement preserves ${present ? "present crop" : "cleared crop tombstone"} ownership with unchanged wire/receipt fields`, async () => {
    const f = fixture(),
      screen = (
        f.doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
      ).get(f.screenId)!,
      crop = { x: 0.125, y: 0.125, width: 0.75, height: 0.75 };
    screen.set("crop", crop);
    if (!present) screen.delete("crop");
    const owner = { ...screen._map.get("crop")!.id },
      before = f.source();
    let proposal: DemoScreenReplacementProposal | undefined;
    const c = controller(f, (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      proposal = body as DemoScreenReplacementProposal;
      return f.saved(path.split("/").at(-1)!, proposal);
    }) as typeof api);
    const operation = await c.replace(
      f.screenId,
      before,
      { ...f.replacement, keepGuides: true },
      3,
      f.dimensions,
    );
    expect(Object.keys(proposal!)).toEqual([
      "generation",
      "action",
      "screenId",
      "expectedScreenDigest",
      "replacement",
      "expectedRevision",
      "sourceOperationId",
      "expectedOperationId",
    ]);
    expect(Object.keys(operation)).toEqual([
      "operationId",
      "action",
      "screenId",
      "beforeDigest",
      "afterDigest",
      "sourceOperationId",
      "generation",
      "revision",
      "history",
    ]);
    expect(operation.history!.before.crop).toEqual(present ? crop : undefined);
    expect(operation.history!.after.crop).toEqual(present ? crop : undefined);
    expect(f.source().overlays).toEqual(before.overlays);
    expect(screen._map.get("crop")!.id).toEqual(owner);
    expect(screen.has("crop")).toBe(present);
    c.destroy();
    f.doc.destroy();
  });

test("another crop-clear response cannot replace an already retained absence tombstone", async () => {
  const f = fixture(),
    screen = (
      f.doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
    ).get(f.screenId)!;
  screen.set("crop", { x: 0.125, y: 0.125, width: 0.75, height: 0.75 });
  screen.delete("crop");
  const bytes = Y.encodeStateAsUpdate(f.doc),
    owner = { ...screen._map.get("crop")!.id };
  const c = controller(f, (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return f.saved(
      path.split("/").at(-1)!,
      body as DemoScreenReplacementProposal,
      (copy) => {
        const source = (
          copy.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
        ).get(f.screenId)!;
        source.set("crop", { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
        source.delete("crop");
      },
    );
  }) as typeof api);
  const pending = c
    .replace(f.screenId, f.source(), f.replacement, 3, f.dimensions)
    .catch((error) => error);
  await until(() => c.view.unknown);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  expect(screen._map.get("crop")!.id).toEqual(owner);
  c.destroy();
  expect((await pending).message).toContain("closed");
  f.doc.destroy();
});
