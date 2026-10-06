import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  demoGuidePlacement,
  type DemoDraft,
  type DemoGuideProposal,
} from "@ossie/shared";
import {
  DraftDemoGuideController,
  type DemoGuideHistory,
} from "./draft-demo-guide-controller";
import { demoGuideDigest } from "./draft-demo-guide-result";
import { api } from "./api";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "Summary", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Captured",
        altText: "Screenshot",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const guide = requireGuide(draft().chapters[0]!.screens[0]!.overlays[0]!);
  const map = (
    doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
  ).get(guide.id)!;
  (map.get("title") as Y.Text).insert(0, "  ");
  (map.get("body") as Y.Text).insert(0, "Unicode body 👋\nSecond line");
  const content = {
    id: createId(),
    projectId: createId(),
    kind: "demo" as const,
    generation: 1,
    revision: 7,
  };
  const current = () => ({
    content,
    draft: draft(),
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    operation: null,
  });
  return {
    doc,
    draft,
    content,
    guide: requireGuide(draft().chapters[0]!.screens[0]!.overlays[0]!),
    current,
    gap: demoGuidePlacement(draft(), guide.id),
  };
}
function hidden(f: ReturnType<typeof fixture>) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc));
  const root = doc.getMap("draft"),
    map = (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(f.guide.id)!;
  const screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(
    f.gap.screenId,
  )!;
  map.set("screenId", f.gap.screenId);
  map.set("deleted", true);
  (screen.get("overlayOrder") as Y.Array<string>).delete(0, 1);
  return doc;
}
function controller(
  f: ReturnType<typeof fixture>,
  request: typeof api,
  flush = async () => {},
) {
  return new DraftDemoGuideController(
    f.content.id,
    1,
    f.doc,
    {} as never,
    () => {},
    async () => {},
    () => true,
    flush,
    request,
  );
}
async function result(
  f: ReturnType<typeof fixture>,
  operationId: string,
  doc: Y.Doc,
) {
  const operation = {
    operationId,
    action: "delete",
    guideId: f.guide.id,
    placement: f.gap,
    guideDigest: await demoGuideDigest(JSON.stringify(f.guide)),
    sourceOperationId: null,
    generation: 1,
    revision: 8,
  };
  return {
    ...f.current(),
    content: { ...f.content, revision: 8 },
    operation,
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
  };
}

test("captured Guide deletion freezes exact full body and padded labels; lost ack is exact GET only", async () => {
  const f = fixture(),
    saved = hidden(f),
    calls: string[] = [];
  let opId = "",
    sent: DemoGuideProposal | undefined;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const c = controller(
    f,
    (async (path: string, proposal?: DemoGuideProposal) => {
      calls.push(
        proposal ? "POST" : path.includes("operations") ? "CHECK" : "READ",
      );
      if (proposal) {
        sent = proposal;
        opId = path.split("/").at(-1)!;
        throw Error("lost acknowledgement");
      }
      return path.includes("operations") ? result(f, opId, saved) : f.current();
    }) as typeof api,
    () => gate,
  );
  const reviewed = structuredClone(f.guide),
    gap = { ...f.gap };
  const pending = c.delete(f.guide.id, gap, 7, reviewed);
  expect(c.view.pending).toBe(true);
  reviewed.body = "MUTATED";
  reviewed.title = "MUTATED";
  gap.previousGuideId = createId();
  release();
  while (!c.view.unknown) await Bun.sleep(1);
  expect(sent).toEqual({
    generation: 1,
    action: "delete",
    guideId: f.guide.id,
    guide: null,
    placement: f.gap,
    expectedRevision: 7,
    sourceOperationId: null,
    expectedOperationId: null,
  });
  await c.check();
  expect((await pending).action).toBe("delete");
  expect(calls).toEqual(["READ", "POST", "CHECK"]);
  expect(f.draft().chapters[0]!.screens[0]!.overlays).toHaveLength(0);
  c.destroy();
  saved.destroy();
  f.doc.destroy();
});

test("deletion review flushes then freezes full captured Guide and exact gap", async () => {
  const f = fixture();
  let flushed = false;
  const c = controller(
    f,
    (async () => {
      expect(flushed).toBe(true);
      return f.current();
    }) as typeof api,
    async () => {
      flushed = true;
    },
  );
  const review = await c.reviewDeletion(f.guide.id);
  expect(review.guide).toEqual(f.guide);
  expect(review.revision).toBe(7);
  expect(review.placement).toEqual(f.gap);
  review.guide.body = "Changed copy";
  expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).body).toBe(
    f.guide.body,
  );
  c.destroy();
  f.doc.destroy();
});

test("delete source Undo restores and Redo hides while original action is copied before flush", async () => {
  const f = fixture(),
    sends: DemoGuideProposal[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const c = controller(
    f,
    (async (_: string, proposal?: DemoGuideProposal) => {
      if (!proposal) return f.current();
      sends.push(proposal);
      throw Error("lost");
    }) as typeof api,
    () => gate,
  );
  const entry = {
    operationId: crypto.randomUUID(),
    action: "delete",
    guideId: f.guide.id,
    placement: f.gap,
    guideDigest: await demoGuideDigest(JSON.stringify(f.guide)),
    sourceOperationId: crypto.randomUUID(),
    generation: 1,
    revision: 8,
  } as DemoGuideHistory;
  const pending = c.inverse(entry, "undo", entry.operationId);
  void pending.catch(() => {});
  entry.action = "create";
  release();
  while (!c.view.unknown) await Bun.sleep(1);
  expect(sends[0]!.action).toBe("restore");
  c.destroy();
  f.doc.destroy();
});

for (const mode of ["body", "newer", "older"] as const)
  test(`deletion rejects ${mode === "body" ? "same-revision hidden body" : `${mode} generation/revision static digest`} mismatch before merge`, async () => {
    const f = fixture(),
      saved = hidden(f);
    const c = controller(f, (async (
      path: string,
      proposal?: DemoGuideProposal,
    ) => {
      if (!proposal) return f.current();
      const value = await result(f, path.split("/").at(-1)!, saved);
      if (mode !== "body") {
        if (mode === "older") value.content.generation = 2;
        value.content.revision = mode === "older" ? 1 : 10;
        value.operation.guideDigest = "b".repeat(64);
      } else {
        const map = (
          saved.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
        ).get(f.guide.id)!;
        (map.get("body") as Y.Text).insert(0, "Foreign hidden body");
        value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(saved)).toString(
          "base64",
        );
      }
      return value;
    }) as typeof api);
    const pending = c.delete(f.guide.id, f.gap, 7, f.guide);
    void pending.catch(() => {});
    while (!c.view.unknown) await Bun.sleep(1);
    expect(f.draft().chapters[0]!.screens[0]!.overlays[0]).toEqual(f.guide);
    expect(c.view.unknown).toBe(true);
    c.destroy();
    saved.destroy();
    f.doc.destroy();
  });

test("deletion authoritative absence requires fresh review without another POST", async () => {
  const f = fixture();
  let posts = 0;
  const c = controller(f, (async (_: string, proposal?: DemoGuideProposal) => {
    if (proposal) {
      posts++;
      throw Error("lost");
    }
    return f.current();
  }) as typeof api);
  const pending = c.delete(f.guide.id, f.gap, 7, f.guide);
  const rejected = pending.catch((reason) => reason as Error);
  while (!c.view.unknown) await Bun.sleep(1);
  await c.check();
  expect(await rejected).toBeInstanceOf(Error);
  expect(((await rejected) as Error).message).toContain("no saved receipt");
  expect(posts).toBe(1);
  expect(Boolean(c.view.unknown)).toBe(false);
  expect(c.view.conflict).toBe(true);
  expect(f.draft().chapters[0]!.screens[0]!.overlays[0]).toEqual(f.guide);
  c.destroy();
  f.doc.destroy();
});
