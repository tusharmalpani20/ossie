import { validateCtaSaveContent, validateCtaSaveResult } from "./draft-demo-cta-save-result";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { canonicalDemoCtaSaveProposal, validateDemoCtaSave, getDraftCtaSave, demoCtaRecords, type DemoCta, type DemoCtaSave, type DemoCtaSaveProposal, type DemoCtaSaveOperation, type DemoCtaSaveStatus, } from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoCtaSaveHistory = Omit<DemoCtaSaveOperation, "sourceOperationId"> & {
    sourceOperationId: string;
};
import type { StructureView } from "./draft-structure-controller";
const initial: StructureView = {
    pending: false,
    unknown: false,
    conflict: false,
    error: "",
};
/** CTA Save has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoCtaSaveController {
    view = { ...initial };
    private active = true;
    private sequence = 0;
    private attempt: {
        id: string;
        projectId: string;
        screenId: string;
        proposal: DemoCtaSaveProposal;
        resolve: (operation: DemoCtaSaveOperation) => void;
        reject: (reason: Error) => void;
    } | null = null;
    constructor(private readonly contentId: string, private readonly generation: number, private readonly doc: Y.Doc, private readonly provider: HocuspocusProvider, private readonly changed: () => void, private readonly authority: () => Promise<void>, private readonly allowed: () => boolean, private readonly flush: () => Promise<void>, private readonly request: typeof api = api, private readonly denied: () => void = () => { }, private readonly roomCurrent: () => boolean = allowed, private readonly olderGeneration: () => void = () => { }) { }
    private publish() {
        if (this.active)
            this.changed();
    }
    private path(id: string) {
        return `/api/contents/${this.contentId}/demo-cta-save-operations/${id}`;
    }
    private async accept(value: DemoCtaSaveStatus, attempt: NonNullable<DraftDemoCtaSaveController["attempt"]>) {
        if (!this.active || this.attempt !== attempt)
            return;
        value = structuredClone(value);
        validateCtaSaveContent(value.content, this.contentId, attempt.projectId);
        if (value.content.generation !== this.generation)
            this.olderGeneration();
        const operation = value.operation;
        if (operation === null) {
            if (value.content.generation !== this.generation) {
                this.olderGeneration();
                await this.authority();
                throw new Error("Check this CTA Save in its original Draft before reopening.");
            }
            this.attempt = null;
            this.view = {
                ...initial,
                conflict: true,
                error: "This operation has no saved receipt. Review the current CTA settings before another explicit Save.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        const { operation: confirmed, bytes } = validateCtaSaveResult(value, attempt, this.generation);
        if (!this.active || this.attempt !== attempt)
            return;
        if (value.content.generation !== this.generation) {
            // Never resolve an old CTA Save into the facade: authority is asynchronous,
            // so the old room may still look live while that read is in flight.
            this.olderGeneration();
            try {
                await this.authority();
            }
            catch {
                /* The immutable receipt still confirms the earlier outcome. */
            }
            if (!this.active || this.attempt !== attempt)
                return;
            this.attempt = null;
            this.view = {
                ...initial,
                error: "This CTA Save was confirmed in an earlier Draft. Reopen the current Draft.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        if (!this.roomCurrent()) {
            this.attempt = null;
            this.view = {
                ...initial,
                error: "This CTA Save was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
            };
            attempt.reject(new Error(this.view.error));
            this.publish();
            return;
        }
        Y.applyUpdate(this.doc, bytes, this.provider);
        this.attempt = null;
        this.view = { ...initial };
        attempt.resolve(confirmed);
        this.publish();
    }
    private async failure(reason: unknown, attempt: NonNullable<DraftDemoCtaSaveController["attempt"]>, checking: boolean) {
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
            attempt.reject(reason);
        }
        this.view = {
            pending: false,
            unknown: uncertain,
            conflict: !uncertain && reason instanceof ApiError && reason.status === 409,
            error: reason instanceof Error
                ? reason.message
                : "The CTA Save outcome is unconfirmed. Check its status.",
        };
        this.publish();
        if (reason instanceof ApiError &&
            [403, 404, 409, 410].includes(reason.status)) {
            try {
                await this.authority();
            }
            catch {
                /* Preserve the proposal and the original failure. */
            }
        }
    }
    private async send(attempt: NonNullable<DraftDemoCtaSaveController["attempt"]>) {
        try {
            const value = await this.request<DemoCtaSaveStatus>(this.path(attempt.id), attempt.proposal);
            await this.accept(value, attempt);
        }
        catch (reason) {
            await this.failure(reason, attempt, false);
        }
    }
    private async submit(build: (current: ContentReceipt) => DemoCtaSaveProposal | Promise<DemoCtaSaveProposal>) {
        if (!this.active || this.attempt || this.view.pending)
            throw new Error("Resolve the current CTA Save first.");
        const sequence = ++this.sequence;
        this.view = { ...initial, pending: true };
        this.publish();
        try {
            await this.flush();
            const current = structuredClone(await this.request<ContentReceipt>(`/api/contents/${this.contentId}`));
            validateCtaSaveContent(current.content, this.contentId);
            if (!this.active || sequence !== this.sequence)
                throw new Error("The Draft room closed.");
            if (!Number.isSafeInteger(current.content.revision) ||
                current.content.revision < 1 ||
                !Number.isSafeInteger(current.content.generation) ||
                current.content.generation < 1)
                throw new Error("The current Draft revision could not be confirmed.");
            if (current.content.id !== this.contentId ||
                current.content.kind !== "demo" ||
                current.content.generation !== this.generation) {
                if (current.content.generation !== this.generation)
                    this.olderGeneration();
                await this.authority();
                throw new Error("The Draft changed. Reopen its current generation before changing a CTA Save.");
            }
            if (!this.allowed())
                throw new Error("The current Draft needs fresh confirmation.");
            const proposal = await build(current);
            const source = demoCtaRecords(this.doc).find(record => record.id === proposal.ctaId);
            if (!source)
                throw Error("The retained CTA is unavailable. Review the current Draft.");
            if (!this.active || sequence !== this.sequence || !this.allowed())
                throw new Error("The Draft room changed.");
            canonicalDemoCtaSaveProposal({
                contentId: this.contentId,
                ...proposal,
            });
            return await new Promise<DemoCtaSaveOperation>((resolve, reject) => {
                this.attempt = {
                    id: crypto.randomUUID(),
                    projectId: current.content.projectId,
                    screenId: source.screenId,
                    proposal: structuredClone(proposal),
                    resolve,
                    reject,
                };
                void this.send(this.attempt);
            });
        }
        catch (reason) {
            if (this.active && !this.attempt) {
                this.view.pending = false;
                this.view.error =
                    reason instanceof Error
                        ? reason.message
                        : "The CTA Save failed.";
                this.publish();
            }
            if (reason instanceof ApiError && reason.status === 401)
                this.denied();
            else if (reason instanceof ApiError &&
                [403, 404, 409, 410].includes(reason.status)) {
                try {
                    await this.authority();
                }
                catch {
                    /* Keep the original failure. */
                }
            }
            throw reason;
        }
    }
    change(ctaId: string, before: DemoCtaSave, after: DemoCtaSave, expectedRevision: number) {
        const a = validateDemoCtaSave(structuredClone(before)), b = validateDemoCtaSave(structuredClone(after));
        return this.submit(() => ({
            generation: this.generation,
            action: "change",
            ctaId,
            before: a,
            after: b,
            expectedRevision,
            sourceOperationId: null,
            expectedOperationId: null,
        }));
    }
    /** Flush native edits and freeze the current authorized CTA settings for explicit review. */
    async review(ctaId: string) {
        if (!this.active || this.attempt || this.view.pending)
            throw new Error("Resolve the current CTA Save first.");
        const sequence = ++this.sequence;
        this.view = { ...initial, pending: true };
        this.publish();
        try {
            await this.flush();
            const current = structuredClone(await this.request<ContentReceipt>(`/api/contents/${this.contentId}`));
            validateCtaSaveContent(current.content, this.contentId);
            if (!this.active || sequence !== this.sequence)
                throw new Error("The Draft room closed.");
            if (current.content.id !== this.contentId ||
                current.content.kind !== "demo" ||
                current.draft.kind !== "demo" ||
                current.content.generation !== this.generation) {
                if (current.content.generation !== this.generation)
                    this.olderGeneration();
                await this.authority();
                throw new Error("Reopen the current Draft before reviewing a CTA Save.");
            }
            if (!this.allowed() ||
                !Number.isSafeInteger(current.content.revision) ||
                current.content.revision < 1)
                throw new Error("The current Draft needs fresh confirmation.");
            const cta = current.draft.chapters
                .flatMap((chapter) => chapter.screens)
                .flatMap((screen) => screen.overlays)
                .find((overlay): overlay is DemoCta => overlay.type === "cta" && overlay.id === ctaId);
            if (!cta)
                throw new Error("The CTA is no longer available.");
            getDraftCtaSave(this.doc, ctaId);
            const screen = current.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.overlays.some(overlay => overlay.id === ctaId));
            const native = demoCtaRecords(this.doc).find(record => record.id === ctaId);
            if (!screen || native?.screenId !== screen.id)
                throw Error("The CTA owner changed. Review the current Draft.");
            return {
                draft: structuredClone(current.draft),
                cta: structuredClone(cta),
                before: validateDemoCtaSave({ rect: cta.rect, style: cta.style, destination: cta.destination }),
                revision: current.content.revision,
            };
        }
        catch (reason) {
            if (reason instanceof ApiError && reason.status === 401)
                this.denied();
            else if (reason instanceof ApiError &&
                [403, 404, 410].includes(reason.status)) {
                try {
                    await this.authority();
                }
                catch {
                    /* Preserve the read failure. */
                }
            }
            throw reason;
        }
        finally {
            if (this.active && sequence === this.sequence) {
                this.view.pending = false;
                this.publish();
            }
        }
    }
    inverse(entry: DemoCtaSaveHistory, direction: "undo" | "redo", latest: string) {
        const frozen = structuredClone(entry);
        return this.submit(() => ({
            generation: this.generation,
            action: direction,
            ctaId: frozen.ctaId,
            before: direction === "undo" ? frozen.after : frozen.before,
            after: direction === "undo" ? frozen.before : frozen.after,
            expectedRevision: null,
            sourceOperationId: frozen.sourceOperationId,
            expectedOperationId: latest,
        }));
    }
    async check() {
        const attempt = this.attempt;
        if (!this.active || !attempt || this.view.pending)
            return;
        this.view.pending = true;
        this.publish();
        try {
            const value = await this.request<DemoCtaSaveStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
            await this.accept(value, attempt);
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
        this.attempt?.reject(new Error("The Draft room closed."));
        this.attempt = null;
        this.view = { ...initial };
    }
}
