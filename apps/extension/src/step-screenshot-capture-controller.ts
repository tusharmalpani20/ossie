import { validateStepScreenshotCaptureHint, validateStepScreenshotCaptureOperation, validateStepScreenshotCaptureTarget, type StepScreenshotCaptureHint, type StepScreenshotCaptureOperation, type StepScreenshotCaptureTarget } from '@ossie/shared';
import type { CaptureAdmission } from './capture-admission';
import type { StepScreenshotCaptureStorage, StepScreenshotCaptureRecoveryScope, StepScreenshotCaptureRecoveryRecord } from './step-screenshot-capture-storage';
import type { StepScreenshotCapturePreparationRecord, StepScreenshotCapturePreparation } from './step-screenshot-capture-preparation';
import type { StepScreenshotCaptureTransport, StepScreenshotCaptureTransportAuthority } from './step-screenshot-capture-transport';
export type StepScreenshotCaptureView = {
    phase: 'empty' | 'prepared' | 'attempted' | 'pending' | 'retry-ready' | 'confirmed';
    operationId?: string;
    target?: StepScreenshotCaptureTarget;
    operation?: StepScreenshotCaptureOperation;
};
export type StepScreenshotCaptureControllerPorts = {
    storage: StepScreenshotCaptureStorage;
    preparation: StepScreenshotCapturePreparation;
    admission: CaptureAdmission;
    transport: Pick<StepScreenshotCaptureTransport, 'reviewTarget' | 'check' | 'submit'>;
    authority: () => Promise<StepScreenshotCaptureTransportAuthority>;
    readHint: (scope: StepScreenshotCaptureRecoveryScope) => Promise<StepScreenshotCaptureHint | null>;
    take: (isCurrent: () => boolean) => Promise<{
        pngDataUrl: string;
        viewport: {
            width: number;
            height: number;
        };
    }>;
    timeoutMs?: number;
    uuid?: () => string;
};
export class StepScreenshotCaptureControllerError extends Error {
    constructor(message: string, public status = 0) { super(message); }
}
type Job = {
    operationId: string | null;
    epoch: number;
    abort: AbortController;
};
function uuid(value: unknown): asserts value is string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        throw new StepScreenshotCaptureControllerError('Choose the original screenshot operation.', 409);
}
function same(a: unknown, b: unknown) { return JSON.stringify(a) === JSON.stringify(b); }
export class StepScreenshotCaptureController {
    private epoch = 0;
    private active: Job | null = null;
    private retryReady: string | null = null;
    constructor(private ports: StepScreenshotCaptureControllerPorts) { }
    private current(job: Job) { return this.active === job && this.epoch === job.epoch && !job.abort.signal.aborted; }
    private assert(job: Job) {
        if (!this.current(job))
            throw new StepScreenshotCaptureControllerError('This screenshot command was retired. Check its original outcome.', 408);
    }
    private wait<T>(job: Job, promise: Promise<T>): Promise<T> {
        return new Promise((resolve, reject) => {
            const abort = () => { job.abort.signal.removeEventListener('abort', abort); reject(new StepScreenshotCaptureControllerError('This screenshot command was interrupted. Check its original outcome.', 408)); };
            if (!this.current(job)) {
                void promise.catch(() => { });
                abort();
                return;
            }
            job.abort.signal.addEventListener('abort', abort, { once: true });
            promise.then(value => { job.abort.signal.removeEventListener('abort', abort); try {
                this.assert(job);
                resolve(value);
            }
            catch (error) {
                reject(error);
            } }, error => { job.abort.signal.removeEventListener('abort', abort); reject(error); });
        });
    }
    private async authority(job: Job): Promise<StepScreenshotCaptureTransportAuthority> {
        this.assert(job);
        const raw = await this.wait(job, this.ports.authority()), scope = raw.scope;
        const keys = ['instanceId', 'origin', 'actorId', 'organizationId', 'projectId'];
        if (!scope || Object.getPrototypeOf(scope) !== Object.prototype || Reflect.ownKeys(scope).length !== keys.length
            || Reflect.ownKeys(scope).some(key => typeof key !== 'string' || !keys.includes(key) || !Object.hasOwn(Object.getOwnPropertyDescriptor(scope, key)!, 'value'))
            || ![scope.instanceId, scope.actorId, scope.organizationId, scope.projectId].every(value => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value))
            || typeof scope.origin !== 'string' || scope.origin.length > 2048 || typeof raw.credential !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw.credential)
            || !Number.isFinite(raw.expiresAt) || raw.expiresAt <= Date.now())
            throw new StepScreenshotCaptureControllerError('Restore the original screenshot authority.', 401);
        const url = new URL(scope.origin);
        if (url.origin !== scope.origin || !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
            throw new StepScreenshotCaptureControllerError('Restore the original screenshot authority.', 401);
        return { scope: { instanceId: scope.instanceId, origin: scope.origin, actorId: scope.actorId, organizationId: scope.organizationId, projectId: scope.projectId }, credential: raw.credential, expiresAt: raw.expiresAt };
    }
    private async fence(job: Job, original: StepScreenshotCaptureTransportAuthority) {
        const now = await this.authority(job);
        if (!same(now, original))
            throw new StepScreenshotCaptureControllerError('The original screenshot authority changed.', 403);
    }
    private scope(scope: StepScreenshotCaptureRecoveryScope, original: StepScreenshotCaptureTransportAuthority) {
        if (!same(scope, original.scope))
            throw new StepScreenshotCaptureControllerError('Restore the original account and Project to resolve this screenshot.', 403);
    }
    private async command(operationId: string | null, work: (job: Job, original: StepScreenshotCaptureTransportAuthority) => Promise<StepScreenshotCaptureView>, cleanup = false): Promise<StepScreenshotCaptureView> {
        if (operationId !== null)
            uuid(operationId);
        if (this.active) {
            if (!cleanup || this.active.operationId !== operationId)
                throw new StepScreenshotCaptureControllerError('Another screenshot command is in progress.', 409);
            this.retire();
        }
        const timeout = this.ports.timeoutMs ?? 30000;
        if (!Number.isInteger(timeout) || timeout < 1 || timeout > 60000)
            throw new StepScreenshotCaptureControllerError('Use a bounded screenshot deadline.');
        const job: Job = { operationId, epoch: ++this.epoch, abort: new AbortController() };
        this.active = job;
        const timer = setTimeout(() => job.abort.abort(), timeout);
        try {
            const original = await this.authority(job);
            const result = await this.wait(job, work(job, original));
            await this.fence(job, original);
            return structuredClone(result);
        }
        catch (error) {
            if (error instanceof StepScreenshotCaptureControllerError)
                throw error;
            const status = typeof (error as {
                status?: unknown;
            })?.status === 'number' ? (error as {
                status: number;
            }).status : 0;
            throw new StepScreenshotCaptureControllerError('The screenshot command could not be confirmed. Check its original outcome before continuing.', status);
        }
        finally {
            clearTimeout(timer);
            job.abort.abort();
            if (this.active === job)
                this.active = null;
        }
    }
    private async local(job: Job, original: StepScreenshotCaptureTransportAuthority) { const record = await this.wait(job, this.ports.storage.read()); await this.fence(job, original); if (record)
        this.scope(record.scope, original); return record; }
    private async prepared(job: Job, original: StepScreenshotCaptureTransportAuthority) { const record = await this.wait(job, this.ports.preparation.read()); await this.fence(job, original); if (record)
        this.scope(record.scope, original); return record; }
    private view(record: StepScreenshotCaptureRecoveryRecord | StepScreenshotCapturePreparationRecord | null): StepScreenshotCaptureView {
        if (!record)
            return { phase: 'empty' };
        if ('recovery' in record)
            return { phase: record.recovery.type === 'confirmed' ? 'confirmed' : this.retryReady === record.operationId ? 'retry-ready' : 'pending', operationId: record.operationId, target: record.target, ...(record.recovery.type === 'confirmed' ? { operation: record.recovery.operation } : {}) };
        return { phase: record.attempted ? 'attempted' : 'prepared', operationId: record.operationId, target: record.hint.target };
    }
    private async currentView(job: Job, original: StepScreenshotCaptureTransportAuthority) { return this.view(await this.local(job, original) ?? await this.prepared(job, original)); }
    private async review(job: Job, original: StepScreenshotCaptureTransportAuthority, target: StepScreenshotCaptureTarget) {
        const response = await this.wait(job, this.ports.transport.reviewTarget(original.scope, target, job.abort.signal));
        await this.fence(job, original);
        const checked = validateStepScreenshotCaptureTarget(response.target);
        if (!checked || !same(checked, target))
            throw new StepScreenshotCaptureControllerError('The original empty Step could not be checked.');
    }
    prepare(): Promise<StepScreenshotCaptureView> {
        const operationId = this.ports.uuid ? this.ports.uuid() : crypto.randomUUID();
        uuid(operationId);
        return this.command(operationId, async (job, original) => this.wait(job, this.ports.admission.stepScreenshot(async () => {
            this.assert(job);
            const prior = await this.prepared(job, original);
            if (prior?.attempted)
                throw new StepScreenshotCaptureControllerError('Check the original attempted screenshot before preparing another.', 409);
            const raw = await this.wait(job, this.ports.readHint({ ...original.scope }));
            await this.fence(job, original);
            const hint = validateStepScreenshotCaptureHint(raw, { origin: original.scope.origin, projectId: original.scope.projectId, actorUserId: original.scope.actorId, organizationId: original.scope.organizationId });
            if (!hint)
                throw new StepScreenshotCaptureControllerError('The original empty Step could not be prepared.');
            await this.review(job, original, hint.target);
            this.assert(job);
            await this.wait(job, this.ports.preparation.prepare(original.scope, hint, operationId, () => this.current(job)));
            await this.fence(job, original);
            this.retryReady = null;
            return { phase: 'prepared' as const, operationId, target: hint.target };
        }, job.abort.signal)));
    }
    state(): Promise<StepScreenshotCaptureView> { return this.command(null, (job, original) => this.currentView(job, original)); }
    take(operationId: string): Promise<StepScreenshotCaptureView> {
        return this.command(operationId, async (job, original) => this.wait(job, this.ports.admission.stepScreenshot(async () => {
            this.assert(job);
            const prepared = await this.prepared(job, original);
            if (!prepared || prepared.operationId !== operationId || prepared.attempted)
                throw new StepScreenshotCaptureControllerError('Prepare the original empty Step before taking its screenshot.', 409);
            await this.review(job, original, prepared.hint.target);
            await this.wait(job, this.ports.preparation.begin(operationId, () => this.current(job)));
            await this.fence(job, original);
            const pixels = await this.wait(job, this.ports.take(() => this.current(job)));
            await this.fence(job, original);
            if (!pixels?.viewport || !Number.isInteger(pixels.viewport.width) || !Number.isInteger(pixels.viewport.height) || pixels.viewport.width < 1 || pixels.viewport.height < 1 || pixels.viewport.width > 32768 || pixels.viewport.height > 32768)
                throw new StepScreenshotCaptureControllerError('The screenshot viewport could not be confirmed.');
            const pending = { version: 1 as const, scope: original.scope, target: prepared.hint.target, operationId, recovery: { type: 'pending' as const, pngDataUrl: pixels.pngDataUrl } };
            await this.wait(job, this.ports.storage.savePending(pending, null, () => this.current(job)));
            await this.fence(job, original);
            return this.submit(job, original, pending);
        }, job.abort.signal)));
    }
    private async submit(job: Job, original: StepScreenshotCaptureTransportAuthority, record: StepScreenshotCaptureRecoveryRecord): Promise<StepScreenshotCaptureView> {
        if (record.recovery.type !== 'pending')
            throw new StepScreenshotCaptureControllerError('Check the original confirmed receipt.', 409);
        const response = await this.wait(job, this.ports.transport.submit(original.scope, record.target, record.operationId, record.recovery.pngDataUrl, job.abort.signal));
        await this.fence(job, original);
        if (typeof response.recovered !== 'boolean')
            throw new StepScreenshotCaptureControllerError('The screenshot reply could not be confirmed.');
        const operation = validateStepScreenshotCaptureOperation(response.operation, { ...original.scope, target: record.target, operationId: record.operationId });
        if (!operation)
            throw new StepScreenshotCaptureControllerError('The original screenshot receipt could not be confirmed.');
        await this.wait(job, this.ports.storage.confirm(record.operationId, operation, () => this.current(job)));
        await this.fence(job, original);
        this.retryReady = null;
        return { phase: 'confirmed', operationId: record.operationId, target: record.target, operation };
    }
    private async recovery(job: Job, original: StepScreenshotCaptureTransportAuthority, operationId: string) {
        const local = await this.local(job, original);
        if (local) {
            if (local.operationId !== operationId)
                throw new StepScreenshotCaptureControllerError('Keep the current original recovery item.', 409);
            return { local, prepared: null, target: local.target };
        }
        const prepared = await this.prepared(job, original);
        if (!prepared || prepared.operationId !== operationId || !prepared.attempted)
            throw new StepScreenshotCaptureControllerError('Check only an original attempted screenshot.', 409);
        return { local: null, prepared, target: prepared.hint.target };
    }
    private async checkRecord(job: Job, original: StepScreenshotCaptureTransportAuthority, operationId: string) {
        const source = await this.recovery(job, original, operationId);
        // Exact status comes before any current-target preflight, including after browser restart.
        const response = await this.wait(job, this.ports.transport.check(original.scope, source.target, operationId, job.abort.signal));
        await this.fence(job, original);
        if (response.operation !== null) {
            const operation = validateStepScreenshotCaptureOperation(response.operation, { ...original.scope, target: source.target, operationId });
            if (!operation)
                throw new StepScreenshotCaptureControllerError('The original screenshot receipt could not be confirmed.');
            if (source.local)
                await this.wait(job, this.ports.storage.confirm(operationId, operation, () => this.current(job)));
            await this.fence(job, original);
            this.retryReady = null;
            return { source, view: { phase: 'confirmed' as const, operationId, target: source.target, operation } };
        }
        if (source.local?.recovery.type === 'confirmed')
            throw new StepScreenshotCaptureControllerError('The confirmed original receipt could not be checked.');
        this.retryReady = source.local ? operationId : null;
        return { source, view: { phase: source.local ? 'retry-ready' as const : 'attempted' as const, operationId, target: source.target } };
    }
    check(operationId: string): Promise<StepScreenshotCaptureView> { return this.command(operationId, async (job, original) => (await this.checkRecord(job, original, operationId)).view); }
    returnToPortal(operationId: string, open: (operation: StepScreenshotCaptureOperation) => Promise<void>): Promise<StepScreenshotCaptureView> {
        return this.command(operationId, async (job, original) => {
            const checked = await this.checkRecord(job, original, operationId);
            if (checked.view.phase !== 'confirmed' || !('operation' in checked.view))
                throw new StepScreenshotCaptureControllerError('Confirm the original screenshot before returning.', 409);
            await this.fence(job, original);
            this.assert(job);
            // Opening is explicit and owned by this deadline. A tab creation
            // already dispatched cannot be retracted; late reads never dispatch it.
            await this.wait(job, open(structuredClone(checked.view.operation)));
            return checked.view;
        });
    }
    retry(operationId: string): Promise<StepScreenshotCaptureView> {
        return this.command(operationId, async (job, original) => {
            const checked = await this.checkRecord(job, original, operationId);
            if (checked.view.phase === 'confirmed')
                return checked.view;
            const record = checked.source.local;
            if (!record || record.recovery.type !== 'pending')
                throw new StepScreenshotCaptureControllerError('No saved pixels exist for this attempted operation. Discard it before a new explicit capture.', 409);
            await this.review(job, original, record.target);
            return this.submit(job, original, record);
        });
    }
    clear(operationId: string): Promise<StepScreenshotCaptureView> { return this.cleanup(operationId, false); }
    discard(operationId: string): Promise<StepScreenshotCaptureView> { return this.cleanup(operationId, true); }
    private cleanup(operationId: string, discard: boolean): Promise<StepScreenshotCaptureView> {
        return this.command(operationId, async (job, original) => {
            const local = await this.local(job, original), prepared = await this.prepared(job, original);
            if (local && local.operationId !== operationId || !local && prepared && prepared.operationId !== operationId)
                throw new StepScreenshotCaptureControllerError('Keep the newer screenshot operation.', 409);
            if (!discard && local?.recovery.type === 'pending')
                throw new StepScreenshotCaptureControllerError('Explicitly discard the original pending pixels before clearing.', 409);
            if (discard && local) {
                await this.wait(job, this.ports.storage.clear(operationId, () => this.current(job)));
                await this.fence(job, original);
            }
            if (prepared?.operationId === operationId) {
                await this.wait(job, this.ports.preparation.clear(operationId, () => this.current(job)));
                await this.fence(job, original);
            }
            this.retryReady = null;
            return this.currentView(job, original);
        }, true);
    }
    retire(): void { this.epoch++; this.active?.abort.abort(); this.active = null; this.retryReady = null; }
}
