import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  canonicalInitialDemoGuide,
  type DemoDraft,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoGuideController } from "./draft-demo-guide-controller";
import { demoGuideDigest } from "./draft-demo-guide-result";
import { createDraftDemoGuideActions } from "./draft-demo-guide-actions";
import { DraftSessionHistory } from "./draft-session-history";
import { generationOperationView } from "./draft-generation-operation-view";
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
for (const action of ["create", "delete"] as const)
  for (const phase of ["pending", "unknown"] as const)
    test(`Guide ${action} ${phase} survives generation retirement for one exact Check without old bytes merge or history`, async () => {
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
      const bytes = Y.encodeStateAsUpdate(doc),
        draft = decodeDraft(bytes) as DemoDraft,
        screen = draft.chapters[0]!.screens[0]!,
        content = {
          id: createId(),
          projectId: createId(),
          kind: "demo" as const,
          generation: 1,
          revision: 3,
        },
        id = action === "create" ? createId() : requireGuide(screen.overlays[0]!).id,
        input = {
          title: "Guide",
          accessibleText: "Target",
          point: { x: 0.5, y: 0.5 },
          destination: { type: "finish" as const },
        },
        gap = {
          screenId: screen.id,
          previousGuideId: action === "create" ? requireGuide(screen.overlays[0]!).id : null,
          nextGuideId: null,
        },
        actor = new ActorDraftUndo(doc),
        history = new DraftSessionHistory(actor, () => {});
      let posts = 0,
        gets = 0,
        uuid = "",
        release = () => {},
        stale = false;
      const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${content.id}`)
          return {
            content,
            draft,
            stateBase64: Buffer.from(bytes).toString("base64"),
          };
        if (body) {
          posts++;
          uuid = path.split("/").at(-1)!;
          await new Promise<void>((r) => (release = r));
          throw Error("Lost committed response");
        }
        gets++;
        expect(path).toBe(
          `/api/contents/${content.id}/demo-guide-operations/${uuid}?generation=1`,
        );
        return {
          content: { ...content, generation: 2, revision: 1 },
          draft,
          stateBase64: Buffer.from(bytes).toString("base64"),
          operation: {
            operationId: uuid,
            action,
            guideId: id,
            placement: gap,
            guideDigest: await demoGuideDigest(
              action === "create"
                ? canonicalInitialDemoGuide(id, input)
                : JSON.stringify(requireGuide(screen.overlays[0]!)),
            ),
            sourceOperationId: null,
            generation: 1,
            revision: 4,
          },
        };
      }) as typeof api;
      const c = new DraftDemoGuideController(
          content.id,
          1,
          doc,
          {} as never,
          () => {},
          async () => {
            throw Error("Authority read unavailable");
          },
          () => true,
          async () => {},
          request,
          () => {},
          () => !stale,
          () => {
            stale = true;
          },
        ),
        room = {
          denied: false,
          stale: false,
          undo: actor,
          history,
          demoGuides: c,
        },
        actions = createDraftDemoGuideActions(() => room),
        outcome = (
          action === "create"
            ? actions.createDemoGuide(input, gap, 3)
            : actions.deleteDemoGuide(id, gap, 3, requireGuide(screen.overlays[0]!))
        ).catch((e) => e);
      try {
        await until(() => posts === 1);
        if (phase === "unknown") {
          release();
          await until(() => c.view.unknown);
        }
        const view = generationOperationView(
          c,
          { pending: false, unknown: false, conflict: false, error: "" },
          true,
        );
        expect(view[phase]).toBe(true);
        view.error = "Mutated view";
        expect(c.view.error).not.toBe("Mutated view");
        room.stale = true;
        if (phase === "pending") {
          release();
          await until(() => c.view.unknown);
        }
        await actions.checkDemoGuide();
        expect(((await outcome) as Error).message).toContain("earlier Draft");
        expect(stale).toBe(true);
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        expect(history.undo).toHaveLength(0);
      } finally {
        release();
        c.destroy();
        history.destroy();
        actor.destroy();
        doc.destroy();
      }
    });
