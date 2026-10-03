import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  type DemoDraft,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { createDraftDemoGuideDestinationActions } from "./draft-demo-guide-destination-actions";
import { createDraftDemoScreenActions } from "./draft-demo-screen-actions";
import { createDraftGuidePointActions } from "./draft-guide-point-actions";
import { DraftSessionHistory } from "./draft-session-history";
for (const state of ["pending", "unknown"] as const)
  test(`destination ${state} excludes Screen actions and native point mutation; Screen ${state} excludes destination`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(
      doc,
      buildCaptureDraft("demo", "Demo", "", [
        {
          assetId: createId(),
          width: 800,
          height: 600,
          instruction: "Continue",
          altText: "Image",
          sourceUrl: null,
          click: { x: 0.25, y: 0.75 },
        },
      ]).state,
    );
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
      guide = draft.chapters[0]!.screens[0]!.overlays[0]!,
      actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {});
    let requests = 0;
    const request = (async () => {
      requests++;
      throw Error("Unexpected network");
    }) as typeof api;
    const args = [
        createId(),
        1,
        doc,
        {} as never,
        () => {},
        async () => {},
        () => true,
        async () => {},
        request,
      ] as const,
      demoGuideDestinations = new DraftDemoGuideDestinationController(...args),
      demoScreens = new DraftDemoScreenController(...args),
      room = {
        doc,
        content: { generation: 1 },
        denied: false,
        stale: false,
        undo: actor,
        history,
        demoGuideDestinations,
        demoScreens,
      },
      destinations = createDraftDemoGuideDestinationActions(() => room),
      screens = createDraftDemoScreenActions(() => room),
      points = createDraftGuidePointActions(() => room),
      review = points.getGuidePointReview(guide.id)!;
    try {
      demoGuideDestinations.view[state] = true;
      await expect(
        screens.reviewDemoScreenInsertion({
          chapterId: draft.chapters[0]!.id,
          previousScreenId: null,
          nextScreenId: draft.chapters[0]!.screens[0]!.id,
        }),
      ).rejects.toThrow("Resolve the current Draft action");
      expect(() =>
        points.applyGuidePoint(guide.id, review, { x: 0.5, y: 0.75 }),
      ).toThrow("Resolve the current Draft action");
      demoGuideDestinations.view[state] = false;
      demoScreens.view[state] = true;
      await expect(
        destinations.reviewDemoGuideDestination(guide.id),
      ).rejects.toThrow("Resolve the current Draft action");
      await expect(
        destinations.changeDemoGuideDestination(
          guide.id,
          { type: "finish" },
          { type: "next" },
          1,
        ),
      ).rejects.toThrow("Resolve the current Draft action");
      expect(requests).toBe(0);
      expect(history.undo).toHaveLength(0);
    } finally {
      demoScreens.destroy();
      demoGuideDestinations.destroy();
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
test("retired generation destination Check recovers exact old UUID without registering or merging into the old room", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Continue",
        altText: "Image",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    guide = draft.chapters[0]!.screens[0]!.overlays[0]!,
    actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    content = {
      id: createId(),
      projectId: createId(),
      kind: "demo" as const,
      generation: 1,
      revision: 3,
    };
  let posts = 0,
    gets = 0,
    id = "",
    stale = false;
  const current = () => ({
    content,
    draft,
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    operation: null,
  });
  const request = (async (path: string, body?: unknown) => {
    if (path === `/api/contents/${content.id}`) return current();
    if (body) {
      posts++;
      id = path.split("/").at(-1)!;
      throw Error("Lost committed response");
    }
    gets++;
    expect(path).toContain(`/${id}?generation=1`);
    return {
      ...current(),
      content: { ...content, generation: 2, revision: 1 },
      operation: {
        operationId: id,
        action: "change",
        guideId: guide.id,
        before: { type: "finish" },
        after: { type: "next" },
        sourceOperationId: null,
        generation: 1,
        revision: 4,
      },
    };
  }) as typeof api;
  const c = new DraftDemoGuideDestinationController(
    content.id,
    1,
    doc,
    {} as never,
    () => {},
    async () => {},
    () => !stale,
    async () => {},
    request,
    () => {},
    () => !stale,
    () => {
      stale = true;
    },
  );
  const room = {
      denied: false,
      stale: false,
      undo: actor,
      history,
      demoGuideDestinations: c,
    },
    actions = createDraftDemoGuideDestinationActions(() => room),
    bytes = Y.encodeStateAsUpdate(doc),
    outcome = actions
      .changeDemoGuideDestination(
        guide.id,
        { type: "finish" },
        { type: "next" },
        3,
      )
      .catch((e) => e);
  try {
    for (let i = 0; i < 100 && !c.view.unknown; i++)
      await new Promise((r) => setTimeout(r, 1));
    expect(c.view.unknown).toBe(true);
    room.stale = true;
    stale = true;
    await actions.checkDemoGuideDestination();
    expect(await outcome).toBeInstanceOf(Error);
    expect(posts).toBe(1);
    expect(gets).toBe(1);
    expect(history.undo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
  } finally {
    c.destroy();
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});
