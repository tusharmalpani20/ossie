import { test, expect } from "bun:test";
import type { DemoDraft, DemoScreenshotScreen } from "@ossie/shared";
import { createDraftDemoScreenCropActions } from "./draft-demo-screen-crop-actions";
function fixture() {
    const calls: string[] = [], screen: DemoScreenshotScreen = { id: "source", title: "Source", assetId: "asset", altText: "Source image", width: 800, height: 600, fit: "contain", overlays: [] }, draft = { kind: "demo", chapters: [] } as unknown as DemoDraft, operation = { screenId: "source" };
    const room = {
        denied: false,
        stale: false,
        undo: {
            stopCapturing: () => {
                calls.push("stop");
            },
        },
        history: {
            busy: false,
            confirmDemoScreenCrop: () => {
                calls.push("history");
            },
        },
        demoScreenCrops: {
            view: { pending: false, unknown: false, conflict: false, error: "" },
            review: async () => {
                calls.push("review");
                return { draft, screen, revision: 3 };
            },
            save: async () => {
                calls.push("save");
                return operation;
            },
            check: () => {
                calls.push("check");
            },
            dismissError: () => {
                calls.push("dismiss");
            },
        },
    };
    let current: typeof room | null = room;
    const actions = createDraftDemoScreenCropActions(() => current as never);
    return {
        room,
        calls,
        screen,
        draft,
        actions,
        setRoom: (next: typeof room | null) => {
            current = next;
        },
    };
}
test("crop actions confirm history only in the same live room and return the retained Screen ID", async () => {
    const f = fixture();
    expect(await f.actions.reviewDemoScreenCrop("source")).toEqual({
        screen: f.screen,
        draft: f.draft,
        revision: 3,
    });
    expect(await f.actions.saveDemoScreenCrop("source", f.screen, { x: .1, y: .2, width: .8, height: .7 }, 3)).toBe("source");
    expect(f.calls).toEqual(["stop", "review", "stop", "save", "history"]);
});
test("unresolved crop, cross-family action, history, denied and stale rooms block submission", async () => {
    for (const blocked of [
        "pending",
        "unknown",
        "history",
        "denied",
        "stale",
        "other",
    ]) {
        const f = fixture();
        if (blocked === "pending" || blocked === "unknown")
            f.room.demoScreenCrops.view[blocked] = true;
        else if (blocked === "history")
            f.room.history.busy = true;
        else if (blocked === "other")
            Object.assign(f.room, { demoScreens: { view: { pending: true } } });
        else
            f.room[blocked as "denied" | "stale"] = true;
        await expect(f.actions.reviewDemoScreenCrop("source")).rejects.toThrow("Resolve");
        expect(f.calls).toEqual([]);
    }
});
test("late completion after room crop registers no history", async () => {
    const f = fixture();
    f.room.demoScreenCrops.save = async () => {
        f.setRoom(null);
        return { screenId: "source" };
    };
    await expect(f.actions.saveDemoScreenCrop("source", f.screen, null, 3)).rejects.toThrow("Draft changed");
    expect(f.calls).toEqual(["stop"]);
});
test("Check and dismiss address the current controller without registering history themselves", () => {
    const f = fixture();
    f.actions.checkDemoScreenCrop();
    f.actions.dismissDemoScreenCrop();
    expect(f.calls).toEqual(["check", "dismiss"]);
    f.setRoom(null);
    f.actions.checkDemoScreenCrop();
    expect(f.calls).toHaveLength(2);
});
