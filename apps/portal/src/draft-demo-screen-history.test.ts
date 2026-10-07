import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  createId,
  createDemoScreen,
  createDemoCardScreen,
  initialDemoCard,
  removeDemoScreen,
  restoreDemoScreen,
  decodeDraft,
  demoScreenRecords,
  editDraftLabel,
  type DemoDraft,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    id = createId(),
    gap = {
      chapterId: draft.chapters[0]!.id,
      previousScreenId: null,
      nextScreenId: null,
    };
  createDemoScreen(
    doc,
    id,
    {
      assetId: createId(),
      title: "Original Screen",
      altText: "Original image",
    },
    800,
    600,
    gap,
    {},
  );
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    map = (doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>).get(
      id,
    )!;
  return { doc, id, gap, actor, history, map };
}
test("native Screen label Undo repairs invalid active labels but never changes hidden labels", async () => {
  const f = fixture(),
    title = f.map.get("title") as Y.Text;
  try {
    f.doc.transact(() => {
      title.delete(0, title.length);
      title.insert(0, "x".repeat(1001));
    }, f.actor.origin);
    f.actor.stopCapturing();
    await f.history.run("undo", async () => {
      throw Error();
    });
    expect(title.toString()).toBe("Original Screen");
    f.actor.edit({ type: "screen", id: f.id, field: "title" }, "Own Screen");
    f.actor.stopCapturing();
    removeDemoScreen(f.doc, f.id, f.gap, {});
    await f.history.run("undo", async () => {
      throw Error();
    });
    expect(title.toString()).toBe("Own Screen");
    expect(f.history.unavailable).toContain("remains");
  } finally {
    f.history.destroy();
    f.actor.destroy();
    f.doc.destroy();
  }
});
test("native hidden Screen equal-value character rewrite remains unavailable", async () => {
  const f = fixture(),
    alt = f.map.get("altText") as Y.Text;
  try {
    removeDemoScreen(f.doc, f.id, f.gap, {});
    f.doc.transact(() => {
      alt.delete(0, alt.length);
      alt.insert(0, "Original image");
    }, f.actor.origin);
    f.actor.stopCapturing();
    await f.history.run("undo", async () => {
      throw Error();
    });
    expect(f.history.undo).toHaveLength(1);
    expect(f.history.unavailable).toContain("remains");
  } finally {
    f.history.destroy();
    f.actor.destroy();
    f.doc.destroy();
  }
});

test("Screen insertion and own native title share one chronology preserving native containers and peer labels", async () => {
  const f = fixture(),
    original = crypto.randomUUID(),
    title = f.map.get("title"),
    alt = f.map.get("altText"),
    order = f.map.get("overlayOrder");
  const receipt = {
    operationId: original,
    action: "create" as const,
    screenId: f.id,
    placement: f.gap,
    screenDigest: "a".repeat(64),
    sourceOperationId: null,
    generation: 1,
    revision: 2,
  };
  try {
    f.history.confirmDemoScreen(receipt);
    f.history.confirmDemoScreen(receipt);
    expect(f.history.undo).toHaveLength(1);
    f.actor.edit({ type: "screen", id: f.id, field: "title" }, "Own Screen");
    f.actor.stopCapturing();
    editDraftLabel(
      f.doc,
      { type: "draft", field: "summary" },
      "Peer introduction",
      {},
    );
    let revision = 3,
      latest = original;
    const run = (direction: "undo" | "redo") =>
      f.history.run(
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        async (entry, _direction, guard) => {
          expect(entry.action).toBe("create");
          expect(entry.sourceOperationId).toBe(original);
          expect(guard).toBe(latest);
          if (direction === "undo")
            removeDemoScreen(f.doc, f.id, entry.placement, {});
          else restoreDemoScreen(f.doc, f.id, entry.placement, {});
          latest = crypto.randomUUID();
          return {
            ...entry,
            operationId: latest,
            action: direction === "undo" ? "remove" : "restore",
            revision: ++revision,
          };
        },
      );
    await run("undo");
    await run("undo");
    expect(demoScreenRecords(f.doc)[0]).toMatchObject({
      deleted: true,
      screen: { title: "Original Screen" },
    });
    await run("redo");
    await run("redo");
    expect(f.map.get("title")).toBe(title);
    expect(f.map.get("altText")).toBe(alt);
    expect(f.map.get("overlayOrder")).toBe(order);
    expect(
      (decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).chapters[0]!
        .screens[0]!.title,
    ).toBe("Own Screen");
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe(
      "Peer introduction",
    );
  } finally {
    f.history.destroy();
    f.actor.destroy();
    f.doc.destroy();
  }
});
test("Screen chronology caps mixed entries and late evicted creation cannot register again", () => {
  const f = fixture();
  try {
    const original = {
      operationId: crypto.randomUUID(),
      action: "create" as const,
      screenId: f.id,
      placement: f.gap,
      screenDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    };
    f.history.confirmDemoScreen(original);
    for (let i = 0; i < 101; i++) {
      f.actor.edit({ type: "draft", field: "summary" }, `Own ${i}`);
      f.actor.stopCapturing();
    }
    expect(f.history.undo).toHaveLength(100);
    f.history.confirmDemoScreen(original);
    expect(f.history.undo).toHaveLength(100);
    expect(f.history.undo.some((entry) => entry.type === "demoScreen")).toBe(
      false,
    );
  } finally {
    f.history.destroy();
    f.actor.destroy();
    f.doc.destroy();
  }
});

test("native Screen history cannot mutate frozen asset or replace an empty hidden overlay container", async () => {
  for (const mutation of ["asset", "container"]) {
    const f = fixture();
    try {
      if (mutation === "container") removeDemoScreen(f.doc, f.id, f.gap, {});
      f.doc.transact(() => {
        if (mutation === "asset") f.map.set("assetId", createId());
        else f.map.set("overlayOrder", new Y.Array<string>());
      }, f.actor.origin);
      f.actor.stopCapturing();
      const current = f.map.get(
        mutation === "asset" ? "assetId" : "overlayOrder",
      );
      await f.history.run("undo", async () => {
        throw Error();
      });
      expect(f.map.get(mutation === "asset" ? "assetId" : "overlayOrder")).toBe(
        current,
      );
      expect(f.history.unavailable).toContain("remains");
    } finally {
      f.history.destroy();
      f.actor.destroy();
      f.doc.destroy();
    }
  }
});
test("legacy captured Demo Guide and Screen labels keep actor-only Undo alongside peer characters", async () => {
  const { buildCaptureDraft, getDraftLabel } = await import("@ossie/shared");
  const doc = new Y.Doc(),
    peer = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Choose item",
        altText: "Original image",
        sourceUrl: null,
        click: { x: 0.4, y: 0.3 },
      },
    ]).state,
  );
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft.chapters[0]!.screens[0]!,
    guide = screen.overlays[0]!;
  const path = {
    type: "guide" as const,
    id: guide.id,
    field: "accessibleText" as const,
  };
  try {
    actor.edit(path, "Own instruction");
    actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const label = getDraftLabel(peer, path);
    label.insert(label.length, " plus peer");
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    await history.run("undo", async () => {
      throw Error();
    });
    expect(getDraftLabel(doc, path).toString()).toBe("Choose item plus peer");
    await history.run("redo", async () => {
      throw Error();
    });
    expect(getDraftLabel(doc, path).toString()).toBe(
      "Own instruction plus peer",
    );
    expect(history.unavailable).toBe("");
    actor.edit(
      { type: "screen", id: screen.id, field: "altText" },
      "Own image",
    );
    actor.stopCapturing();
    await history.run("undo", async () => {
      throw Error();
    });
    expect(
      getDraftLabel(doc, {
        type: "screen",
        id: screen.id,
        field: "altText",
      }).toString(),
    ).toBe("Original image");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
    peer.destroy();
  }
});

test("native Demo Undo cannot rebuild an empty retained overlay collection", async () => {
  const f = fixture();
  try {
    f.doc.transact(() => {
      f.doc.getMap("draft").set("overlays", new Y.Map<unknown>());
    }, f.actor.origin);
    f.actor.stopCapturing();
    const collection = f.doc.getMap("draft").get("overlays");
    await f.history.run("undo", async () => {
      throw Error();
    });
    expect(f.doc.getMap("draft").get("overlays")).toBe(collection);
    expect(f.history.unavailable).toContain("remains");
  } finally {
    f.history.destroy();
    f.actor.destroy();
    f.doc.destroy();
  }
});

test("native captured Guide Undo cannot change labels owned by a hidden Screen", async () => {
  const { buildCaptureDraft, getDraftLabel } = await import("@ossie/shared"),
    doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Choose item",
        altText: "Image",
        sourceUrl: null,
        click: { x: 0.4, y: 0.3 },
      },
    ]).state,
  );
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft.chapters[0]!.screens[0]!,
    guide = screen.overlays[0]!,
    path = {
      type: "guide" as const,
      id: guide.id,
      field: "accessibleText" as const,
    };
  const label = getDraftLabel(doc, path);
  try {
    actor.edit(path, "Own instruction");
    actor.stopCapturing();
    const map = (
      doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
    ).get(screen.id)!;
    map.set("deleted", false);
    removeDemoScreen(
      doc,
      screen.id,
      {
        chapterId: draft.chapters[0]!.id,
        previousScreenId: null,
        nextScreenId: null,
      },
      {},
    );
    await history.run("undo", async () => {
      throw Error();
    });
    expect(label.toString()).toBe("Own instruction");
    expect(history.unavailable).toContain("remains");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("native Demo chronology cannot rewrite equal-valued Chapter, Screen or Overlay order ownership", async () => {
  const { buildCaptureDraft } = await import("@ossie/shared");
  for (const field of [
    "chapterOrder",
    "screenOrder",
    "overlayOrder",
  ] as const) {
    const doc = new Y.Doc();
    Y.applyUpdate(
      doc,
      buildCaptureDraft("demo", "Demo", "", [
        {
          assetId: createId(),
          width: 800,
          height: 600,
          instruction: "Choose item",
          altText: "Image",
          sourceUrl: null,
          click: { x: 0.4, y: 0.3 },
        },
      ]).state,
    );
    const actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {}),
      root = doc.getMap("draft"),
      draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
      chapter = draft.chapters[0]!,
      screen = chapter.screens[0]!;
    const order = (
      field === "chapterOrder"
        ? root.get(field)
        : field === "screenOrder"
          ? (root.get("chapters") as Y.Map<Y.Map<unknown>>)
              .get(chapter.id)!
              .get(field)
          : (root.get("screens") as Y.Map<Y.Map<unknown>>)
              .get(screen.id)!
              .get(field)
    ) as Y.Array<string>;
    try {
      const values = order.toArray();
      doc.transact(() => {
        order.delete(0, order.length);
        order.insert(0, values);
      }, actor.origin);
      actor.stopCapturing();
      await history.run("undo", async () => {
        throw Error();
      });
      expect(order.toArray()).toEqual(values);
      expect(history.undo).toHaveLength(1);
      expect(history.unavailable).toContain("remains");
    } finally {
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  }
});


test("card insertion Undo/Redo retains native body and the single owned CTA without media", async () => {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const initial = decodeDraft(Y.encodeStateAsUpdate(doc)); if (initial.kind !== "demo") throw Error("Expected Demo");
  const id = createId(), actionId = createId(), source = crypto.randomUUID();
  const gap = { chapterId: initial.chapters[0]!.id, previousScreenId: null, nextScreenId: null };
  const input = { cardKind: "welcome" as const, title: "Research introduction", body: { type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "Read the sources.", marks: [{ type: "bold" as const }] }] }] }, action: { title: "Begin", accessibleText: "Begin research", style: "primary" as const, destination: { type: "finish" as const } } };
  createDemoCardScreen(doc, id, actionId, input, gap, {});
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  const root = doc.getMap("draft"), screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(id)!, action = (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(actionId)!;
  const body = screen.get("body"), order = screen.get("overlayOrder"), title = action.get("title"), destination = action.get("destination");
  const receipt = { operationId: source, action: "create" as const, screenId: id, placement: gap,
    screenDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2,
    cardSource: { cardKind: "welcome" as const, actionId } };
  history.confirmDemoScreen(receipt);
  receipt.cardSource.actionId = createId(); // History owns the frozen original IDs.
  editDraftLabel(doc, { type: "draft", field: "summary" }, "Peer research summary", {});
  let revision = 2, latest = source;
  const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw Error("Unexpected Document move"); },
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined,
    async (entry, _direction, guard) => {
      expect(entry.cardSource).toEqual({ cardKind: "welcome", actionId }); expect(entry.sourceOperationId).toBe(source); expect(guard).toBe(latest);
      if (direction === "undo") removeDemoScreen(doc, id, entry.placement, {}); else restoreDemoScreen(doc, id, entry.placement, {});
      latest = crypto.randomUUID(); const { cardSource: _originalMetadata, ...inverse } = entry;
      return { ...inverse, operationId: latest, action: direction === "undo" ? "remove" : "restore", revision: ++revision };
    });
  try {
    await run("undo"); expect(demoScreenRecords(doc)[0]!.deleted).toBe(true);
    await run("redo"); expect(demoScreenRecords(doc)[0]!.screen).toEqual(initialDemoCard(id, actionId, input));
    expect(screen.get("body")).toBe(body); expect(screen.get("overlayOrder")).toBe(order);
    expect(action.get("title")).toBe(title); expect(action.get("destination")).toBe(destination);
    expect(action.get("screenId")).toBe(id); expect(action.get("deleted")).toBe(false);
    expect(screen.has("assetId")).toBe(false); expect(screen.has("width")).toBe(false);
    const saved = decodeDraft(Y.encodeStateAsUpdate(doc)); expect(saved.summary).toBe("Peer research summary");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});
