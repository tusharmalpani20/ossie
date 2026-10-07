import { canonicalCaptureRedactionProposal, validateCaptureRedactionProposal, validateCaptureRedactionOperation, validateCaptureDestination, validateCaptureFinishDestinationReview, type CaptureDestination, type CaptureFinishDestinationReview } from "@ossie/shared";
import { CaptureStorage, CaptureStorageError } from './capture-storage';
import type { CaptureRecord, CaptureScope, ServerCaptureReceipt, PageBinding, CapturePageEvent, PageSnapshot } from './capture-types';
import type { CaptureState, CaptureFinishProposal, CaptureActionPage } from './capture-ui-types';
import { CaptureError, CaptureTransport, captureId } from './capture-transport';
import { CapturePageError, currentTab, bindCapturePage, setCapturePageEnabled, capturePagePixels } from './capture-page';
type Driver = {
    currentTab: typeof currentTab;
    bindCapturePage: typeof bindCapturePage;
    setCapturePageEnabled: typeof setCapturePageEnabled;
    capturePagePixels: typeof capturePagePixels;
};
const driver: Driver = { currentTab, bindCapturePage, setCapturePageEnabled, capturePagePixels };
function bindingNonce() { return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const errorMessage = (error: unknown) => error instanceof CaptureError || error instanceof CaptureStorageError || error instanceof CapturePageError ? error.message.slice(0, 1000) : 'Browser capture could not be confirmed. Check access to the original tab and instance.';
const sessionPath = (record: CaptureRecord) => `/api/extension/capture-sessions/${record.serverReceipt!.id}`;
function receipt(record: CaptureRecord, value: ServerCaptureReceipt) {
    if (!value || !captureId(value.id) || record.serverReceipt && value.id !== record.serverReceipt.id || value.instanceId !== record.scope.instanceId || value.origin !== record.scope.origin || value.organizationId !== record.scope.organizationId || value.projectId !== record.scope.projectId || value.kind !== record.scope.kind || !Number.isSafeInteger(value.revision) || value.revision < 1 || !Number.isSafeInteger(value.confirmedCount) || value.confirmedCount < 0)
        throw new CaptureError('The original Capture Session could not be confirmed.');
    let original: CaptureDestination, received: CaptureDestination;
    try { original = validateCaptureDestination(record.scope.destination ?? { type: 'new', kind: record.scope.kind });
      received = validateCaptureDestination(value.destination ?? { type: 'new', kind: value.kind }); }
    catch { throw new CaptureError('The original Capture Session destination could not be confirmed.'); }
    if (JSON.stringify(original) !== JSON.stringify(received)) throw new CaptureError('The original Capture Session destination changed.');
    return structuredClone(value);
}
/** Network work cannot own the local recording gate: Pause invalidates it synchronously. */
export class CaptureController {
    private epoch = 0;
    private binding: PageBinding | null = null;
    private target: {
        tabId: number;
        windowId: number;
    } | null = null;
    private flight = false;
    private recording = false;
    private work: Promise<unknown> = Promise.resolve();
    private local: Promise<unknown> = Promise.resolve();
    private initialized = false;
    private shortcut: string | null = null;
    constructor(private storage: CaptureStorage, private transport: CaptureTransport, private startScope: (kind: 'document' | 'demo') => Promise<CaptureScope>, private browser: Driver = driver) { }
    private queue<T>(job: () => Promise<T>): Promise<T> { const next = this.work.then(job); this.work = next.catch(() => { }); return next; }
    private async read() {
        if (!this.initialized) {
            this.initialized = true;
            const value = await this.storage.read({ restart: true });
            if (value?.localState === 'recording') {
                value.localState = 'paused';
                await this.storage.save(value, value.createOperationId);
            }
        }
        return this.storage.read();
    }
    private patch(identity: string, change: (record: CaptureRecord) => void) {
        const next = this.local.then(async () => { const value = await this.read(); if (!value || value.createOperationId !== identity)
            throw new CaptureError('This capture changed. Check its current state.'); change(value); await this.storage.save(value, identity); return value; });
        this.local = next.catch(() => { });
        return next;
    }
    async blocked() { const record = await this.read(); return !!record && record.localState !== 'saved'; }
    setShortcut(shortcut: string | null) { this.shortcut = shortcut; }
    async state(): Promise<CaptureState> {
        const value = await this.read();
        if (!value)
            return null;
        return { scope: value.scope, session: value.serverReceipt, status: value.finish ? 'finalizing' : !value.serverReceipt ? 'starting' : this.recording ? 'recording' : value.localState === 'recording' ? 'paused' : value.localState, pending: !!value.pendingAction, finishUnknown: !!value.finish, error: value.error, shortcut: this.shortcut, saved: value.saved,
            ...(Object.hasOwn(value, 'redaction') ? { redaction: structuredClone(value.redaction!) } : {}) };
    }
    private stopLocal() {
        this.recording = false;
        this.epoch++;
        if (this.binding)
            void this.browser.setCapturePageEnabled(this.binding, false).catch(() => { });
    }
    async interrupt(message: string) {
        this.stopLocal();
        const value = await this.read();
        if (!value || value.localState === 'saved')
            return;
        await this.patch(value.createOperationId, record => { record.localState = 'interrupted'; record.error = message; });
    }
    tabChanged(tabId: number, windowId?: number) {
        if (this.recording && this.target && (tabId !== this.target.tabId || windowId !== undefined && windowId !== this.target.windowId))
            void this.interrupt('The active tab changed. Capture paused before collecting another action.').catch(() => { });
    }
    tabUpdated(tabId: number, change: {
        status?: string;
        url?: string;
    }) {
        if (this.recording && this.target?.tabId === tabId && (change.status === 'loading' || change.url))
            void this.interrupt('The page navigated. Reopen Ossie on this tab and Resume after checking access.').catch(() => { });
    }
    tabRemoved(tabId: number) { if (this.target?.tabId === tabId)
        void this.interrupt('The capture tab closed. Review confirmed steps and check any pending action.').catch(() => { }); }
    trusted(sender: chrome.runtime.MessageSender, nonce: unknown) {
        const b = this.binding;
        return !!b && sender.id === chrome.runtime.id && sender.tab?.id === b.tabId && sender.tab.windowId === b.windowId && sender.frameId === 0 && sender.documentId === b.documentId && nonce === b.nonce;
    }
    heartbeat(sender: chrome.runtime.MessageSender, nonce: unknown) { return { recording: this.trusted(sender, nonce) && this.recording }; }
    async event(message: CapturePageEvent, sender: chrome.runtime.MessageSender) {
        if (!this.trusted(sender, message.nonce))
            throw new CaptureError('This page is not bound to the capture.');
        if (message.event === 'pause')
            return this.pause();
        if (!this.recording || !this.binding)
            throw new CaptureError('Capture is paused.');
        if (this.flight) {
            await this.interrupt('Another action arrived while a screenshot was saving. Capture paused; check the pending action before Resume.');
            throw new CaptureError('Capture paused while the earlier action is being checked.');
        }
        this.flight = true;
        const epoch = this.epoch, binding = this.binding;
        try {
            const value = await this.read();
            if (!value?.serverReceipt || value.pendingAction || value.finish || value.redaction?.pending)
                throw new CaptureError('Resolve the pending capture before recording another action.');
            if (value.serverReceipt.confirmedCount >= 200)
                throw new CaptureError('This capture reached 200 actions. Review and Finish before starting another.');
            const metadata = message.metadata, snapshot: PageSnapshot = message.snapshot;
            if (!metadata || metadata.sourceUrl !== snapshot?.href || metadata.viewport.width !== snapshot.viewport.width || metadata.viewport.height !== snapshot.viewport.height)
                throw new CaptureError('The page metadata changed before capture.');
            const pngDataUrl = await this.browser.capturePagePixels(binding, snapshot, () => this.recording && this.epoch === epoch);
            if (!this.recording || epoch !== this.epoch)
                throw new CaptureError('The screenshot was interrupted before submission.');
            const pending = { operationId: crypto.randomUUID(), metadata, pngDataUrl };
            await this.patch(value.createOperationId, record => { record.pendingAction = pending; record.error = null; });
            // Persisted immutable bytes precede every request; only a confirmed receipt removes them.
            if (!this.recording || epoch !== this.epoch)
                throw new CaptureError('Capture paused before upload. Check the retained pending action before retrying.');
            await this.queue(() => this.submitPending(value.createOperationId, false));
            return this.state();
        }
        catch (error) {
            await this.interrupt(errorMessage(error));
            throw error;
        }
        finally {
            this.flight = false;
        }
    }
    private async loadSession(record: CaptureRecord) {
        const response = await this.transport.json<{
            captureSession: ServerCaptureReceipt;
        }>(record.scope, sessionPath(record));
        const current = receipt(record, response.captureSession);
        return this.patch(record.createOperationId, value => { value.serverReceipt = current; });
    }
    private async transition(record: CaptureRecord, action: 'pause' | 'resume' | 'discard') {
        record = await this.loadSession(record);
        if (record.serverReceipt!.state === 'finished' || record.serverReceipt!.state === 'expired')
            throw new CaptureError('This Capture Session can no longer record. Check Finish or discard local recovery.', 410);
        const response = await this.transport.json<{
            captureSession: ServerCaptureReceipt;
        }>(record.scope, sessionPath(record) + '/' + action, { revision: record.serverReceipt!.revision });
        const current = receipt(record, response.captureSession);
        return this.patch(record.createOperationId, value => { value.serverReceipt = current; });
    }
    async start(kind: unknown, destination?: unknown) {
        if (kind !== 'document' && kind !== 'demo')
            throw new CaptureError('Choose Document or Demo capture.');
        let selected: CaptureDestination | undefined;
        if (destination !== undefined) {
            try { selected = validateCaptureDestination(destination); } catch { throw new CaptureError('Review a valid capture destination.', 422); }
            if (selected.kind !== kind) throw new CaptureError('The capture destination kind changed.', 422);
        }
        return this.queue(async () => {
            if (await this.read())
                throw new CaptureError('Resolve the current capture before starting another.');
            const scope = structuredClone(await this.startScope(kind));
            if (scope.kind !== kind || (!selected && scope.destination?.type === 'existing'))
                throw new CaptureError('Review the original capture destination before Start.', 409);
            if (selected) scope.destination = selected;
            const tab = await this.browser.currentTab();
            const bound = await this.browser.bindCapturePage(tab.id, tab.windowId, bindingNonce());
            this.binding = bound.binding;
            this.target = { tabId: tab.id, windowId: tab.windowId };
            const value: CaptureRecord = { version: 1, scope, createOperationId: crypto.randomUUID(), serverReceipt: null, localState: 'paused', pendingAction: null, finish: null, saved: null, error: null };
            await this.storage.save(value, null);
            const epoch = this.epoch;
            try {
                const response = await this.transport.json<{
                    captureSession: ServerCaptureReceipt;
                }>(scope, `/api/extension/projects/${scope.projectId}/capture-sessions`, scope.destination ? { operationId: value.createOperationId, destination: scope.destination } : { operationId: value.createOperationId, kind });
                value.serverReceipt = receipt(value, response.captureSession);
                await this.patch(value.createOperationId, record => { record.serverReceipt = value.serverReceipt; });
                if (epoch !== this.epoch)
                    return this.state();
                await this.browser.setCapturePageEnabled(this.binding, true);
                if (epoch !== this.epoch) {
                    await this.browser.setCapturePageEnabled(this.binding, false);
                    return this.state();
                }
                this.recording = true;
                await this.patch(value.createOperationId, record => { record.localState = 'recording'; });
                return this.state();
            }
            catch (error) {
                await this.interrupt(errorMessage(error));
                throw error;
            }
        });
    }
    async pause() {
        this.stopLocal();
        const value = await this.read();
        if (!value)
            return null;
        await this.patch(value.createOperationId, record => { record.localState = 'paused'; record.error = null; });
        return this.queue(async () => {
            const fresh = await this.read();
            if (!fresh?.serverReceipt || fresh.pendingAction || fresh.finish || fresh.redaction?.pending)
                return this.state();
            try {
                await this.transition(fresh, 'pause');
                return this.state();
            }
            catch (error) {
                await this.interrupt(errorMessage(error));
                throw error;
            }
        });
    }
    private async submitPending(identity: string, checkFirst: boolean) {
        let value = await this.read();
        if (!value || value.createOperationId !== identity || !value.pendingAction || !value.serverReceipt)
            return;
        const pending = value.pendingAction, path = sessionPath(value) + '/actions/' + pending.operationId;
        let response: {
            action: {
                id: string;
                assetId: string;
                captureSessionId: string;
                projectId: string;
            } | null;
            confirmedCount: number;
        };
        if (checkFirst) {
            response = await this.transport.json(value.scope, path);
            if (response.action) {
                await this.confirmAction(value, response);
                return;
            }
            value = await this.loadSession(value);
            if (value.serverReceipt!.state === 'paused')
                value = await this.transition(value, 'resume');
            if (value.serverReceipt!.state !== 'active')
                throw new CaptureError('This session cannot accept its pending action. Explicit discard remains available.', 410);
        }
        const comma = pending.pngDataUrl.indexOf(','), binary = atob(pending.pngDataUrl.slice(comma + 1)), bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++)
            bytes[i] = binary.charCodeAt(i);
        const form = new FormData();
        form.set('metadata', JSON.stringify(pending.metadata));
        form.set('screenshot', new Blob([bytes], { type: 'image/png' }), 'capture.png');
        response = await this.transport.json(value.scope, path, form);
        await this.confirmAction(value, response);
    }
    private async confirmAction(value: CaptureRecord, response: {
        action: {
            id: string;
            assetId: string;
            captureSessionId: string;
            projectId: string;
        } | null;
        confirmedCount: number;
    }) {
        if (!response.action || !captureId(response.action.id) || !captureId(response.action.assetId) || response.action.captureSessionId !== value.serverReceipt!.id || response.action.projectId !== value.scope.projectId || !Number.isSafeInteger(response.confirmedCount) || response.confirmedCount < 1)
            throw new CaptureError('The action and media association could not be confirmed.');
        await this.patch(value.createOperationId, record => { record.pendingAction = null; record.serverReceipt!.confirmedCount = response.confirmedCount; if (this.recording)
            record.error = null; });
        await this.loadSession(value);
    }
    async check() {
        this.stopLocal();
        return this.queue(async () => {
            let value = await this.read();
            if (!value)
                return null;
            try {
                if (value.finish)
                    return this.checkFinishNow(value);
                if (value.redaction?.pending)
                    return await this.checkRedactionNow(value);
                if (!value.serverReceipt) {
                    const path = `/api/extension/projects/${value.scope.projectId}`;
                    let response = await this.transport.json<{
                        captureSession: ServerCaptureReceipt | null;
                    }>(value.scope, path + '/capture-operations/' + value.createOperationId);
                    if (!response.captureSession) {
                        // An omitted destination would create new Content, not recover the frozen target.
                        if (value.scope.destination?.type === 'existing')
                            throw new CaptureError('The original existing destination could not be confirmed. Keep its recovery item paused.', 409);
                        response = await this.transport.json(value.scope, path + '/capture-sessions', { operationId: value.createOperationId, kind: value.scope.kind });
                    }
                    const current = receipt(value, response.captureSession!);
                    value = await this.patch(value.createOperationId, record => { record.serverReceipt = current; });
                }
                if (value.pendingAction)
                    await this.submitPending(value.createOperationId, true);
                value = (await this.read())!;
                if (value.serverReceipt!.state === 'active')
                    await this.transition(value, 'pause');
                await this.patch(value.createOperationId, record => { record.localState = 'paused'; record.error = null; });
                return this.state();
            }
            catch (error) {
                if (value.redaction?.pending) await this.redactionError(value, error);
                else await this.interrupt(errorMessage(error));
                throw error;
            }
        });
    }
    async resume() {
        return this.queue(async () => {
            let value = await this.read();
            if (!value?.serverReceipt || value.pendingAction || value.finish || value.saved || value.redaction?.pending)
                throw new CaptureError('Check pending work before Resume.');
            if (!this.target)
                throw new CaptureError('Recording authority ended when the browser worker restarted. Review and Finish recovered steps, or discard and start a new capture on this tab.');
            const tab = await this.browser.currentTab();
            if (tab.id !== this.target.tabId || tab.windowId !== this.target.windowId)
                throw new CaptureError('Reopen Ossie on the original capture tab before Resume.');
            const bound = await this.browser.bindCapturePage(tab.id, tab.windowId, bindingNonce());
            this.binding = bound.binding;
            const epoch = this.epoch;
            try {
                value = await this.transition(value, 'resume');
                if (epoch !== this.epoch)
                    return this.state();
                await this.browser.setCapturePageEnabled(this.binding, true);
                if (epoch !== this.epoch) {
                    await this.browser.setCapturePageEnabled(this.binding, false);
                    return this.state();
                }
                this.recording = true;
                await this.patch(value.createOperationId, record => { record.localState = 'recording'; record.error = null; });
                return this.state();
            }
            catch (error) {
                await this.interrupt(errorMessage(error));
                throw error;
            }
        });
    }
    async review() { if ((await this.read())?.redaction?.pending) throw new CaptureError('Check the pending redaction before review.'); await this.pause(); const value = await this.read(); if (!value?.serverReceipt || value.pendingAction || value.finish || value.redaction?.pending)
        throw new CaptureError('Check the pending action before review.'); await this.patch(value.createOperationId, record => { record.localState = 'reviewing'; }); return this.state(); }
    async actions(page: unknown) {
        const value = await this.read();
        if (!value?.serverReceipt)
            throw new CaptureError('Check the Capture Session first.');
        const number = Number(page || 1);
        if (!Number.isSafeInteger(number) || number < 1 || number > 8)
            throw new CaptureError('Choose a valid review page.');
        const result = await this.transport.json<CaptureActionPage>(value.scope, sessionPath(value) + `/actions?page=${number}&pageSize=25`);
        if (!Array.isArray(result.items) || result.items.length > 25 || !Number.isSafeInteger(result.total) || result.total < 0 || result.total > 200 || result.totalAll !== result.total || result.pageSize !== 25 || !Number.isSafeInteger(result.page) || result.page < 1)
            throw new CaptureError('The complete bounded capture review could not be confirmed.');
        const items = result.items.map(action => {
            // Server metadata uses ISO UTC; reject missing/rolled-over/noncanonical dates.
            if (typeof action.capturedAt !== 'string' || action.capturedAt.length > 40 || !Number.isFinite(Date.parse(action.capturedAt)) || new Date(action.capturedAt).toISOString() !== action.capturedAt)
                throw new CaptureError('A confirmed capture event time could not be validated.');
            if (!captureId(action.id) || !captureId(action.assetId) || !Number.isSafeInteger(action.sequence) || action.sequence < 1 || typeof action.instruction !== 'string' || action.instruction.length > 1000 || typeof action.pageTitle !== 'string' || action.pageTitle.length > 255 || !action.viewport || !action.click || ![action.viewport.width, action.viewport.height].every(size => Number.isSafeInteger(size) && size > 0 && size <= 32768) || ![action.click.x, action.click.y].every(point => Number.isFinite(point) && point >= 0 && point <= 1))
                throw new CaptureError('A confirmed capture action could not be validated.');
            if (action.sourceUrl !== null) {
                try {
                    const source = new URL(action.sourceUrl);
                    if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password || source.search || source.hash || source.href.length > 2048)
                        throw new Error();
                }
                catch {
                    throw new CaptureError('A confirmed source address could not be validated.');
                }
            }
            return { capturedAt: action.capturedAt, id: action.id, assetId: action.assetId, sequence: action.sequence, instruction: action.instruction, pageTitle: action.pageTitle, sourceUrl: action.sourceUrl, viewport: { width: action.viewport.width, height: action.viewport.height }, click: { x: action.click.x, y: action.click.y } };
        });
        return { items, total: result.total, totalAll: result.totalAll, page: result.page, pageSize: 25 };
    }
    async preview(actionId: unknown, redactionOperationId?: unknown) {
        const value = await this.read();
        if (!value?.serverReceipt || !captureId(actionId)) throw new CaptureError('Choose a confirmed screenshot.');
        if (redactionOperationId !== undefined) {
            const result = value.redaction?.results.find(row => row.operationId === redactionOperationId && row.actionId === actionId && row.captureSessionId === value.serverReceipt!.id);
            if (!result) throw new CaptureError('Choose a confirmed redaction for this screenshot.', 422);
            return this.transport.preview(value.scope, value.serverReceipt.id, actionId, result.operationId);
        }
        return this.transport.preview(value.scope, value.serverReceipt.id, actionId);
    }
    async createRedaction(expectedSessionId: unknown, proposal: unknown): Promise<CaptureState> {
        if (!captureId(expectedSessionId)) throw new CaptureError('Check the original Capture Session.', 422);
        let reviewed;
        try { reviewed = validateCaptureRedactionProposal(proposal); }
        catch { throw new CaptureError('Review a valid confirmed redaction region.', 422); }
        return this.queue(async () => {
            let value = await this.read();
            if (!value?.serverReceipt || value.serverReceipt.id !== expectedSessionId || value.localState !== 'reviewing' || this.recording
                || value.pendingAction || value.finish || value.saved || value.redaction?.pending)
                throw new CaptureError('Resolve pending work and review the original capture before creating a redaction.', 409);
            value = await this.loadSession(value);
            if (!['active', 'paused'].includes(value.serverReceipt!.state) || Date.parse(value.serverReceipt!.recoveryDeadline) <= Date.now())
                throw new CaptureError('The original Capture Session can no longer create redactions.', 410);
            this.stopLocal();
            const pending = { operationId: crypto.randomUUID(), proposal: reviewed };
            value = await this.patch(value.createOperationId, record => {
                if (record.serverReceipt?.id !== expectedSessionId || record.redaction?.pending || record.finish || record.pendingAction || record.saved || record.localState !== 'reviewing')
                    throw new CaptureError('The original capture review changed.', 409);
                record.redaction = { pending, results: record.redaction?.results ?? [] }; record.error = null;
            });
            let response;
            try {
                response = await this.transport.createRedaction(value.scope, expectedSessionId, pending.operationId, structuredClone(pending.proposal));
            } catch (error) {
                if (error instanceof CaptureError && [409, 422].includes(error.status)) {
                    try { return await this.checkRedactionNow(value); }
                    catch (checkError) { await this.redactionError(value, checkError); throw checkError; }
                }
                await this.redactionError(value, error); throw error;
            }
            try { await this.acceptRedaction(value, response.operation); return this.state(); }
            catch (error) { await this.redactionError(value, error); throw error; }
        });
    }
    private async redactionError(value: CaptureRecord, _error: unknown) {
        await this.patch(value.createOperationId, record => {
            if (JSON.stringify(record.redaction?.pending) !== JSON.stringify(value.redaction?.pending)) throw new CaptureError('This redaction recovery changed.', 409);
            // Server or device diagnostics can contain private credentials/URLs. Only
            // fixed recovery guidance is persisted and projected to later state reads.
            record.error = 'The redaction result could not be confirmed. Check the original capture and your access before creating another copy.';
        });
    }
    private async acceptRedaction(value: CaptureRecord, operation: unknown) {
        const pending = value.redaction!.pending!, sessionId = value.serverReceipt!.id;
        const canonical = canonicalCaptureRedactionProposal({ captureSessionId: sessionId, ...pending.proposal });
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
        const proposalDigest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
        const result = validateCaptureRedactionOperation(operation, { operationId: pending.operationId, captureSessionId: sessionId,
            actionId: pending.proposal.actionId, sourceAssetId: pending.proposal.sourceAssetId, proposalDigest });
        if (!result) throw new CaptureError('The exact redaction result could not be confirmed.');
        return this.patch(value.createOperationId, record => {
            if (record.serverReceipt?.id !== sessionId || JSON.stringify(record.redaction?.pending) !== JSON.stringify(pending))
                throw new CaptureError('This redaction recovery changed.', 409);
            record.redaction = { pending: null, results: [...record.redaction!.results.filter(row => row.actionId !== result.actionId), result] };
            record.localState = 'reviewing'; record.error = null;
        });
    }
    private async checkRedactionNow(value: CaptureRecord): Promise<CaptureState> {
        const pending = value.redaction?.pending;
        if (!pending || !value.serverReceipt) return this.state();
        const response = await this.transport.checkRedaction(value.scope, value.serverReceipt.id, pending.operationId, structuredClone(pending.proposal));
        if (response.operation === null) {
            await this.patch(value.createOperationId, record => {
                if (record.serverReceipt?.id !== value.serverReceipt!.id || JSON.stringify(record.redaction?.pending) !== JSON.stringify(pending))
                    throw new CaptureError('This redaction recovery changed.', 409);
                record.redaction!.pending = null; record.localState = 'reviewing';
                record.error = 'This redaction was not created. Review the region before another explicit Create.';
            });
        } else await this.acceptRedaction(value, response.operation);
        return this.state();
    }
    async checkRedaction(expectedSessionId: unknown): Promise<CaptureState> {
        if (!captureId(expectedSessionId)) throw new CaptureError('Check the original Capture Session.', 422);
        return this.queue(async () => {
            const value = await this.read();
            if (!value?.serverReceipt || value.serverReceipt.id !== expectedSessionId) throw new CaptureError('Check the original Capture Session.', 409);
            if (!value.redaction?.pending) return this.state();
            this.stopLocal();
            try { return await this.checkRedactionNow(value); }
            catch (error) { await this.redactionError(value, error); throw error; }
        });
    }
    private acceptFinish(value: CaptureRecord, response: {
        content: {
            id: string;
            projectId: string;
            kind: string;
            title: string;
        };
        captureSession?: ServerCaptureReceipt;
    }) {
        const content = response.content;
        if (!content || !captureId(content.id) || content.projectId !== value.scope.projectId || content.kind !== value.scope.kind || typeof content.title !== 'string' || content.title.length > 255)
            throw new CaptureError('The finished Draft could not be confirmed.');
        if (value.scope.destination?.type === 'existing' && content.id !== value.scope.destination.contentId)
            throw new CaptureError('The Finish result does not belong to the original Draft.');
        return this.patch(value.createOperationId, record => { if (response.captureSession)
            record.serverReceipt = receipt(record, response.captureSession); record.saved = { id: content.id, kind: record.scope.kind, title: content.title, portalPath: `/projects/${record.scope.projectId}?view=${record.scope.kind === 'document' ? 'documents' : 'demos'}&contentId=${content.id}` }; record.finish = null; record.pendingAction = null; delete record.redaction; record.localState = 'saved'; record.error = null; });
    }
    async finish(proposal: CaptureFinishProposal) {
        // Runtime callers cannot revise nested marks while queued reads or device
        // persistence are pending. Recovery and POST must share this exact intent.
        const reviewed = structuredClone(proposal), operation = crypto.randomUUID();
        this.stopLocal();
        const fields = reviewed && typeof reviewed === 'object' && !Array.isArray(reviewed)
            ? ('destination' in reviewed ? ['destination', 'actions'] : ['title', 'summary', 'actions']) : [];
        if (!fields.length || Reflect.ownKeys(reviewed).length !== fields.length || fields.some(key => !Object.hasOwn(reviewed, key)))
            throw new CaptureError('Review the exact capture Finish fields before submitting.', 422);
        return this.queue(async () => {
            let value = await this.read();
            if (!value?.serverReceipt || value.pendingAction || value.finish || value.saved || value.redaction?.pending)
                throw new CaptureError('Check pending work before Finish.');
            value = await this.loadSession(value);
            let destination: CaptureDestination = { type: 'new', kind: value.scope.kind };
            if (value.scope.destination?.type === 'existing') {
                if (!('destination' in reviewed)) throw new CaptureError('Check the original Draft destination before Finish.', 422);
                let proposed: CaptureDestination;
                try { proposed = validateCaptureDestination(reviewed.destination); } catch { throw new CaptureError('Check a valid original Draft destination.', 422); }
                const fresh = await this.transport.json<CaptureFinishDestinationReview>(value.scope, sessionPath(value) + '/destination-review');
                const checked = validateCaptureFinishDestinationReview(fresh, { captureSessionId: value.serverReceipt!.id,
                    projectId: value.scope.projectId, destination: value.scope.destination });
                if (!checked || checked.captureRevision !== value.serverReceipt!.revision || checked.confirmedCount !== value.serverReceipt!.confirmedCount
                    || JSON.stringify(proposed) !== JSON.stringify(checked.destination))
                    throw new CaptureError('The original Draft changed. Check its destination again before Finish.', 409);
                destination = checked.destination;
            } else if ('destination' in reviewed) throw new CaptureError('This capture creates a new Draft. Review its title before Finish.', 422);
            const body = destination.type === 'existing'
                ? { operationId: operation, revision: value.serverReceipt!.revision, destination, actions: reviewed.actions }
                : { operationId: operation, revision: value.serverReceipt!.revision, destination,
                    title: 'title' in reviewed ? reviewed.title : '', summary: 'summary' in reviewed ? reviewed.summary : '', actions: reviewed.actions };
            value = await this.patch(value.createOperationId, record => { record.finish = { operationId: operation, proposal: body }; record.localState = 'finalizing'; record.error = null; });
            try {
                const response = await this.transport.json<{
                    content: {
                        id: string;
                        projectId: string;
                        kind: string;
                        title: string;
                    };
                }>(value.scope, sessionPath(value) + '/finish', structuredClone(value.finish!.proposal));
                await this.acceptFinish(value, response);
                return this.state();
            }
            catch (error) {
                if (await this.resolveRejectedFinish(value, error))
                    return this.state();
                await this.patch(value.createOperationId, record => { record.error = errorMessage(error); });
                throw error;
            }
        });
    }
    private async resolveRejectedFinish(value: CaptureRecord, error: unknown) {
        if (!(error instanceof CaptureError) || ![409, 422].includes(error.status) || !value.finish)
            return false;
        const status = await this.transport.json<{
            content: {
                id: string;
                projectId: string;
                kind: string;
                title: string;
            } | null;
        }>(value.scope, sessionPath(value) + '/finish-operations/' + value.finish.operationId);
        if (status.content) {
            await this.acceptFinish(value, status as {
                content: {
                    id: string;
                    projectId: string;
                    kind: string;
                    title: string;
                };
            });
            return true;
        }
        const current = await this.loadSession(value);
        if (current.serverReceipt!.state === 'finished' && value.scope.destination?.type === 'existing')
            throw new CaptureError('The exact Finish receipt could not be confirmed. Keep the original recovery item.', 409);
        if (current.serverReceipt!.state === 'finished' && captureId(current.serverReceipt!.contentId)) {
            await this.acceptFinish(current, { content: { id: current.serverReceipt!.contentId, projectId: current.scope.projectId, kind: current.scope.kind, title: 'Saved Draft' } });
            return true;
        }
        await this.patch(value.createOperationId, record => { record.finish = null; record.localState = 'reviewing'; record.error = errorMessage(error) + ' Review the current steps before submitting a new Finish.'; });
        return true;
    }
    private async checkFinishNow(value: CaptureRecord) {
        if (!value.finish)
            return this.state();
        const pending = value.finish, path = sessionPath(value);
        let response = await this.transport.json<{
            content: {
                id: string;
                projectId: string;
                kind: string;
                title: string;
            } | null;
        }>(value.scope, path + '/finish-operations/' + pending.operationId);
        if (!response.content && value.scope.destination?.type === 'existing') {
            const current = await this.loadSession(value);
            if (current.serverReceipt!.state === 'finished') throw new CaptureError('The saved Finish receipt could not be confirmed. Keep its exact recovery item.', 409);
            await this.patch(value.createOperationId, record => { record.finish = null; record.localState = 'reviewing';
                record.error = 'This Finish has no saved receipt. Check the original Draft destination before another explicit Finish.'; });
            return this.state();
        }
        if (!response.content)
            try {
                response = await this.transport.json(value.scope, path + '/finish', pending.proposal);
            }
            catch (error) {
                if (await this.resolveRejectedFinish(value, error))
                    return this.state();
                throw error;
            }
        await this.acceptFinish(value, response as {
            content: {
                id: string;
                projectId: string;
                kind: string;
                title: string;
            };
        });
        return this.state();
    }
    async checkFinish() { this.stopLocal(); return this.queue(async () => { const value = await this.read(); if (!value)
        return null; try {
        return await this.checkFinishNow(value);
    }
    catch (error) {
        await this.patch(value.createOperationId, record => { record.error = errorMessage(error); });
        throw error;
    } }); }
    async discard() {
        this.stopLocal();
        return this.queue(async () => {
            const value = await this.read();
            if (!value)
                return null;
            if (value.finish)
                throw new CaptureError('Check the Finish result before discarding this capture.');
            // Explicit discard can remove local recovery while offline; confirmed server media stays stored.
            if (value.serverReceipt)
                try {
                    await this.transition(value, 'discard');
                }
                catch { /* Local discard is explicit; server staging expires on its original deadline. */ }
            await this.storage.clear(value.createOperationId);
            this.binding = null;
            this.target = null;
            return null;
        });
    }
    async clearSaved() { return this.queue(async () => { const value = await this.read(); if (!value)
        return null; if (!value.saved)
        throw new CaptureError('Resolve the current capture first.'); await this.storage.clear(value.createOperationId); this.target = null; this.binding = null; return null; }); }
}
