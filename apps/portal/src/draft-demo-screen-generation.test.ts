import { test, expect, spyOn } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  ActorDraftUndo,
  buildBlankDraft,
  createId,
  createDemoScreen,
  decodeDraft,
  canonicalInitialDemoScreen,
  type DemoDraft,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftDemoScreenActions } from "./draft-demo-screen-actions";
import { generationOperationView } from "./draft-generation-operation-view";
async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++)
    await new Promise((r) => setTimeout(r, 1));
  expect(fn()).toBe(true);
}
async function hash(value: string) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
for (const phase of ["pending", "unknown"] as const)
  test(`Demo Screen ${phase} generation retirement preserves one exact recovery with no old merge/history`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "Original bytes").state);
    const before = Y.encodeStateAsUpdate(doc),
      draft = decodeDraft(before) as DemoDraft,
      id = createId(),
      contentId = createId(),
      projectId = createId(),
      gap = {
        chapterId: draft.chapters[0]!.id,
        previousScreenId: null,
        nextScreenId: null,
      },
      input = { assetId: createId(), title: "Screen", altText: "Image" };
    const actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {});
    let uuid = "",
      posts = 0,
      gets = 0,
      release = () => {},
      stale = false;
    const c = new DraftDemoScreenController(
      contentId,
      1,
      doc,
      {} as HocuspocusProvider,
      () => {},
      async () => {
        throw Error("Authority temporarily unavailable");
      },
      () => true,
      async () => {},
      (async (path: string, body?: unknown) => {
        if (path.endsWith(contentId))
          return {
            content: {
              id: contentId,
              projectId,
              kind: "demo",
              generation: 1,
              revision: 3,
            },
            draft,
            stateBase64: Buffer.from(before).toString("base64"),
          };
        if (body) {
          posts++;
          uuid = path.split("/").at(-1)!;
          await new Promise<void>((r) => {
            release = r;
          });
          throw new ApiError("Lost response");
        }
        gets++;
        expect(path).toBe(
          `/api/contents/${contentId}/demo-screen-operations/${uuid}?generation=1`,
        );
        const current = new Y.Doc();
        try {
          Y.applyUpdate(
            current,
            buildBlankDraft("demo", "Restored Demo", "Different restored bytes")
              .state,
          );
          return {
            content: {
              id: contentId,
              projectId,
              kind: "demo",
              generation: 2,
              revision: 1,
            },
            draft: decodeDraft(Y.encodeStateAsUpdate(current)),
            stateBase64: Buffer.from(Y.encodeStateAsUpdate(current)).toString(
              "base64",
            ),
            operation: {
              operationId: uuid,
              action: "create",
              screenId: id,
              placement: gap,
              screenDigest: await hash(
                canonicalInitialDemoScreen(id, input, 800, 600),
              ),
              sourceOperationId: null,
              generation: 1,
              revision: 4,
            },
          };
        } finally {
          current.destroy();
        }
      }) as typeof api,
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
      demoScreens: c,
    };
    const facade = createDraftDemoScreenActions(() => room);
    let pending: Promise<string | Error> | undefined;
    try {
      pending = facade
        .createDemoScreen(input, gap, 3, { width: 800, height: 600 })
        .catch((e: Error) => e);
      await until(() => posts === 1);
      if (phase === "unknown") {
        release();
        await until(() => c.view.unknown);
      }
      const retired = generationOperationView(
        c,
        { pending: false, unknown: false, conflict: false, error: "" },
        true,
      );
      expect(retired[phase]).toBe(true);
      retired.error = "Mutated copied view";
      expect(c.view.error).not.toBe(retired.error);
      room.stale = true;
      if (phase === "pending") {
        release();
        await until(() => c.view.unknown);
      }
      await facade.checkDemoScreen();
      expect(((await pending) as Error).message).toContain("earlier Draft");
      expect(stale).toBe(true);
      expect(posts).toBe(1);
      expect(gets).toBe(1);
      expect(history.undo).toHaveLength(0);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    } finally {
      release();
      c.destroy();
      await pending;
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
test("different Demo generation fences synchronously before deferred initial receipt digest", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    id = createId(),
    contentId = createId(),
    projectId = createId(),
    input = { assetId: createId(), title: "Screen", altText: "Image" },
    gap = {
      chapterId: draft.chapters[0]!.id,
      previousScreenId: null,
      nextScreenId: null,
    };
  const result = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(canonicalInitialDemoScreen(id, input, 800, 600)),
    ),
    digest = [...new Uint8Array(result)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  let stale = false,
    hashing = false,
    release = (_v: ArrayBuffer) => {};
  const c = new DraftDemoScreenController(
    contentId,
    1,
    doc,
    {} as HocuspocusProvider,
    () => {},
    async () => {},
    () => true,
    async () => {},
    (async (path: string) => ({
      content: {
        id: contentId,
        projectId,
        kind: "demo",
        generation: path.endsWith(contentId) ? 1 : 2,
        revision: 3,
      },
      draft,
      stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
      operation: path.endsWith(contentId)
        ? null
        : {
            operationId: path.split("/").at(-1)!,
            action: "create",
            screenId: id,
            placement: gap,
            screenDigest: digest,
            sourceOperationId: null,
            generation: 1,
            revision: 4,
          },
    })) as typeof api,
    () => {},
    () => true,
    () => {
      stale = true;
    },
  );
  const spy = spyOn(crypto.subtle, "digest").mockImplementation(() => {
    hashing = true;
    return new Promise<ArrayBuffer>((r) => {
      release = r;
    });
  });
  let pending: Promise<any> | undefined;
  try {
    pending = c
      .create(input, gap, 3, { width: 800, height: 600 })
      .catch((e: Error) => e);
    await until(() => hashing);
    expect(stale).toBe(true);
    release(result);
    expect((await pending).message).toContain("earlier Draft");
  } finally {
    spy.mockRestore();
    release(result);
    c.destroy();
    await pending;
    doc.destroy();
  }
});
test("idle Demo generation retirement destroys the old controller", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const c = new DraftDemoScreenController(
    createId(),
    1,
    doc,
    {} as HocuspocusProvider,
    () => {},
    async () => {},
    () => true,
    async () => {},
  );
  try {
    expect(
      generationOperationView(
        c,
        { pending: false, unknown: false, conflict: false, error: "" },
        true,
      ).unknown,
    ).toBe(false);
    await expect(
      c.create(
        { assetId: createId(), title: "Screen", altText: "Image" },
        {
          chapterId: draft.chapters[0]!.id,
          previousScreenId: null,
          nextScreenId: null,
        },
        1,
        { width: 800, height: 600 },
      ),
    ).rejects.toThrow("Resolve");
  } finally {
    c.destroy();
    doc.destroy();
  }
});
