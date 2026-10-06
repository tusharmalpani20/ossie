import { expect, test, spyOn } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  createDemoHighlight,
  createDemoScreen,
  removeDemoHighlight,
  restoreDemoHighlight,
  canonicalInitialDemoHighlight,
  type DemoHighlight,
  type DemoOverlay,
  type DemoDraft,
  type DemoHighlightOperation,
  type DemoHighlightInput,
  type DemoHighlightPlacement,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoHighlightController } from "./draft-demo-highlight-controller";
import { demoHighlightDigest } from "./draft-demo-highlight-result";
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
      title: "Demo",
      generation: 1,
      revision: 3,
    },
    gap: DemoHighlightPlacement = {
      screenId: screen.id,
      previousOverlayId: screen.overlays[0]!.id,
      nextOverlayId: null,
    },
    input: DemoHighlightInput = {
      title: " Added ",
      tooltip: " Added target ",
      rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.1 },
      style: "outline",
      intensity: "medium",
      color: "primary",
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
  createDemoHighlight(doc, f.id, f.input, f.gap, {});
  return doc;
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  older = () => {},
  authority = async () => {},
  flush = async () => {},
) {
  return new DraftDemoHighlightController(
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
): Promise<DemoHighlightOperation> {
  return {
    operationId: id,
    action: "create",
    highlightId: f.id,
    placement: f.gap,
    highlightDigest: await demoHighlightDigest(
      canonicalInitialDemoHighlight(f.id, f.input),
    ),
    sourceOperationId: null,
    generation: 1,
    revision: 4,
  };
}
test("Highlight creation freezes full input/gap; one lost acknowledgement resolves by exact UUID GET without resend", async () => {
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
      `/api/contents/${f.content.id}/demo-highlight-operations/${uuid}?generation=1`,
    );
    return {
      ...f.current(),
      content: { ...f.content, revision: 4 },
      draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
      operation: await receipt(f, uuid),
    };
  }) as typeof api;
  const c = controller(f, request),
    input = structuredClone(f.input),
    gap = { ...f.gap },
    outcome = c.create(input, gap, 3);
  input.title = "Hostile";
  input.rect.x = 0;
  input.style = "scrim";
  input.tooltip = "Hostile target";
  input.intensity = "high"; input.color = "highlight";
  gap.previousOverlayId = null;
  try {
    expect(c.view.pending).toBe(true);
    await until(() => c.view.unknown);
    expect(sent.highlight).toEqual({
      title: "Added",
      tooltip: " Added target ",
      rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.1 },
      style: "outline",
      intensity: "medium",
      color: "primary",
    });
    expect(sent.placement).toEqual(f.gap);
    expect((await c.check(), await outcome).highlightId).toBe(f.id);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(requireHighlight(f.draft().chapters[0]!.screens[0]!.overlays[1]!).title).toBe("Added");
  } finally {
    c.destroy();
    copy.destroy();
    f.doc.destroy();
  }
});
test("Highlight receipt shape/source/staticdigest/revision and actual payload/gap/owner/lifecycle must match", async () => {
  for (const kind of [
    "shape",
    "source",
    "digest",
    "revision",
    "payload",
    "gap",
    "owner",
    "lifecycle",
    "rect",
    "style",
    "type",
    "uuid",
    "contentRevision",
    "tooltip",
    "intensity",
    "color",
    "formattedTitle",
    "typedRect",
  ] as const) {
    const f = fixture(),
      copy = saved(f);
    const overlays = copy.getMap("draft").get("overlays") as Y.Map<
        Y.Map<unknown>
      >,
      highlight = overlays.get(f.id)!;
    if (kind === "payload")
      copy.transact(
        () => (highlight.get("title") as Y.Text).insert(0, "Unexpected"),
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
      copy.transact(() => highlight.set("screenId", createId()), {});
    if (kind === "lifecycle") removeDemoHighlight(copy, f.id, f.gap, {});
    if (kind === "rect") (highlight.get("rect") as Y.Map<number>).set("width", .2);
    if (kind === "style") highlight.set("style", "scrim");
    if (kind === "tooltip") (highlight.get("tooltip") as Y.Text).insert(0, "Wrong tooltip");
    if (kind === "intensity") highlight.set("intensity", "high");
    if (kind === "color") highlight.set("color", "highlight");
    if (kind === "formattedTitle") (highlight.get("title") as Y.Text).format(0, 1, {bold: true});
    if (kind === "typedRect") highlight.set("rect", new Uint8Array([1,2,3,4]));
    if (kind === "type") {
      const replacement = overlays.get(f.screen.overlays[0]!.id)!.clone();
      replacement.set("id", f.id); overlays.set(f.id, replacement);
    }
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      const r = await receipt(f, path.split("/").at(-1)!);
      return {
        ...f.current(),
        content: { ...f.content, revision: kind === "contentRevision" ? 3 : 4 },
        draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
          "base64",
        ),
        operation: {
          ...r,
          ...(kind === "uuid" ? { operationId: crypto.randomUUID() } : kind === "shape"
            ? { extra: true }
            : kind === "source"
              ? { sourceOperationId: crypto.randomUUID() }
              : kind === "digest"
                ? { highlightDigest: "a".repeat(64) }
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
test("newer current state still validates immutable initial Highlight digest, allowing a subsequent saved label without inferring source from it", async () => {
  for (const corrupt of [false, true]) {
    const f = fixture(),
      copy = saved(f),
      highlight = (
        copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.id)!;
    copy.transact(
      () => (highlight.get("title") as Y.Text).insert(0, "Peer label"),
      {},
    );
    const request = (async (path: string, body?: unknown) => {
        if (!body) return f.current();
        const r = await receipt(f, path.split("/").at(-1)!);
        return {
          ...f.current(),
          content: { ...f.content, revision: 6 },
          draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString(
            "base64",
          ),
          operation: {
            ...r,
            ...(corrupt ? { highlightDigest: "b".repeat(64) } : {}),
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
        expect(((await outcome) as DemoHighlightOperation).highlightId).toBe(f.id);
        expect(requireHighlight(f.draft().chapters[0]!.screens[0]!.overlays[1]!).title).toBe(
          "Peer labelAdded",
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
test("Highlight insertion review flushes native edits and returns exact adjacent fresh gap and copied Screen", async () => {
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
    await expect(c.review({ ...f.gap, previousOverlayId: null })).rejects.toThrow(
      "adjacent",
    );
  } finally {
    c.destroy();
    f.doc.destroy();
  }
});
test("Highlight inverse freezes original source and gap, and verifies retained hidden payload before applying", async () => {
  const f = fixture();
  createDemoHighlight(f.doc, f.id, f.input, f.gap, {});
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
  removeDemoHighlight(copy, f.id, f.gap, {});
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
      draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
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
  entry.placement = { ...entry.placement, previousOverlayId: null };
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
    createDemoHighlight(f.doc, f.id, f.input, f.gap, {});
    if (kind === "restoredGap") removeDemoHighlight(f.doc, f.id, f.gap, {});
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
    if (kind === "hiddenPayload") {
      removeDemoHighlight(copy, f.id, f.gap, {});
      const highlight = (
        copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.id)!;
      copy.transact(
        () => (highlight.get("title") as Y.Text).insert(0, "Wrong retained payload"),
        {},
      );
    } else {
      restoreDemoHighlight(copy, f.id, f.gap, {});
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
        draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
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

function requireHighlight(value: DemoOverlay): DemoHighlight {
 if (value.type !== "highlight") throw Error("Expected Highlight");
 return value;
}

test("a newer revision cannot merge a malformed native Highlight container", async () => {
  const f = fixture(), copy = saved(f);
  (copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!.set("rect", {x: .2, y: .3, width: .4, height: .1});
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    return {...f.current(), content: {...f.content, revision: 6}, operation: await receipt(f, path.split("/").at(-1)!), draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64")};
  }) as typeof api;
  const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), outcome = c.create(f.input, f.gap, 3).catch(e => e);
  try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
  finally { c.destroy(); await outcome; copy.destroy(); f.doc.destroy(); }
});

test("deletion review rejects Guide IDs and copies exact padded Highlight payload before caller mutations", async () => {
  const f = fixture(); createDemoHighlight(f.doc, f.id, f.input, f.gap, {});
  const native = (f.doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!;
  (native.get("title") as Y.Text).insert(0, "  "); (native.get("tooltip") as Y.Text).insert(0, " ");
  const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc)); removeDemoHighlight(copy, f.id, f.gap, {});
  const exact = requireHighlight(f.draft().chapters[0]!.screens[0]!.overlays[1]!);
  let release!: () => void, held = Promise.resolve(), sent: unknown;
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    sent = body;
    return {...f.current(), content: {...f.content, revision: 4}, draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation: {...await receipt(f, path.split("/").at(-1)!), action: "delete", highlightDigest: await demoHighlightDigest(JSON.stringify(exact))}};
  }) as typeof api;
  const c = controller(f, request, () => {}, async () => {}, () => held);
  try {
    await expect(c.reviewDeletion(f.screen.overlays[0]!.id)).rejects.toThrow("unavailable");
    const review = await c.reviewDeletion(f.id);
    expect(review.highlight.title).toBe("  Added"); expect(review.placement).toEqual(f.gap);
    held = new Promise<void>(resolve => release = resolve);
    const outcome = c.delete(f.id, review.placement, review.revision, review.highlight);
    review.highlight.title = "Caller replacement"; review.highlight.tooltip = "Caller target"; review.highlight.rect.width = .1; review.highlight.style = "scrim"; review.highlight.intensity = "high"; review.highlight.color = "highlight"; review.placement.previousOverlayId = null;
    release(); expect((await outcome).action).toBe("delete");
    expect(sent).toEqual({generation: 1, action: "delete", highlightId: f.id, highlight: null, placement: f.gap, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null});
    expect(f.draft().chapters[0]!.screens[0]!.overlays).toHaveLength(1);
  } finally { release?.(); c.destroy(); copy.destroy(); f.doc.destroy(); }
});

test("destroying the controller while a saved response is in flight never merges or resolves history", async () => {
  const f = fixture(), copy = saved(f);
  let release!: () => void, entered = false;
  const held = new Promise<void>(resolve => release = resolve);
  const request = (async (path: string, body?: unknown) => {
    if (!body) return f.current();
    entered = true; await held;
    return {...f.current(), content: {...f.content, revision: 4}, draft: (()=>{try{return decodeDraft(Y.encodeStateAsUpdate(copy)) as DemoDraft;}catch{return f.draft();}})(),
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation: await receipt(f, path.split("/").at(-1)!)};
  }) as typeof api;
  const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), outcome = c.create(f.input, f.gap, 3).catch(e => e);
  try {
    await until(() => entered); c.destroy(); expect(await outcome).toBeInstanceOf(Error);
    release(); await new Promise(resolve => setTimeout(resolve, 5));
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); expect(c.view.pending).toBe(false); expect(c.view.unknown).toBe(false);
  } finally { release(); c.destroy(); copy.destroy(); f.doc.destroy(); }
});

test("a later same-generation receipt still requires its retained Highlight and immutable Screen owner", async () => {
  for (const missing of [true, false]) {
    const f = fixture(), copy = saved(f);
    if (!missing) {
      removeDemoHighlight(copy, f.id, f.gap, {});
      const other = createId();
      createDemoScreen(copy, other, {assetId: createId(), title: "Other", altText: "Other image"}, 640, 480, {chapterId: f.draft().chapters[0]!.id, previousScreenId: f.screen.id, nextScreenId: null}, {});
      (copy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!.set("screenId", other);
      expect(decodeDraft(Y.encodeStateAsUpdate(copy)).kind).toBe("demo");
    }
    const request = (async (path: string, body?: unknown) => {
      if (!body) return f.current();
      return {...f.current(), content: {...f.content, revision: 6}, operation: await receipt(f, path.split("/").at(-1)!), draft: decodeDraft(Y.encodeStateAsUpdate(missing ? f.doc : copy)) as DemoDraft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(missing ? f.doc : copy)).toString("base64")};
    }) as typeof api;
    const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), outcome = c.create(f.input, f.gap, 3).catch(e => e);
    try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { c.destroy(); await outcome; copy.destroy(); f.doc.destroy(); }
  }
});


test("fresh review rejects changed revisions and literal deletion payload before any POST", async () => {
 for(const kind of ["revision", "payload"] as const){
  const f=fixture();createDemoHighlight(f.doc,f.id,f.input,f.gap,{});
  const original=requireHighlight(f.draft().chapters[0]!.screens[0]!.overlays[1]!);let posts=0;
  const request=(async (_path:string,body?:unknown)=>{if(body){posts++;throw Error("Unexpected POST");}const value=f.current();if(kind==="revision")value.content={...value.content,revision:4};else value.draft.summary="Peer summary";return value;}) as typeof api;
  const c=controller(f,request);
  if(kind==="payload")original.tooltip="Caller changed reviewed tooltip";
  try{await expect(c.delete(f.id,f.gap,3,original)).rejects.toThrow("reviewed Highlight");expect(posts).toBe(0);expect(c.view.pending).toBe(false);expect(c.view.unknown).toBe(false);}
  finally{c.destroy();f.doc.destroy();}
 }
});

test("same-generation saved receipt cannot resolve into a retired room",async()=>{
 const f=fixture(),copy=saved(f),before=Y.encodeStateAsUpdate(f.doc);
 const request=(async(path:string,body?:unknown)=>{if(!body)return f.current();return {...f.current(),content:{...f.content,revision:4},draft:decodeDraft(Y.encodeStateAsUpdate(copy)),stateBase64:Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),operation:await receipt(f,path.split("/").at(-1)!)};}) as typeof api;
 const c=new DraftDemoHighlightController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request,()=>{},()=>false);
 try{await expect(c.create(f.input,f.gap,3)).rejects.toThrow("no longer current");expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(c.view.unknown).toBe(false);}
 finally{c.destroy();copy.destroy();f.doc.destroy();}
});
