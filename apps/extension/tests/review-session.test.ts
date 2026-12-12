import { afterEach, expect, test } from "bun:test";
import type { CaptureSnapshot } from "../src/capture-ui-types";
import { clearReviewEdits, hasReviewEdits, rememberReview, restoreReview, reviewIdentity } from "../src/review-session";

const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "chrome", original);
  else Reflect.deleteProperty(globalThis, "chrome");
});

function setup() {
  const data: Record<string, unknown> = {};
  const session = {
    async get() { return structuredClone(data); },
    async set(fields: Record<string, unknown>) { Object.assign(data, structuredClone(fields)); },
    async remove(key: string) { delete data[key]; },
  };
  Object.defineProperty(globalThis, "chrome", { value: { storage: { session } }, configurable: true });
  const capture = {
    scope: { origin: "https://example.invalid", instanceId: "one", actorId: "a", organizationId: "org", projectId: "p", kind: "document" },
    session: { id: "session", confirmedCount: 3 },
  } as CaptureSnapshot;
  const items = [1, 2, 3].map(n => {
    const actionId = String(n).padStart(26, "0");
    return { actionId, instruction: "Open", altText: "", source: {
      id: actionId, sequence: n, instruction: "Open", pageTitle: "Private page", sourceUrl: "https://private.invalid",
      viewport: { width: 300, height: 200 }, click: { x: .5, y: .5 }, assetId: "private-asset", capturedAt: "2026-01-01T00:00:00.000Z",
    } };
  });
  const view = { items, removed: [], title: "", summary: "", selected: items[0].actionId, unresolved: null };
  return { data, session, capture, view, identity: reviewIdentity(capture) };
}

test("recovery preserves order, selection and exclusions using fresh authorized sources only", async () => {
  const { data, capture, view, identity } = setup();
  const [a,b,c] = view.items;
  await rememberReview(identity, "document", [{ ...c, instruction: "Edited" }, a], [b], c.actionId);
  expect(JSON.stringify(data)).not.toContain("private");
  c.source.assetId = "replacement";
  const restored = await restoreReview(capture, view);
  expect(restored.items.map(row => row.actionId)).toEqual([c.actionId, a.actionId]);
  expect(restored.items[0].instruction).toBe("Edited");
  expect(restored.items[0].source).toBe(c.source);
  expect(restored.removed).toEqual([b]);
  expect(restored.selected).toBe(c.actionId);
  for (const field of ["actorId", "origin", "instanceId", "organizationId", "projectId", "kind"]) {
    expect(await restoreReview({ ...capture, scope: { ...capture.scope, [field]: "changed" } }, view)).toBe(view);
  }
  expect(await restoreReview({ ...capture, session: { ...capture.session!, id: "new" } }, view)).toBe(view);
  const replaced = { ...view, items: [a, b, { ...c, actionId: "new" }] };
  expect(await restoreReview(capture, replaced)).toBe(replaced);
});

test("a failed remove falls back to clearing the stored review value", async () => {
  const { view, identity, session } = setup();
  await rememberReview(identity, "document", view.items, [], view.selected);
  expect(await hasReviewEdits(identity)).toBe(true);
  session.remove = async () => { throw new Error("unavailable"); };
  await clearReviewEdits();
  expect(await hasReviewEdits(identity)).toBe(false);
});
