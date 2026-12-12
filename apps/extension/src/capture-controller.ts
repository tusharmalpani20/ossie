import { canonicalCaptureRedactionProposal, validateCaptureRedactionProposal, validateCaptureRedactionOperation, validateCaptureDestination, validateCaptureFinishDestinationReview, type CaptureDestination, type CaptureFinishDestinationReview } from "@ossie/shared";
import { CaptureProgress } from "./capture-progress";
import { CaptureStorage, CaptureStorageError } from './capture-storage';
import type { CaptureRecord, CaptureScope, ServerCaptureReceipt, PageBinding, CapturePageEvent, PageSnapshot, CaptureRetakeRecovery } from './capture-types';
import { validateCaptureRetakeRecovery, validateCaptureRetakeReview } from './capture-retake';
import type { CaptureState, CaptureFinishProposal, CaptureActionPage } from './capture-ui-types';
import { CaptureError, CaptureTransport, captureId } from './capture-transport';
import { CapturePageError, CapturePageMovedError, CapturePageNavigationError, CapturePageRateLimitError, currentTab, bindCapturePage, setCapturePageEnabled, capturePagePixels, verifyCapturePageDocument, releaseCapturePage } from './capture-page';
type Driver = {
    currentTab: typeof currentTab;
    bindCapturePage: typeof bindCapturePage;
    setCapturePageEnabled: typeof setCapturePageEnabled;
    capturePagePixels: typeof capturePagePixels;
    verifyCapturePageDocument?: typeof verifyCapturePageDocument;
    releaseCapturePage?: typeof releaseCapturePage;
};
const driver: Driver = { currentTab, bindCapturePage, setCapturePageEnabled, capturePagePixels, verifyCapturePageDocument, releaseCapturePage };
function bindingNonce() { return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const errorMessage = (error: unknown) => error instanceof CaptureError || error instanceof CaptureStorageError || error instanceof CapturePageError ? error.message.slice(0, 1000) : 'Browser capture could not be confirmed. Check access to the original tab and instance.';
const sessionPath = (record: CaptureRecord) => `/api/extension/capture-sessions/${record.serverReceipt!.id}`;
const skippedForNavigation = 'A click was skipped while the page changed. Confirmed actions are saved.';
const lostNavigationAccess = 'Capture paused after the page changed. Reopen Ossie on the capture tab to check access.';
const retakeWaiting = (record: CaptureRecord) => !!record.retake?.pending || !!record.retake?.results.some(result => result.choice === null);
function originOf(url: string) {
    try { return new URL(url).origin; }
    catch { return null; }
}
function canContinueOnTab(record: CaptureRecord): boolean {
    const session = record.serverReceipt;
    return !!session && ['active', 'paused'].includes(session.state) && Date.parse(session.recoveryDeadline) > Date.now() &&
        session.confirmedCount < 200 && ['paused', 'interrupted', 'reviewing'].includes(record.localState) &&
        !record.pendingAction && !record.saved && !record.finish && !record.redaction?.pending && !retakeWaiting(record);
}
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
        documentUrl: string;
    } | null = null;
    private activeTab: { tabId: number; windowId: number; origin?: string | null } | null = null;
    private flight = false;
    private navigation: { destination?: string; ready: boolean; deadline: ReturnType<typeof setTimeout> } | null = null;
    private rebinding = false;
    private notice: string | null = null;
    private recording = false;
    private progress = new CaptureProgress();
    private recordingRetake: { createOperationId: string; sessionId: string; operationId: string; epoch: number } | null = null;
    private work: Promise<unknown> = Promise.resolve();
    private local: Promise<unknown> = Promise.resolve();
    private initialized = false;
    private shortcut: string | null = null;
    constructor(private storage: CaptureStorage, private transport: CaptureTransport, private startScope: (kind: 'document' | 'demo', reviewedScope: unknown) => Promise<CaptureScope>, private browser: Driver = driver) { }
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
            ...(this.flight && value.retake?.pending && value.pendingAction ? { retakeUploading: true } : {}),
            ...(!value.saved && !retakeWaiting(value) ? { progress: this.progress.snapshot(value.createOperationId) } : {}),
            ...(Object.hasOwn(value, 'redaction') ? { redaction: structuredClone(value.redaction!) } : {}),
            ...(Object.hasOwn(value, 'retake') ? { retake: structuredClone(value.retake!) } : {}), canResume: !!this.target, canRetake: !!this.target,
            canContinueOnTab: !this.recording && !this.flight && canContinueOnTab(value),
            ...(this.target && this.activeTab ? { activeOriginalTab: this.target.tabId === this.activeTab.tabId &&
                this.target.windowId === this.activeTab.windowId &&
                (this.activeTab.origin === undefined || this.activeTab.origin === originOf(this.target.documentUrl)) } : {}),
            ...(this.recording && (this.notice || this.navigation) ? { notice: this.notice ?? 'Waiting for the next page.' } : {}) };
    }
    private clearNavigation() {
        if (this.navigation) clearTimeout(this.navigation.deadline);
        this.navigation = null;
    }
    private stopLocal() {
        this.progress.pause();
        this.recording = false;
        this.recordingRetake = null;
        this.notice = null;
        this.clearNavigation();
        this.epoch++;
        if (this.binding)
            void this.browser.setCapturePageEnabled(this.binding, false).catch(() => { });
    }
    private async releasePage() {
        this.progress.clear();
        const binding = this.binding;
        this.binding = null;
        this.target = null;
        await this.browser.releaseCapturePage?.(binding).catch(() => { /* The original page may have closed. */ });
    }
    /** A broker result may lose authority after arm has enabled the page. Retire only that exact live epoch. */
    retakeRecordingRetirement(createOperationId: string, sessionId: string, operationId: string): () => void {
        const armed = this.recordingRetake;
        if (!armed || armed.createOperationId !== createOperationId || armed.sessionId !== sessionId || armed.operationId !== operationId)
            return () => {};
        return () => {
            if (this.recording && this.recordingRetake === armed && this.epoch === armed.epoch) this.stopLocal();
        };
    }
    async interrupt(message: string) {
        this.stopLocal();
        const value = await this.read();
        if (!value || value.localState === 'saved')
            return;
        await this.patch(value.createOperationId, record => { record.localState = 'interrupted'; record.error = message; });
    }
    tabChanged(tabId: number, windowId?: number) {
        if (typeof windowId === 'number' && (this.activeTab?.tabId !== tabId || this.activeTab.windowId !== windowId))
            this.activeTab = { tabId, windowId };
        if (this.recording && this.target && (tabId !== this.target.tabId || windowId !== undefined && windowId !== this.target.windowId))
            void this.interrupt('Capture paused when you switched tabs.').catch(() => { });
    }
    private continueNavigation(ready: boolean, destination?: string, loading = false) {
        if (this.recordingRetake) {
            void this.interrupt('The page changed before the retake could be captured.').catch(() => {});
            return;
        }
        if (!this.navigation) {
            const deadline = setTimeout(() => {
                void this.interrupt(lostNavigationAccess).catch(() => {});
            }, 15_000);
            this.navigation = { destination, ready, deadline };
        } else if ((destination && this.navigation.destination !== destination) || (loading && this.navigation.ready)) {
            // Keep the original deadline, but supersede any rebind to
            // a page that began leaving while it was being enabled.
            this.navigation = { destination, ready, deadline: this.navigation.deadline };
        } else if (ready) {
            this.navigation.ready = true;
        }
        void this.rebindNavigation();
    }
    private async rebindNavigation() {
        const navigation = this.navigation, target = this.target;
        if (!navigation?.ready || !target || !this.recording || this.flight || this.rebinding) return;
        const epoch = this.epoch;
        this.rebinding = true;
        try {
            await this.queue(async () => {
                if (this.epoch !== epoch || this.navigation !== navigation) return;
                const origin = new URL(target.documentUrl).origin;
                const { binding } = await this.browser.bindCapturePage(target.tabId, target.windowId, bindingNonce(), origin);
                // Track the disabled badge for Discard even if Pause invalidated
                // authority while the browser was injecting this collector.
                this.binding = binding;
                if (this.epoch !== epoch || this.navigation !== navigation) return;
                await this.browser.setCapturePageEnabled(binding, true);
                if (this.epoch !== epoch || this.navigation !== navigation) {
                    await this.browser.setCapturePageEnabled(binding, false).catch(() => {});
                    return;
                }
                target.documentUrl = binding.documentUrl;
                this.clearNavigation();
            });
        } catch (error) {
            if (this.epoch === epoch && this.navigation === navigation) {
                if (error instanceof CapturePageNavigationError) {
                    this.navigation = { ...navigation, ready: error.ready };
                    return;
                }
                await this.interrupt(lostNavigationAccess).catch(() => {});
            }
        } finally {
            this.rebinding = false;
            if (this.navigation && this.navigation !== navigation) void this.rebindNavigation();
        }
    }
    tabUpdated(tabId: number, change: {
        status?: string;
        url?: string;
    }, tab?: Pick<chrome.tabs.Tab, 'url' | 'pendingUrl' | 'status'>) {
        const url = (tab?.pendingUrl ?? change.url ?? tab?.url)?.split('#', 1)[0];
        if (this.activeTab?.tabId === tabId && url) this.activeTab.origin = originOf(url);
        if (!this.recording || this.target?.tabId !== tabId || !this.binding)
            return;
        const ready = !tab?.pendingUrl && tab?.status !== 'loading' && (change.status === 'complete' || !!change.url && change.status !== 'loading');
        if (url ? url !== this.target.documentUrl : change.status === 'loading') {
            this.continueNavigation(ready, url, change.status === 'loading');
            return;
        }
        if (ready && this.navigation) {
            this.continueNavigation(true);
            return;
        }
        // Chromium reports fragment jumps as updates too. A same-URL reload
        // still retires the collector on pagehide and fails this document check.
        if (change.status === 'complete' && this.browser.verifyCapturePageDocument) {
            const binding = this.binding, epoch = this.epoch;
            void this.browser.verifyCapturePageDocument(binding).catch(() => {
                if (this.recording && this.epoch === epoch && this.binding === binding)
                    this.continueNavigation(true);
            }).catch(() => { });
        }
    }
    tabRemoved(tabId: number) {
        if (this.activeTab?.tabId === tabId) this.activeTab = null;
        if (this.target?.tabId !== tabId) return;
        this.target = null;
        void this.interrupt('The capture tab closed. Confirmed steps are saved.').catch(() => {});
    }
    trusted(sender: chrome.runtime.MessageSender, nonce: unknown) {
        const b = this.binding;
        return !!b && sender.id === chrome.runtime.id && sender.tab?.id === b.tabId && sender.tab.windowId === b.windowId && sender.frameId === 0 && sender.documentId === b.documentId && nonce === b.nonce;
    }
    heartbeat(sender: chrome.runtime.MessageSender, nonce: unknown) { return { recording: this.trusted(sender, nonce) && this.recording && !this.navigation }; }
    async event(message: CapturePageEvent, sender: chrome.runtime.MessageSender) {
        if (!this.trusted(sender, message.nonce))
            throw new CaptureError('This page is not bound to the capture.');
        if (message.event === 'controls') return;
        if (message.event === 'review') {
            if (!this.recording) return;
            if (this.recordingRetake) return this.pause();
            // Close the recording gate synchronously. Save still requires explicit
            // review in the extension, including any pending-action recovery.
            const paused = await this.pause();
            if (!paused?.session?.confirmedCount || paused.pending || paused.error ||
                paused.status !== 'paused' || paused.session.state !== 'paused' ||
                !this.trusted(sender, message.nonce)) return;
            const current = await this.read();
            if (!current || current.serverReceipt?.id !== paused.session.id) return;
            await this.patch(current.createOperationId, record => {
                if (!this.recording && record.localState === 'paused' && !record.pendingAction &&
                    !record.finish && !record.redaction?.pending && !retakeWaiting(record))
                    record.localState = 'reviewing';
            });
            return;
        }
        if (message.event === 'pause')
            return this.pause();
        if (message.event === 'navigation') {
            if (this.recording) this.continueNavigation(false);
            return;
        }
        if (!this.recording || !this.binding)
            throw new CaptureError('Capture is paused.');
        if (message.event !== 'click') throw new CaptureError('Unknown capture event.');
        if (this.navigation) {
            this.notice = skippedForNavigation;
            return;
        }
        if (this.flight) {
            if (!this.recordingRetake) {
                this.notice = 'A click was skipped while another screenshot was saving. Still recording.';
                return;
            }
            await this.interrupt('Another action arrived while a screenshot was saving. Capture paused; check the pending action before Resume.');
            throw new CaptureError('Capture paused while the earlier action is being checked.');
        }
        this.flight = true;
        this.notice = null;
        const epoch = this.epoch, binding = this.binding;
        let retakeUpload = false;
        try {
            const value = await this.read();
            if (!value?.serverReceipt || value.pendingAction || value.finish || value.redaction?.pending)
                throw new CaptureError('Resolve the pending capture before recording another action.');
            if (value.serverReceipt.confirmedCount >= 200)
                throw new CaptureError('This capture reached 200 actions. Review and Finish before starting another.');
            const metadata = message.metadata, snapshot: PageSnapshot = message.snapshot;
            if (!metadata || metadata.sourceUrl !== snapshot?.href || metadata.viewport.width !== snapshot.viewport.width || metadata.viewport.height !== snapshot.viewport.height)
                throw new CaptureError('The page metadata changed before capture.');
            let pngDataUrl: string;
            try {
                pngDataUrl = await this.browser.capturePagePixels(binding, snapshot, () => this.recording && this.epoch === epoch,
                    !this.recordingRetake && !message.beforeNavigation);
            } catch (error) {
                if (error instanceof CapturePageRateLimitError && this.recording && this.epoch === epoch && !this.recordingRetake) {
                    this.notice = 'Clicks came faster than Chrome can take screenshots. Recording is still on.';
                    return this.state();
                }
                if (this.recording && this.epoch === epoch && !this.recordingRetake && (this.navigation || error instanceof CapturePageMovedError || error instanceof CapturePageNavigationError)) {
                    if (error instanceof CapturePageNavigationError) this.continueNavigation(error.ready);
                    this.notice = skippedForNavigation;
                    return this.state();
                }
                throw error;
            }
            if (!this.recording || epoch !== this.epoch)
                throw new CaptureError('The screenshot was interrupted before submission.');
            const retakeOperation = value.retake?.pending?.operationId;
            const pending = { operationId: retakeOperation ?? crypto.randomUUID(), metadata, pngDataUrl };
            await this.patch(value.createOperationId, record => {
                if (retakeOperation && record.retake?.pending?.operationId !== retakeOperation) throw new CaptureError('The retake changed before its screenshot was retained.');
                record.pendingAction = pending; record.error = null;
            });
            // Persisted immutable bytes precede every request; only a confirmed receipt removes them.
            if (!this.recording || epoch !== this.epoch)
                throw new CaptureError('Capture paused before upload. Check the retained pending action before retrying.');
            if (retakeOperation) {
                // One accepted event ends page authority before the upload waits.
                retakeUpload = true;
                this.stopLocal();
                await this.patch(value.createOperationId, record => { record.localState = 'paused'; });
            }
            await this.queue(() => this.submitPending(value.createOperationId, false));
            return this.state();
        }
        catch (error) {
            if (this.epoch === epoch || retakeUpload) await this.interrupt(errorMessage(error));
            throw error;
        }
        finally {
            this.flight = false;
            void this.rebindNavigation();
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
    async start(kind: unknown, destination?: unknown, reviewedScope?: unknown) {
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
            const scope = structuredClone(await this.startScope(kind, reviewedScope));
            if (scope.kind !== kind || (!selected && scope.destination?.type === 'existing'))
                throw new CaptureError('Review the original capture destination before Start.', 409);
            if (selected) scope.destination = selected;
            const tab = await this.browser.currentTab();
            const bound = await this.browser.bindCapturePage(tab.id, tab.windowId, bindingNonce());
            this.binding = bound.binding;
            this.target = { tabId: tab.id, windowId: tab.windowId, documentUrl: tab.url.split('#', 1)[0]! };
            this.activeTab = { tabId: tab.id, windowId: tab.windowId, origin: originOf(tab.url) };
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
                this.progress.start(value.createOperationId);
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
        await this.patch(value.createOperationId, record => {
            if (!record.pendingAction || record.pendingAction.operationId !== value.pendingAction?.operationId) throw new CaptureError('The pending capture changed before confirmation.');
            if (record.retake?.pending) {
                if (record.retake.pending.operationId !== record.pendingAction.operationId || response.confirmedCount <= value.serverReceipt!.confirmedCount)
                    throw new CaptureError('The new retake action could not be confirmed.');
                record.retake.results.push({ ...record.retake.pending, candidateActionId: response.action!.id, choice: null });
                record.retake.pending = null; record.localState = 'reviewing'; record.error = null;
            }
            record.pendingAction = null; record.serverReceipt!.confirmedCount = response.confirmedCount;
            if (this.recording) record.error = null;
        });
        if (value.pendingAction && !value.retake?.pending)
            this.progress.confirm(value.createOperationId, response.confirmedCount, value.pendingAction.metadata.instruction);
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
                await this.patch(value.createOperationId, record => { record.localState = record.retake?.results.some(result => result.choice === null) ? 'reviewing' : 'paused'; record.error = null; });
                return this.state();
            }
            catch (error) {
                if (value.redaction?.pending) await this.redactionError(value, error);
                else await this.interrupt(errorMessage(error));
                throw error;
            }
        });
    }
    async toggleRecordingShortcut() {
        // Pause immediately, including during a retake. Only an ordinary paused
        // recording can resume without going through the review or recovery UI.
        if (this.recording) return this.pause();
        const epoch = this.epoch;
        return this.queue(async () => {
            const value = await this.read();
            if (epoch !== this.epoch || this.recording || value?.localState !== 'paused' ||
                !value.serverReceipt || value.pendingAction || value.finish || value.saved ||
                value.redaction?.pending || retakeWaiting(value))
                return this.state();
            return this.resumeNow(value);
        });
    }
    async resume(retakeOperationId?: unknown) {
        return this.queue(async () => {
            const value = await this.read();
            if (!value?.serverReceipt || value.pendingAction || value.finish || value.saved || value.redaction?.pending || value.retake?.results.some(result => result.choice === null))
                throw new CaptureError('Check pending work before Resume.');
            if (value.retake?.pending?.operationId !== retakeOperationId || this.recording || this.flight)
                throw new CaptureError('The capture changed. Check its current state before resuming.', 409);
            return this.resumeNow(value);
        });
    }
    async continueOnTab(expectedSessionId: unknown) {
        return this.queue(async () => {
            const value = await this.read();
            if (!value?.serverReceipt || value.serverReceipt.id !== expectedSessionId ||
                this.recording || this.flight || !canContinueOnTab(value))
                throw new CaptureError('Check the original capture and resolve any pending work before continuing on this tab.', 409);
            return this.resumeNow(value, true);
        });
    }
    private async resumeNow(value: CaptureRecord, chooseCurrentTab = false) {
            // Pause/Cancel may arrive while finding or binding the page.
            const epoch = this.epoch;
            if (!chooseCurrentTab && !this.target)
                throw new CaptureError('Recording authority ended when the browser worker restarted. Review and Finish recovered steps, or discard and start a new capture on this tab.');
            const tab = await this.browser.currentTab();
            this.activeTab = { tabId: tab.id, windowId: tab.windowId, origin: originOf(tab.url) };
            if (!chooseCurrentTab && (tab.id !== this.target?.tabId || tab.windowId !== this.target.windowId))
                throw new CaptureError('Reopen Ossie on the original capture tab before Resume.');
            if (!chooseCurrentTab && this.target && this.activeTab.origin !== originOf(this.target.documentUrl))
                throw new CaptureError('This tab changed sites. Choose Continue capture on this tab to give Ossie access.');
            const previous = this.binding;
            if (chooseCurrentTab && !previous) await this.browser.releaseCapturePage?.(null, true).catch(() => {});
            const bound = await this.browser.bindCapturePage(tab.id, tab.windowId, bindingNonce(),
                chooseCurrentTab ? new URL(tab.url).origin : undefined).catch(error => {
                    if (!chooseCurrentTab) throw error;
                    throw new CaptureError('Open Ossie from the browser toolbar on this tab, then choose Continue capture on this tab again.');
                });
            // A new locator has already been stored. Retire the old badge without
            // removing the only locator used for cleanup after a worker restart.
            if (chooseCurrentTab && previous && (previous.tabId !== tab.id || previous.documentId !== bound.binding.documentId))
                await this.browser.releaseCapturePage?.(previous, true).catch(() => {});
            this.binding = bound.binding;
            if (epoch !== this.epoch) {
                await this.browser.setCapturePageEnabled(bound.binding, false);
                return this.state();
            }
            try {
                value = await this.transition(value, 'resume');
                if (epoch !== this.epoch)
                    return this.state();
                await this.browser.setCapturePageEnabled(this.binding, true);
                if (epoch !== this.epoch) {
                    await this.browser.setCapturePageEnabled(this.binding, false);
                    return this.state();
                }
                this.recordingRetake = value.retake?.pending ? { createOperationId: value.createOperationId,
                    sessionId: value.serverReceipt!.id, operationId: value.retake.pending.operationId, epoch: this.epoch } : null;
                this.target = { tabId: tab.id, windowId: tab.windowId, documentUrl: bound.binding.documentUrl };
                this.recording = true;
                this.progress.start(value.createOperationId);
                await this.patch(value.createOperationId, record => { record.localState = 'recording'; record.error = null; });
                return this.state();
            }
            catch (error) {
                await this.interrupt(errorMessage(error));
                throw error;
            }
    }
    async armRetake(expectedSessionId: unknown, sourceActionId: unknown, review: unknown) {
        let proposed: CaptureRetakeRecovery['review'];
        try { proposed = validateCaptureRetakeReview(review, 'document'); }
        catch { throw new CaptureError('The exact retake review could not be validated.', 422); }
        const operationId = crypto.randomUUID();
        return this.queue(async () => {
            let value = await this.read();
            if (!value?.serverReceipt || value.serverReceipt.id !== expectedSessionId || !captureId(sourceActionId)
                || value.localState !== 'reviewing' || value.pendingAction || value.finish || value.saved || value.redaction?.pending || retakeWaiting(value) || this.flight)
                throw new CaptureError('Resolve pending work and review the original action before Retake.', 409);
            if (!this.target) throw new CaptureError('Recording authority ended when the browser worker restarted. Keep the original or start a new capture.');
            value = await this.loadSession(value);
            if (!['active', 'paused'].includes(value.serverReceipt!.state) || value.serverReceipt!.confirmedCount >= 200 || Date.parse(value.serverReceipt!.recoveryDeadline) <= Date.now())
                throw new CaptureError('This Capture Session cannot accept another retake.', 410);
            let recovery: CaptureRetakeRecovery;
            try { recovery = validateCaptureRetakeRecovery({ review: proposed, pending: { sourceActionId, operationId }, results: value.retake?.results ?? [] }, value); }
            catch { throw new CaptureError('The complete retake review could not be validated.', 422); }
            if (!recovery.review.actions.some(action => action.actionId === sourceActionId)) throw new CaptureError('Choose an included action to retake.', 422);
            const actions = await this.confirmedActions(value);
            const known = new Set([...recovery.review.actions, ...recovery.review.excluded].map(action => action.actionId));
            for (const result of recovery.results) { known.add(result.sourceActionId); known.add(result.candidateActionId); }
            if (known.size !== actions.length || actions.some(action => !known.has(action.id))) throw new CaptureError('Reload the complete capture review before Retake.', 409);
            value = await this.patch(value.createOperationId, record => {
                if (record.serverReceipt!.id !== expectedSessionId || record.pendingAction || retakeWaiting(record)) throw new CaptureError('This retake changed before recording.');
                record.retake = recovery; record.error = null;
            });
            return this.resumeNow(value);
        });
    }
    private async confirmedActions(value: CaptureRecord) {
        const rows: CaptureActionPage['items'] = [];
        for (let page = 1; page <= 8; page++) {
            const result = await this.actions(page);
            if (result.total !== value.serverReceipt!.confirmedCount || result.page !== page || (!result.items.length && rows.length < result.total))
                throw new CaptureError('The complete capture changed during review.', 409);
            rows.push(...result.items);
            if (rows.length === result.total) break;
        }
        if (rows.length !== value.serverReceipt!.confirmedCount || new Set(rows.map(action => action.id)).size !== rows.length)
            throw new CaptureError('The complete capture review could not be confirmed.', 409);
        return rows;
    }
    async cancelRetake(expectedSessionId: unknown, operationId: string) {
        const matches = (record: CaptureRecord) => record.serverReceipt?.id === expectedSessionId && !!record.retake?.pending && record.retake.pending.operationId === operationId;
        const observed = await this.read();
        if (!observed || !matches(observed) || (this.recording && this.recordingRetake?.operationId !== operationId))
            throw new CaptureError('Check the original pending retake before cancelling.', 409);
        this.stopLocal();
        return this.queue(async () => {
            let value = await this.read();
            if (!value || !matches(value) || value.pendingAction || value.finish)
                throw new CaptureError('Check retained screenshot bytes before cancelling this retake.', 409);
            // An earlier queued arm may have completed after the first stop.
            this.stopLocal();
            value = await this.patch(value.createOperationId, record => {
                if (!matches(record) || record.pendingAction || record.finish) throw new CaptureError('This retake changed before cancellation.', 409);
                record.retake!.pending = null; record.localState = 'reviewing'; record.error = null;
            });
            if (value.serverReceipt!.state === 'active') await this.transition(value, 'pause');
            return this.state();
        });
    }
    async chooseRetake(expectedSessionId: unknown, operationId: unknown, choice: unknown, replacement?: unknown) {
        if (choice !== 'original' && choice !== 'candidate') throw new CaptureError('Choose the original or confirmed retake.', 422);
        let fields: { instruction: string; altText: string; includeSourceLink?: boolean } | undefined;
        if (choice === 'candidate') {
            if (!replacement || typeof replacement !== 'object' || Array.isArray(replacement)) throw new CaptureError('Review the new instruction and image description.', 422);
            const descriptors = Object.getOwnPropertyDescriptors(replacement), prototype = Object.getPrototypeOf(replacement);
            if (prototype !== Object.prototype && prototype !== null || Reflect.ownKeys(replacement).some(key => typeof key !== 'string' || !['instruction', 'altText', 'includeSourceLink'].includes(key))
                || !descriptors.instruction || !descriptors.altText || Object.values(descriptors).some(value => !value.enumerable || !('value' in value)))
                throw new CaptureError('Review the exact retake fields.', 422);
            fields = Object.fromEntries(Object.entries(descriptors).map(([key, value]) => [key, value.value])) as typeof fields;
            if (![fields!.instruction, fields!.altText].every(value => typeof value === 'string' && value.length <= 1000 && !value.includes('\0'))
                || Object.hasOwn(fields!, 'includeSourceLink') && typeof fields!.includeSourceLink !== 'boolean') throw new CaptureError('Enter the new instruction and image description.', 422);
        } else if (replacement !== undefined) throw new CaptureError('Keep original does not change review fields.', 422);
        return this.queue(async () => {
            let value = await this.read();
            const result = value?.retake?.results.find(result => result.operationId === operationId);
            if (!value?.serverReceipt || value.serverReceipt.id !== expectedSessionId || !result || result.choice !== null || value.pendingAction || value.retake!.pending || value.finish || value.saved || value.redaction?.pending)
                throw new CaptureError('Check the original unresolved retake before choosing.', 409);
            if (value.scope.kind === 'demo' && fields && Object.hasOwn(fields, 'includeSourceLink')) throw new CaptureError('Demo retakes use their fresh Guide target.', 422);
            value = await this.loadSession(value);
            if (!['active', 'paused'].includes(value.serverReceipt!.state) || Date.parse(value.serverReceipt!.recoveryDeadline) <= Date.now()) throw new CaptureError('This Capture Session can no longer change its review.', 410);
            const actions = await this.confirmedActions(value);
            if (![result.sourceActionId, result.candidateActionId].every(id => actions.some(action => action.id === id))) throw new CaptureError('Both immutable retake actions must remain available.', 409);
            await this.patch(value.createOperationId, record => {
                const current = record.retake?.results.find(row => row.operationId === operationId);
                if (!current || current.choice !== null || current.sourceActionId !== result.sourceActionId || current.candidateActionId !== result.candidateActionId || record.retake?.pending)
                    throw new CaptureError('The retake choice changed before confirmation.', 409);
                if (choice === 'candidate') {
                    const index = record.retake!.review.actions.findIndex(action => action.actionId === current.sourceActionId);
                    if (index < 0) throw new CaptureError('The original reviewed position is unavailable.', 409);
                    // A new image cannot inherit annotations or a derivative of the old one.
                    record.retake!.review.actions[index] = { actionId: current.candidateActionId, ...fields! };
                    record.retake!.review.selectedActionId = current.candidateActionId;
                }
                current.choice = choice; record.localState = 'reviewing'; record.error = null;
            });
            return this.state();
        });
    }
    async review() { const current = await this.read(); if (current?.redaction?.pending || current?.retake?.pending) throw new CaptureError('Check or cancel pending work before review.'); await this.pause(); const value = await this.read(); if (!value?.serverReceipt || value.pendingAction || value.finish || value.redaction?.pending)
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
                || value.pendingAction || value.finish || value.saved || value.redaction?.pending || retakeWaiting(value))
                throw new CaptureError('Resolve pending work and review the original capture before creating a redaction.', 409);
            value = await this.loadSession(value);
            if (!['active', 'paused'].includes(value.serverReceipt!.state) || Date.parse(value.serverReceipt!.recoveryDeadline) <= Date.now())
                throw new CaptureError('The original Capture Session can no longer create redactions.', 410);
            this.stopLocal();
            const pending = { operationId: crypto.randomUUID(), proposal: reviewed };
            value = await this.patch(value.createOperationId, record => {
                if (record.serverReceipt?.id !== expectedSessionId || record.redaction?.pending || record.finish || record.pendingAction || record.saved || retakeWaiting(record) || record.localState !== 'reviewing')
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
            record.error = 'Ossie couldn’t check whether the copy was saved.';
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
                record.error = 'The copy wasn’t created. Review the area before trying again.';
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
    private async acceptFinish(value: CaptureRecord, response: {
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
        await this.patch(value.createOperationId, record => { if (response.captureSession)
            record.serverReceipt = receipt(record, response.captureSession); record.saved = { id: content.id, kind: record.scope.kind, title: content.title, portalPath: `/projects/${record.scope.projectId}?view=${record.scope.kind === 'document' ? 'documents' : 'demos'}&contentId=${content.id}` }; record.finish = null; record.pendingAction = null; delete record.redaction; delete record.retake; record.localState = 'saved'; record.error = null; });
        await this.releasePage();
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
            if (value && retakeWaiting(value)) throw new CaptureError('Check or choose the pending retake before Finish.');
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
    async discard(expectedSessionId?: unknown) {
        const snapshot = await this.read();
        if (this.flight && snapshot?.retake?.pending)
            throw new CaptureError('Wait for the retake upload before discarding the capture.', 409);
        if (expectedSessionId !== undefined && snapshot?.serverReceipt?.id !== expectedSessionId)
            throw new CaptureError('This capture changed. Check its current state before discarding.', 409);
        this.stopLocal();
        return this.queue(async () => {
            const value = await this.read();
            if (!value)
                return null;
            if (value.saved || (expectedSessionId !== undefined && value.serverReceipt?.id !== expectedSessionId))
                throw new CaptureError('This capture changed. Check its current state before discarding.', 409);
            if (value.finish)
                throw new CaptureError('Check the Finish result before discarding this capture.');
            // Explicit discard can remove local recovery while offline; confirmed server media stays stored.
            if (value.serverReceipt)
                try {
                    await this.transition(value, 'discard');
                }
                catch { /* Local discard is explicit; server staging expires on its original deadline. */ }
            await this.storage.clear(value.createOperationId);
            await this.releasePage();
            return null;
        });
    }
    async clearSaved() { return this.queue(async () => { const value = await this.read(); if (!value)
        return null; if (!value.saved)
        throw new CaptureError('Resolve the current capture first.'); await this.storage.clear(value.createOperationId); await this.releasePage(); return null; }); }
}
