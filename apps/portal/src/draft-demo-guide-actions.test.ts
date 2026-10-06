import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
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
import { DraftDemoGuideController } from "./draft-demo-guide-controller";
import { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
import { createDraftDemoGuideActions } from "./draft-demo-guide-actions";
import { createDraftDemoGuideDestinationActions } from "./draft-demo-guide-destination-actions";
import { createDraftGuidePointActions } from "./draft-guide-point-actions";
import { DraftSessionHistory } from "./draft-session-history";
for (const phase of ["pending", "unknown"] as const)
  test(`Guide ${phase} excludes point/destination mutations, and destination ${phase} excludes Guide creation`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(
      doc,
      buildCaptureDraft("demo", "Demo", "", [
        {
          assetId: createId(),
          width: 800,
          height: 600,
          instruction: "Captured",
          altText: "Image",
          sourceUrl: null,
          click: { x: 0.25, y: 0.75 },
        },
      ]).state,
    );
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
      screen = draft.chapters[0]!.screens[0]!,
      guide = requireGuide(screen.overlays[0]!),
      actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {});
    let requests = 0;
    const request = (async () => {
        requests++;
        throw Error("Unexpected network");
      }) as typeof api,
      args = [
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
      demoGuides = new DraftDemoGuideController(...args),
      demoGuideDestinations = new DraftDemoGuideDestinationController(...args),
      room = {
        doc,
        content: { generation: 1 },
        denied: false,
        stale: false,
        undo: actor,
        history,
        demoGuides,
        demoGuideDestinations,
      },
      guides = createDraftDemoGuideActions(() => room),
      destinations = createDraftDemoGuideDestinationActions(() => room),
      points = createDraftGuidePointActions(() => room),
      point = points.getGuidePointReview(guide.id)!;
    try {
      demoGuides.view[phase] = true;
      await expect(
        destinations.reviewDemoGuideDestination(guide.id),
      ).rejects.toThrow("Resolve the current Draft action");
      expect(() =>
        points.applyGuidePoint(guide.id, point, { x: 0.5, y: 0.75 }),
      ).toThrow("Resolve the current Draft action");
      demoGuides.view[phase] = false;
      demoGuideDestinations.view[phase] = true;
      await expect(
        guides.reviewDemoGuideInsertion({
          screenId: screen.id,
          previousGuideId: guide.id,
          nextGuideId: null,
        }),
      ).rejects.toThrow("Resolve the current Draft action");
      await expect(
        guides.createDemoGuide(
          {
            title: "Guide",
            accessibleText: "Target",
            point: { x: 0.5, y: 0.5 },
            destination: { type: "finish" },
          },
          { screenId: screen.id, previousGuideId: guide.id, nextGuideId: null },
          1,
        ),
      ).rejects.toThrow("Resolve the current Draft action");
      await expect(guides.reviewDemoGuideDeletion(guide.id)).rejects.toThrow(
        "Resolve the current Draft action",
      );
      await expect(
        guides.deleteDemoGuide(
          guide.id,
          { screenId: screen.id, previousGuideId: null, nextGuideId: null },
          1,
          guide,
        ),
      ).rejects.toThrow("Resolve the current Draft action");
      expect(requests).toBe(0);
      expect(history.undo).toHaveLength(0);
    } finally {
      demoGuides.destroy();
      demoGuideDestinations.destroy();
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
