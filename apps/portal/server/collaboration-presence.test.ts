import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, decodeDraft, getDocumentBody, insertDocumentText } from "@ossie/shared";
import { draftCursor, presenceColor, stampDraftPresence } from "./collaboration-presence";

test("real nested-body relative positions normalize and identity/style are server stamped", () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const id = insertDocumentText(doc, { sectionId: draft.sections[0]!.id, beforeBlockId: null }, {});
    const fragment = getDocumentBody(doc, id);
    const position = Y.createRelativePositionFromTypeIndex(fragment, 0);
    const cursor = draftCursor(JSON.parse(JSON.stringify({ anchor: position, head: position })));
    expect(cursor!.anchor.type.client).toBe(position.type!.client);
    expect(Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(cursor!.anchor), doc)?.type).toBe(fragment);
    expect(stampDraftPresence({ field: `body:${id}`, cursor, user: { name: "Forged", color: "url(secret)" }, extra: "private prose" }, { user_id: "actor", name: "<Literal name>" }))
      .toEqual({ user: { id: "actor", name: "<Literal name>", color: presenceColor("actor") }, field: `body:${id}`, cursor });
    expect(presenceColor("actor")).toMatch(/^#[0-9a-f]{6}$/);
    expect(draftCursor(null)).toBeNull();
    expect(stampDraftPresence({}, { user_id: "actor", name: "Actor" }).cursor).toBeNull();
  } finally { doc.destroy(); }
});

test("relative positions reject malformed IDs, attributes and unsupported associations", () => {
  const valid = { type: { client: 0xffffffff, clock: Number.MAX_SAFE_INTEGER }, item: null, assoc: -1 };
  expect(draftCursor({ anchor: valid, head: valid })).not.toBeNull();
  for (const position of [null, [], {}, { ...valid, type: null }, { ...valid, type: { client: -1, clock: 0 } },
    { ...valid, type: { client: 0x100000000, clock: 0 } }, { ...valid, type: { client: 1, clock: 1.5 } },
    { ...valid, type: { client: 1, clock: Number.MAX_SAFE_INTEGER + 1 } }, { ...valid, type: { client: 1, clock: 0, extra: 1 } },
    { ...valid, item: { client: 1, clock: -1 } }, { ...valid, tname: "draft" }, { ...valid, assoc: 2 },
    { ...valid, assoc: null }, { ...valid, html: "<img>" }])
    expect(() => draftCursor({ anchor: position, head: valid })).toThrow();
  expect(() => draftCursor({ anchor: valid, head: valid, color: "red" })).toThrow();
  expect(() => stampDraftPresence({ field: "x".repeat(161) }, { user_id: "actor", name: "Actor" })).toThrow();
});
