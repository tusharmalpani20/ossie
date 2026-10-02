import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildCaptureDraft, createId, decodeDraft, canonicalAttachmentHistoryState,
  type DocumentAttachmentHistoryProposal, type DocumentAttachmentHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftAttachmentController } from "./draft-attachment-controller";
import type { AttachmentHistory, HistoryDirection } from "./draft-session-history";

async function digest(value: Parameters<typeof canonicalAttachmentHistoryState>[0]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalAttachmentHistoryState(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function fixture(hiddenAlt = "") {
  const contentId = createId(), projectId = createId(), assetId = createId();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId, width: 800, height: 600, instruction: "Open settings", altText: "Reviewed description",
    sourceUrl: "https://example.test/settings", click: { x: .5, y: .5 },
  }]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const stepId = draft.sections[0]!.blocks[0]!.id;
  const entry: AttachmentHistory = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), stepId, assetId,
    generation: 1, revision: 2, stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z",
    history: {
      before: { assetId: null, annotations: [], altText: hiddenAlt, decorative: false },
      after: { assetId, annotations: [], altText: "Reviewed description", decorative: false },
    },
  };
  async function outcome(id: string, direction: HistoryDirection, generation = 1, revision = 3): Promise<DocumentAttachmentHistoryStatus> {
    const source = direction === "undo" ? entry.history!.after : entry.history!.before;
    const destination = direction === "undo" ? entry.history!.before : entry.history!.after;
    const clone = new Y.Doc();
    try {
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
      const target = (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
      clone.transact(() => {
        target.set("assetId", destination.assetId);
        const alt = target.get("altText") as Y.Text;
        alt.delete(0, alt.length); alt.insert(0, destination.altText);
      }, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(clone));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { id: contentId, projectId, kind: "document", title: "Guide", revision, generation },
        draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(clone)).toString("base64"),
        operation: {
          operationId: id, stepId, sourceAssetId: source.assetId, assetId: destination.assetId,
          sourceOperationId: entry.sourceOperationId, action: direction, generation: 1, revision: 3,
          stateDigest: await digest(destination), createdAt: entry.createdAt,
        },
      };
    } finally { clone.destroy(); }
  }
  return { contentId, doc, entry, outcome };
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(predicate()).toBe(true);
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, authority = async () => { }, denied = () => { }) {
  return new DraftAttachmentController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, authority, () => true, async () => { }, request, denied);
}

test("attachment inverse preserves reversed nullable orientation and blank or different prior hidden alt", async () => {
  for (const hiddenAlt of ["", "Prior hidden description"]) {
    const f = fixture(hiddenAlt);
    const proposals: DocumentAttachmentHistoryProposal[] = [];
    const request = (async (path: string, body: DocumentAttachmentHistoryProposal) => {
      proposals.push(body);
      return f.outcome(path.split("/").at(-1)!, body.action);
    }) as typeof api;
    const c = controller(f, request);
    try {
      const undone = await c.inverse(f.entry, "undo", f.entry.operationId);
      let draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
      expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, annotations: [], altText: hiddenAlt });
      const redone = await c.inverse(f.entry, "redo", undone.operationId);
      draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
      expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: f.entry.assetId, altText: "Reviewed description" });
      expect(proposals.map(value => value.assetId)).toEqual([f.entry.assetId, null]);
      expect(proposals.map(value => value.expectedOperationId)).toEqual([f.entry.operationId, undone.operationId]);
      expect(redone.sourceAssetId).toBeNull();
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("lost attachment inverse response uses exact GET only and confirms an old-generation receipt without merging", async () => {
  const f = fixture(); const bytes = Y.encodeStateAsUpdate(f.doc);
  const calls: { path: string; body?: unknown }[] = []; let id = "", authorities = 0;
  const request = (async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (body) { id = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    return f.outcome(id, "undo", 2);
  }) as typeof api;
  const c = controller(f, request, async () => { authorities++; });
  try {
    const pending = c.inverse(f.entry, "undo", f.entry.operationId);
    await until(() => c.view.unknown); await c.check();
    expect((await pending).operationId).toBe(id);
    expect(calls.filter(call => call.body)).toHaveLength(1);
    expect(calls[1]!.path).toContain(`/${id}?generation=1&stepId=${f.entry.stepId}&proposalDigest=`);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    expect(authorities).toBe(2);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("attachment exact absence releases the action without replay, while session denial clears it immediately", async () => {
  for (const denied of [false, true]) {
    const f = fixture(); let posts = 0, cleared = 0;
    const request = (async (_path: string, body?: unknown) => {
      if (body) { posts++; throw new ApiError("Lost acknowledgement"); }
      if (denied) throw new ApiError("Session unavailable", 401);
      return { ...await f.outcome("unused", "undo"), operation: null };
    }) as typeof api;
    const c = controller(f, request, async () => { }, () => { cleared++; });
    try {
      const pending = c.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
      await until(() => c.view.unknown); await c.check();
      expect(await pending).toBeInstanceOf(Error); expect(c.view.unknown).toBe(false);
      expect(c.view.conflict).toBe(!denied); expect(posts).toBe(1); expect(cleared).toBe(denied ? 1 : 0);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("malformed attachment inverse identities, immutable digest and actual null or image fields never advance history", async () => {
  for (const direction of ["undo", "redo"] as const) {
    for (const bad of ["source", "destination", "digest-newer", "older", "crop", "role", "missing-null", "marks"] as const) {
      const f = fixture(); const bytes = Y.encodeStateAsUpdate(f.doc);
      const request = (async (path: string) => {
        const value = await f.outcome(path.split("/").at(-1)!, direction, 1, bad === "digest-newer" ? 4 : 3);
        if (bad === "source") value.operation!.sourceAssetId = direction === "undo" ? null : createId();
        if (bad === "destination") value.operation!.assetId = direction === "undo" ? createId() : null;
        if (bad === "digest-newer") value.operation!.stateDigest = "0".repeat(64);
        if (bad === "older") value.content.revision = 2;
        const target = value.draft.sections[0]!.blocks[0]!; if (target.type !== "step") throw new Error();
        if (bad === "crop") Object.assign(target, { crop: null });
        if (bad === "role") Object.assign(target, { decorative: false });
        if (bad === "missing-null") delete (target as Partial<typeof target>).assetId;
        if (bad === "marks") target.annotations = [{ id: createId(), type: "box", x: .1, y: .1, width: .2, height: .2, label: "Unreviewed" }];
        return value;
      }) as typeof api;
      const c = controller(f, request); const pending = c.inverse(f.entry, direction, f.entry.operationId).catch(reason => reason);
      try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes); }
      finally { c.destroy(); await pending; f.doc.destroy(); }
    }
  }
});
