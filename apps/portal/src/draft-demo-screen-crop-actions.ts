import type * as Y from "yjs";
import type { ActorDraftUndo, DemoScreen, DemoScreenCropOperation, DocumentCrop, } from "@ossie/shared";
import { draftActionsUnresolved, type DraftActionControllers, } from "./draft-actions-state";
import type { DraftDemoScreenCropController } from "./draft-demo-screen-crop-controller";
export type DemoScreenCropScope = { contentId: string; projectId: string; generation: number; roomIdentity: number };
type Room = DraftActionControllers & {
    content: { id: string; projectId: string; generation: number };
    doc: Y.Doc;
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
    const rooms = new WeakMap<Room, { doc: Y.Doc; identity: number }>();
    let sequence = 0;
    function scope(room: Room): DemoScreenCropScope {
        let owner = rooms.get(room);
        if (!owner || owner.doc !== room.doc) {
            owner = { doc: room.doc, identity: ++sequence };
            rooms.set(room, owner);
        }
        return { contentId: room.content.id, projectId: room.content.projectId, generation: room.content.generation, roomIdentity: owner.identity };
    }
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
    function confirmed(room: Room, reviewed: DemoScreenCropScope) {
        if (getRoom() !== room || room.denied || room.stale || JSON.stringify(scope(room)) !== JSON.stringify(reviewed))
            throw new Error("The Draft changed. Reopen its current generation before continuing.");
    }
    return {
        getDemoScreenCropScope(): DemoScreenCropScope | null {
            const room = getRoom();
            return room && !room.denied && !room.stale ? scope(room) : null;
        },
        getDemoScreenCropOperation() {
            const room = getRoom();
            // Local owner decisions need live controller status before React's
            // rendered summary catches up. Never return an old or denied room.
            return room && !room.denied && !room.stale ? { ...room.demoScreenCrops.view } : null;
        },
        async reviewDemoScreenCrop(screenId: string) {
            const room = prepare(), reviewed = scope(room), review = await room.demoScreenCrops.review(screenId);
            confirmed(room, reviewed);
            return { ...review, scope: reviewed };
        },
        async saveDemoScreenCrop(screenId: string, screen: DemoScreen, crop: DocumentCrop | null, revision: number, removeOverlayIds?: string[]) {
            if ("cardKind" in screen)
                throw new Error("Cards do not have screenshots to crop.");
            const room = prepare(), reviewed = scope(room), operation = await room.demoScreenCrops.save(screenId, screen, crop, revision, removeOverlayIds);
            confirmed(room, reviewed);
            room.history.confirmDemoScreenCrop(operation);
            return operation.screenId;
        },
        checkDemoScreenCrop: () => getRoom()?.demoScreenCrops.check(),
        dismissDemoScreenCrop: () => getRoom()?.demoScreenCrops.dismissError(),
    };
}
