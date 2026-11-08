import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { canonicalDemoScreenCropProposal, decodeDraft, setDemoScreenCrop, restoreDemoScreenCrop, type DocumentCrop, validateDemoScreenCropOperation, type DemoDraft, type DemoScreenshotScreen, type DemoScreenCropOperation, type DemoScreenCropProposal, type DemoScreenCropStatus, } from "@ossie/shared";
import { frozenDemoNativeValue } from "./draft-demo-text-note-boundary";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { StructureView } from "./draft-structure-controller";
export type DemoScreenCropHistory = {
    screenId: string;
    sourceOperationId: string;
    before: DemoScreenshotScreen;
    after: DemoScreenshotScreen;
};
const initial: StructureView = {
    pending: false,
    unknown: false,
    conflict: false,
    error: "",
};
function canonical(value: unknown): string {
    if (Array.isArray(value))
        return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object")
        return `{${Object.keys(value)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
            .join(",")}}`;
    return JSON.stringify(value);
}
async function digest(value: DemoScreenshotScreen) {
    return [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)))),
    ]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}
function visible(doc: Y.Doc, id: string): DemoScreenshotScreen {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "demo")
        throw new Error("The Demo source is unavailable.");
    const screen = draft.chapters
        .flatMap((chapter) => chapter.screens)
        .find((screen) => screen.id === id);
    if (!screen || "cardKind" in screen)
        throw new Error("The Screen changed. Review its current source.");
    return screen;
}
function itemId(item: {
    id: {
        client: number;
        clock: number;
    };
} | null | undefined) {
    return item ? `${item.id.client}:${item.id.clock}` : null;
}
type Native = {
    _item?: {
        id: {
            client: number;
            clock: number;
        };
    } | null;
    _map?: Map<string, {
        id: {
            client: number;
            clock: number;
        };
    }>;
    _start?: NativeItem | null;
};
type NativeItem = {
    id: {
        client: number;
        clock: number;
    };
    length: number;
    deleted: boolean;
    right: NativeItem | null;
    content: {
        getContent(): unknown[];
    };
};
/** Visible Item ranges survive harmless Yjs splitting. Rebuilt equal text does not. */
function runs(value: Y.Text | Y.Array<unknown>) {
    const result: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    let item = (value as unknown as Native)._start;
    while (item) {
        if (!item.deleted) {
            const prior = result.at(-1);
            if (prior &&
                prior.client === item.id.client &&
                prior.clock + prior.length === item.id.clock)
                prior.length += item.length;
            else
                result.push({ ...item.id, length: item.length });
        }
        item = item.right;
    }
    return result;
}
/** Compare all retained native ownership, allowing only the declared semantic patch. */
function nativeSignature(doc: Y.Doc, before: DemoScreenshotScreen, after: DemoScreenshotScreen) {
    const beforeIds=new Set(before.overlays.map(overlay=>overlay.id)),afterIds=new Set(after.overlays.map(overlay=>overlay.id));
    const changedIds=new Set([...beforeIds,...afterIds].filter(id=>beforeIds.has(id)!==afterIds.has(id)));
    const lifecycleField=(path:string,key:string)=>path.startsWith('draft/overlays/')&&changedIds.has(path.slice('draft/overlays/'.length))&&['screenId','deleted'].includes(key);
    function retainedOrderRuns(value:Y.Array<unknown>) {
        const result:Array<{client:number;clock:number;length:number}>=[];
        let item=(value as unknown as Native)._start;
        while(item){
            if(!item.deleted)for(const [index,id]of item.content.getContent().entries())if(typeof id!=='string'||!changedIds.has(id)){
                const clock=item.id.clock+index,prior=result.at(-1);
                if(prior&&prior.client===item.id.client&&prior.clock+prior.length===clock)prior.length++;
                else result.push({client:item.id.client,clock,length:1});
            }
            item=item.right;
        }
        return result;
    }
    function visit(value: unknown, path: string): unknown {
        if (value instanceof Y.XmlFragment || value instanceof Y.XmlText)
            return frozenDemoNativeValue(value);
        if (value instanceof Y.Map) {
            const native = value as unknown as Native;
            return {
                id: itemId(native._item),
                type: "map",
                ...(path === `draft/screens/${before.id}` && !Object.hasOwn(after, "crop")
                    ? { clearedCropOwner: itemId(native._map?.get("crop")) }
                    : {}),
                // Absent optional fields retain ownership too. Only this Screen's crop
                // attribute and confirmed lifecycle fields may acquire new scalar Items.
                ownership: [...(native._map ?? [])]
                    .filter(([key]) => !(path === `draft/screens/${before.id}` && key === "crop") && !lifecycleField(path,key))
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, item]) => [key, itemId(item)]),
                entries: [...value]
                    .filter(([key]) => !(path === `draft/screens/${before.id}` && key === "crop"))
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, child]) => [key, lifecycleField(path,key)?null:itemId(native._map?.get(key)), visit(child, `${path}/${key}`)]),
            };
        }
        if (value instanceof Y.Text)
            return {
                id: itemId((value as unknown as Native)._item),
                type: "text",
                text: value.toString(),
                runs: runs(value),
            };
        if (value instanceof Y.Array)
            return {
                id: itemId((value as unknown as Native)._item),
                type: "array",
                values: value.toArray(),
                runs: path===`draft/screens/${before.id}/overlayOrder` && changedIds.size ? retainedOrderRuns(value) : runs(value),
            };
        return value;
    }
    return canonical(visit(doc.getMap("draft"), "draft"));
}
type Attempt = {
    id: string;
    projectId: string;
    proposal: DemoScreenCropProposal;
    before: DemoScreenshotScreen;
    after: DemoScreenshotScreen;
    beforeDigest: string;
    afterDigest: string;
    expectedState: Uint8Array;
    resolve: (operation: DemoScreenCropOperation) => void;
    reject: (reason: Error) => void;
};
/** Frozen full-source review, native retained ownership, and exact GET-only recovery. */
export class DraftDemoScreenCropController {
    view = { ...initial };
    private active = true;
    private sequence = 0;
    private attempt: Attempt | null = null;
    private pendingRead: ((reason: Error) => void) | null = null;
    constructor(private readonly contentId: string, private readonly generation: number, private readonly doc: Y.Doc, private readonly provider: HocuspocusProvider, private readonly changed: () => void, private readonly authority: () => Promise<void>, private readonly allowed: () => boolean, private readonly flush: () => Promise<void>, private readonly request: typeof api = api, private readonly denied: () => void = () => { }, private readonly roomCurrent: () => boolean = allowed, private readonly olderGeneration: () => void = () => { }) { }
    private publish() {
        if (this.active)
            this.changed();
    }
    private path(id: string) {
        return `/api/contents/${this.contentId}/demo-screen-crop-operations/${id}`;
    }
    private assertActive(sequence: number) {
        if (!this.active || sequence !== this.sequence)
            throw new Error("The Draft room closed.");
        if (!this.allowed() || !this.roomCurrent())
            throw new Error("The current Draft needs fresh confirmation.");
    }
    private validateCurrent(current: ContentReceipt) {
        if (!current ||
            !current.content ||
            current.content.id !== this.contentId ||
            current.content.kind !== "demo" ||
            current.draft?.kind !== "demo" ||
            !Number.isSafeInteger(current.content.revision) ||
            current.content.revision < 1 ||
            !Number.isSafeInteger(current.content.generation) ||
            current.content.generation < 1)
            throw new Error("The current Draft could not be confirmed.");
        if (current.content.generation !== this.generation) {
            this.olderGeneration();
            throw new Error("The Draft changed. Reopen its current generation.");
        }
        return current.draft;
    }
    private async fresh(sequence: number) {
        await this.authority();
        this.assertActive(sequence);
        await this.flush();
        this.assertActive(sequence);
        const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
        this.assertActive(sequence);
        this.validateCurrent(current);
        if (canonical(decodeDraft(Y.encodeStateAsUpdate(this.doc))) !==
            canonical(current.draft))
            throw new Error("The Draft changed. Review its current native source.");
        return current;
    }
    private async cancellableFresh(sequence: number) {
        let rejectRead: (reason: Error) => void = () => { };
        const cancellation = new Promise<never>((_resolve, reject) => {
            rejectRead = reject;
        });
        this.pendingRead = rejectRead;
        try {
            return await Promise.race([this.fresh(sequence), cancellation]);
        }
        finally {
            if (this.pendingRead === rejectRead)
                this.pendingRead = null;
        }
    }
    private async refreshAfter(reason: unknown) {
        if (!this.active)
            return;
        if (reason instanceof ApiError && reason.status === 401) {
            this.denied();
            return;
        }
        if (reason instanceof ApiError &&
            [403, 404, 409, 410].includes(reason.status)) {
            try {
                await this.authority();
            }
            catch {
                /* Keep the original outcome. */
            }
        }
    }
    async review(screenId: string): Promise<{
        draft: DemoDraft;
        screen: DemoScreenshotScreen;
        revision: number;
    }> {
        if (!this.active || this.attempt || this.view.pending)
            throw new Error("Resolve the current Screen crop first.");
        const sequence = ++this.sequence;
        this.view = { ...initial, pending: true };
        this.publish();
        try {
            const current = await this.cancellableFresh(sequence), draft = current.draft as DemoDraft;
            const screen = draft.chapters
                .flatMap((chapter) => chapter.screens)
                .find((screen) => screen.id === screenId);
            if (!screen || "cardKind" in screen)
                throw new Error("The Screen changed. Review its current source.");
            return {
                draft: structuredClone(draft),
                screen: structuredClone(screen),
                revision: current.content.revision,
            };
        }
        catch (reason) {
            await this.refreshAfter(reason);
            throw reason;
        }
        finally {
            if (this.active && sequence === this.sequence) {
                this.view.pending = false;
                this.publish();
            }
        }
    }
    private async submit(action: DemoScreenCropProposal["action"], screenId: string, before: DemoScreenshotScreen, target: {
        crop: DocumentCrop | null;
        revision: number;
        removeOverlayIds?: string[];
    } | {
        original: DemoScreenshotScreen;
        sourceOperationId: string;
        latest: string;
    }): Promise<DemoScreenCropOperation> {
        if (!this.active || this.attempt || this.view.pending)
            throw new Error("Resolve the current Screen crop first.");
        const frozenBefore = structuredClone(before), frozenTarget = structuredClone(target);
        const sequence = ++this.sequence;
        let started = false;
        this.view = { ...initial, pending: true };
        this.publish();
        try {
            const current = await this.cancellableFresh(sequence);
            if (frozenBefore.id !== screenId ||
                canonical(visible(this.doc, screenId)) !== canonical(frozenBefore) ||
                ("revision" in frozenTarget &&
                    current.content.revision !== frozenTarget.revision))
                throw new Error("The Screen changed. Review its current source before crop.");
            const scratch = new Y.Doc({ gc: false });
            let after: DemoScreenshotScreen, expectedState: Uint8Array;
            try {
                Y.applyUpdate(scratch, Y.encodeStateAsUpdate(this.doc));
                after =
                    "crop" in frozenTarget
                        ? setDemoScreenCrop(scratch, screenId, frozenBefore, frozenTarget.crop, {}, frozenTarget.removeOverlayIds).after
                        : restoreDemoScreenCrop(scratch, screenId, frozenBefore, frozenTarget.original, {}).after;
                expectedState = Y.encodeStateAsUpdate(scratch);
            }
            finally {
                scratch.destroy();
            }
            const beforeDigest = await digest(frozenBefore), afterDigest = await digest(after);
            this.assertActive(sequence);
            const proposal: DemoScreenCropProposal = {
                generation: this.generation,
                action,
                screenId,
                expectedScreenDigest: beforeDigest,
                crop: "crop" in frozenTarget ? frozenTarget.crop : null,
                ...("removeOverlayIds" in frozenTarget && frozenTarget.removeOverlayIds !== undefined ? {removeOverlayIds:frozenTarget.removeOverlayIds} : {}),
                expectedRevision: "revision" in frozenTarget ? frozenTarget.revision : null,
                sourceOperationId: "sourceOperationId" in frozenTarget
                    ? frozenTarget.sourceOperationId
                    : null,
                expectedOperationId: "latest" in frozenTarget ? frozenTarget.latest : null,
            };
            canonicalDemoScreenCropProposal({
                contentId: this.contentId,
                ...proposal,
            });
            return await new Promise<DemoScreenCropOperation>((resolve, reject) => {
                const attempt: Attempt = {
                    id: crypto.randomUUID(),
                    projectId: current.content.projectId,
                    proposal,
                    before: frozenBefore,
                    after,
                    beforeDigest,
                    afterDigest,
                    expectedState,
                    resolve,
                    reject,
                };
                this.attempt = attempt;
                started = true;
                void this.send(attempt);
            });
        }
        catch (reason) {
            if (!started) {
                if (this.active) {
                    this.view = {
                        ...initial,
                        error: reason instanceof Error
                            ? reason.message
                            : "The Screen crop failed.",
                    };
                    this.publish();
                }
                await this.refreshAfter(reason);
            }
            throw reason;
        }
    }
    save(screenId: string, reviewedScreen: DemoScreenshotScreen, crop: DocumentCrop | null, revision: number, removeOverlayIds?: string[]) {
        return this.submit("save", screenId, reviewedScreen, { crop, revision, ...(removeOverlayIds !== undefined ? {removeOverlayIds} : {}) });
    }
    inverse(entry: DemoScreenCropHistory, direction: "undo" | "redo", latest: string) {
        const frozen = structuredClone(entry);
        return this.submit(direction, frozen.screenId, direction === "undo" ? frozen.after : frozen.before, {
            original: direction === "undo" ? frozen.before : frozen.after,
            sourceOperationId: frozen.sourceOperationId,
            latest,
        });
    }
    private async accept(value: DemoScreenCropStatus, attempt: Attempt, checking = false) {
        if (!this.active || this.attempt !== attempt)
            return;
        if (!value ||
            !value.content ||
            value.content.id !== this.contentId ||
            value.content.projectId !== attempt.projectId ||
            value.content.kind !== "demo" ||
            !Number.isSafeInteger(value.content.generation) ||
            value.content.generation < 1 ||
            !Number.isSafeInteger(value.content.revision) ||
            value.content.revision < 1 ||
            typeof value.stateBase64 !== "string")
            throw new Error("The Screen crop result could not be confirmed.");
        const bytes = Uint8Array.from(atob(value.stateBase64), (char) => char.charCodeAt(0)), decoded = decodeDraft(bytes);
        if (decoded.kind !== "demo" ||
            canonical(decoded) !== canonical(value.draft))
            throw new Error("The saved Draft projection could not be confirmed.");
        const operation = value.operation === null ? null : validateDemoScreenCropOperation(value.operation);
        if (operation === null) {
            if (!checking)
                throw new Error("The Screen crop result could not be confirmed. Check its exact status.");
            const retired = value.content.generation !== this.generation;
            if (retired)
                this.olderGeneration();
            // Authorized exact actor/UUID recovery establishes absence even when the
            // current Draft has moved on. Neither its state nor old history may merge.
            this.attempt = null;
            this.view = {
                ...initial,
                conflict: true,
                error: retired
                    ? "This operation has no saved receipt in the earlier Draft. Reopen the current Draft before another crop."
                    : "This operation has no saved receipt. Review the current Screen before another explicit crop.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        const keys = [
            "operationId",
            "action",
            "screenId",
            "beforeDigest",
            "afterDigest",
            "sourceOperationId",
            "generation",
            "revision",
            "history",
        ];
        if (!operation ||
            Object.keys(operation).length !== keys.length ||
            keys.some((key) => !Object.hasOwn(operation, key)) ||
            operation.operationId !== attempt.id ||
            operation.action !== attempt.proposal.action ||
            operation.screenId !== attempt.proposal.screenId ||
            operation.sourceOperationId !== attempt.proposal.sourceOperationId ||
            operation.generation !== this.generation ||
            !Number.isSafeInteger(operation.revision) ||
            operation.revision < 1 ||
            (attempt.proposal.expectedRevision !== null &&
                operation.revision !== attempt.proposal.expectedRevision + 1) ||
            operation.beforeDigest !== attempt.beforeDigest ||
            operation.afterDigest !== attempt.afterDigest ||
            (value.content.generation === this.generation &&
                value.content.revision < operation.revision))
            throw new Error("The immutable Screen crop receipt could not be confirmed.");
        if (attempt.proposal.action === "save") {
            if (!operation.history ||
                Object.keys(operation.history).length !== 2 ||
                !Object.hasOwn(operation.history, "before") ||
                !Object.hasOwn(operation.history, "after") ||
                canonical(operation.history.before) !== canonical(attempt.before) ||
                canonical(operation.history.after) !== canonical(attempt.after))
                throw new Error("The immutable original Screens could not be confirmed.");
        }
        else if (operation.history !== null)
            throw new Error("The crop inverse receipt could not be confirmed.");
        if (value.content.generation === this.generation &&
            value.content.revision === operation.revision) {
            const candidate = new Y.Doc({ gc: false }), expected = new Y.Doc({ gc: false });
            try {
                Y.applyUpdate(candidate, bytes);
                Y.applyUpdate(expected, attempt.expectedState);
                if (canonical(visible(candidate, operation.screenId)) !==
                    canonical(attempt.after) ||
                    nativeSignature(candidate, attempt.before, attempt.after) !==
                        nativeSignature(expected, attempt.before, attempt.after))
                    throw new Error("The saved Screen native ownership could not be confirmed.");
            }
            finally {
                candidate.destroy();
                expected.destroy();
            }
        }
        if (!this.active || this.attempt !== attempt)
            return;
        if (value.content.generation !== this.generation) {
            this.olderGeneration();
            try {
                await this.authority();
            }
            catch {
                /* The earlier receipt is confirmed. */
            }
            if (!this.active || this.attempt !== attempt)
                return;
            this.attempt = null;
            this.view = {
                ...initial,
                error: "This crop was confirmed in an earlier Draft. Reopen the current Draft.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        if (!this.roomCurrent() || !this.allowed()) {
            this.attempt = null;
            this.view = {
                ...initial,
                error: "The crop was confirmed, but this Draft room is no longer current. Reopen the current Draft.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        Y.applyUpdate(this.doc, bytes, this.provider);
        this.attempt = null;
        this.view = { ...initial };
        attempt.resolve(structuredClone(operation));
        this.publish();
    }
    private async failure(reason: unknown, attempt: Attempt, checking: boolean) {
        if (!this.active || this.attempt !== attempt)
            return;
        if (reason instanceof ApiError && reason.status === 401) {
            this.attempt = null;
            this.view = { ...initial };
            attempt.reject(reason);
            this.denied();
            return;
        }
        const uncertain = checking ||
            !(reason instanceof ApiError) ||
            !reason.status ||
            reason.status >= 500;
        if (!uncertain) {
            this.attempt = null;
            attempt.reject(reason instanceof Error ? reason : new Error("The crop failed."));
        }
        this.view = {
            pending: false,
            unknown: uncertain,
            conflict: !uncertain && reason instanceof ApiError && reason.status === 409,
            error: reason instanceof Error
                ? reason.message
                : "The crop outcome is unconfirmed. Check its status.",
        };
        this.publish();
        await this.refreshAfter(reason);
    }
    private async send(attempt: Attempt) {
        try {
            await this.authority();
            if (!this.active || this.attempt !== attempt)
                return;
            if (!this.allowed() || !this.roomCurrent())
                throw new ApiError("The current Draft needs fresh confirmation.", 409);
            await this.accept(await this.request<DemoScreenCropStatus>(this.path(attempt.id), attempt.proposal), attempt);
        }
        catch (reason) {
            await this.failure(reason, attempt, false);
        }
    }
    async check() {
        const attempt = this.attempt;
        if (!this.active || !attempt || this.view.pending)
            return;
        this.view.pending = true;
        this.publish();
        try {
            await this.authority();
            if (!this.active || this.attempt !== attempt)
                return;
            await this.accept(await this.request<DemoScreenCropStatus>(`${this.path(attempt.id)}?generation=${this.generation}`), attempt, true);
        }
        catch (reason) {
            await this.failure(reason, attempt, true);
        }
        finally {
            if (this.active && this.attempt === attempt) {
                this.view.pending = false;
                this.publish();
            }
        }
    }
    dismissError() {
        if (!this.attempt && !this.view.pending) {
            this.view = { ...initial };
            this.publish();
        }
    }
    destroy() {
        this.active = false;
        this.sequence++;
        this.pendingRead?.(new Error("The Draft room closed."));
        this.pendingRead = null;
        this.attempt?.reject(new Error("The Draft room closed."));
        this.attempt = null;
        this.view = { ...initial };
    }
}
