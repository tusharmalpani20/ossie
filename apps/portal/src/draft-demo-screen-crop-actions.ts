import type { ActorDraftUndo, DemoScreen, DemoScreenCropOperation, DocumentCrop, } from "@ossie/shared";
import { draftActionsUnresolved, type DraftActionControllers, } from "./draft-actions-state";
import type { DraftDemoScreenCropController } from "./draft-demo-screen-crop-controller";
type Room = DraftActionControllers & {
    denied: boolean;
    stale: boolean;
    undo: ActorDraftUndo;
    history: {
        busy: boolean;
        confirmDemoScreenCrop(operation: DemoScreenCropOperation): void;
    };
    demoScreenCrops: DraftDemoScreenCropController;
};
/** Selection and actor history may only follow a confirmed result in the same room. */
export function createDraftDemoScreenCropActions(getRoom: () => Room | null) {
    function prepare() {
        const room = getRoom();
        if (!room ||
            room.denied ||
            room.stale ||
            room.history.busy ||
            draftActionsUnresolved(room) ||
            room.demoScreenCrops.view.pending ||
            room.demoScreenCrops.view.unknown)
            throw new Error("Resolve the current Draft action first.");
        room.undo.stopCapturing();
        return room;
    }
    function confirmed(room: Room) {
        if (getRoom() !== room || room.denied || room.stale)
            throw new Error("The Draft changed. Reopen its current generation before continuing.");
    }
    return {
        async reviewDemoScreenCrop(screenId: string) {
            const room = prepare(), review = await room.demoScreenCrops.review(screenId);
            confirmed(room);
            return review;
        },
        async saveDemoScreenCrop(screenId: string, screen: DemoScreen, crop: DocumentCrop | null, revision: number) {
            if ("cardKind" in screen)
                throw new Error("Cards do not have screenshots to crop.");
            const room = prepare(), operation = await room.demoScreenCrops.save(screenId, screen, crop, revision);
            confirmed(room);
            room.history.confirmDemoScreenCrop(operation);
            return operation.screenId;
        },
        checkDemoScreenCrop: () => getRoom()?.demoScreenCrops.check(),
        dismissDemoScreenCrop: () => getRoom()?.demoScreenCrops.dismissError(),
    };
}
