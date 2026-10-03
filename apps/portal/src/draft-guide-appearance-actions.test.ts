import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, deleteDemoScreen, demoScreenPlacement, type DemoDraft } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftGuideAppearanceActions } from "./draft-guide-appearance-actions";
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft("demo", "Demo", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Choose", altText: "Image", sourceUrl: null, click: { x: .25, y: .75 } }]).state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft, screen = draft().chapters[0]!.screens[0]!, id = screen.overlays[0]!.id, map = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(id)!, undo = new ActorDraftUndo(doc), history = new DraftSessionHistory(undo, () => { }), room = { doc, undo, history, denied: false, stale: false, content: { generation: 1 }, demoGuides: { view: { pending: false, unknown: false, conflict: false, error: "" } } }, actions = createDraftGuideAppearanceActions(() => room);
    return { doc, draft, screen, id, map, room, actions, close() { history.destroy(); undo.destroy(); doc.destroy(); } };
}
test("Appearance Apply copies review, changes only proposed fields and makes one native group", () => {
    const f = fixture();
    try {
        const review = f.actions.getGuideAppearanceReview(f.id)!;
        expect(review.appearance).toEqual({ placement: "auto", pointerVisible: true });
        f.doc.transact(() => f.map.set("pointerVisible", false), {});
        const pointer = f.map._map.get("pointerVisible")!.id;
        let writes = 0;
        f.doc.on("afterTransaction", tx => { if (tx.origin === f.room.undo.origin)
            writes++; });
        expect(f.actions.applyGuideAppearance(f.id, review, { placement: "left", pointerVisible: true })).toBe(true);
        expect(f.map.get("bubblePlacement")).toBe("left");
        expect(f.map.get("pointerVisible")).toBe(false);
        expect(f.map._map.get("pointerVisible")!.id).toEqual(pointer);
        expect(writes).toBe(1);
        expect(f.room.history.undo).toHaveLength(1);
        expect(review.appearance.placement).toBe("auto");
        const current = f.actions.getGuideAppearanceReview(f.id)!;
        expect(f.actions.applyGuideAppearance(f.id, current, { ...current.appearance })).toBe(false);
        expect(writes).toBe(1);
        expect(f.room.history.undo).toHaveLength(1);
        current.appearance.placement = "top";
        expect(f.map.get("bubblePlacement")).toBe("left");
    }
    finally {
        f.close();
    }
});
test("Same-field equal overwrite and absent default roundtrip invalidate touched review; untouched peer placement survives pointer Apply", () => {
    const f = fixture();
    try {
        const old = f.actions.getGuideAppearanceReview(f.id)!;
        f.doc.transact(() => { f.map.set("bubblePlacement", "right"); f.map.delete("bubblePlacement"); }, {});
        expect(f.map.has("bubblePlacement")).toBe(false);
        expect(() => f.actions.applyGuideAppearance(f.id, old, { placement: "left", pointerVisible: true })).toThrow("changed");
        const fresh = f.actions.getGuideAppearanceReview(f.id)!;
        f.doc.transact(() => f.map.set("bubblePlacement", "bottom"), {});
        expect(f.actions.applyGuideAppearance(f.id, fresh, { placement: "auto", pointerVisible: false })).toBe(true);
        expect(f.map.get("bubblePlacement")).toBe("bottom");
        expect(f.map.get("pointerVisible")).toBe(false);
        const pointer = f.actions.getGuideAppearanceReview(f.id)!;
        f.doc.transact(() => f.map.set("pointerVisible", false), {});
        expect(() => f.actions.applyGuideAppearance(f.id, pointer, { placement: "bottom", pointerVisible: true })).toThrow("changed");
        expect(f.room.history.undo).toHaveLength(1);
    }
    finally {
        f.close();
    }
});
test("Generation, access, global unresolved lifecycle and hidden owner fences protect appearance; malformed proposals do not write", () => {
    const f = fixture();
    try {
        const review = f.actions.getGuideAppearanceReview(f.id)!, before = Y.encodeStateAsUpdate(f.doc);
        for (const next of [{ placement: "side", pointerVisible: true }, { placement: "auto", pointerVisible: 1 }, { placement: "auto", pointerVisible: true, other: 1 }])
            expect(() => f.actions.applyGuideAppearance(f.id, review, next as any)).toThrow("Invalid");
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        for (const flag of ["pending", "unknown"] as const) {
            f.room.demoGuides.view[flag] = true;
            expect(f.actions.getGuideAppearanceReview(f.id)).toBeNull();
            expect(() => f.actions.applyGuideAppearance(f.id, review, { placement: "left", pointerVisible: false })).toThrow("Resolve");
            f.room.demoGuides.view[flag] = false;
        }
        for (const flag of ["denied", "stale"] as const) {
            f.room[flag] = true;
            expect(f.actions.getGuideAppearanceReview(f.id)).toBeNull();
            f.room[flag] = false;
        }
        f.room.content.generation = 2;
        expect(() => f.actions.applyGuideAppearance(f.id, review, { placement: "left", pointerVisible: false })).toThrow("changed");
        f.room.content.generation = 1;
        deleteDemoScreen(f.doc, f.screen.id, demoScreenPlacement(f.draft(), f.screen.id), {});
        expect(f.actions.getGuideAppearanceReview(f.id)).toBeNull();
        expect(() => f.actions.applyGuideAppearance(f.id, review, { placement: "left", pointerVisible: false })).toThrow();
        expect(f.room.history.undo).toHaveLength(0);
    }
    finally {
        f.close();
    }
});
