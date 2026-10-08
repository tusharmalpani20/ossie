import { expect, test } from 'bun:test';
import { StepScreenshotCaptureController } from '../src/step-screenshot-capture-controller';
import { StepScreenshotCaptureStorage, STEP_SCREENSHOT_CAPTURE_STORAGE_KEY as localKey } from '../src/step-screenshot-capture-storage';
import { StepScreenshotCapturePreparation, STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY as sessionKey } from '../src/step-screenshot-capture-preparation';
import { CaptureAdmission } from '../src/capture-admission';
const id = '01K6M000000000000000000001', operationId = '8465ef57-1081-4244-b68b-94e5982248ef', nextId = 'a465ef57-1081-4244-b68b-94e5982248ef';
const scope = { instanceId: id, origin: 'https://ossie.example', actorId: id, organizationId: id, projectId: id };
const target = () => ({ contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' });
const hint = () => ({ version: 1 as const, origin: scope.origin, projectId: id, actorUserId: id, organizationId: id, target: target() });
const png = 'data:image/png;base64,' + btoa('\x89PNG\r\n\x1a\n');
const receipt = () => ({ operationId, instanceId: id, origin: scope.origin, organizationId: id, projectId: id, target: target(), assetId: id, duplicate: false, createdAt: '2026-10-09T12:00:00.000Z' });
function fixture() {
    const values: Record<string, unknown> = {}, events: string[] = [];
    let failPending = false, lostPending = false, workflow: unknown = null, checkFound = false, submitFail = false, reviewFail = false;
    let auth = { scope: { ...scope }, credential: 'a'.repeat(43), expiresAt: Date.now() + 60000 };
    let pixels = 0, posts = 0, checks = 0;
    const adapter = { async get(key: string) { return { [key]: values[key] }; }, async set(next: Record<string, unknown>) { const key = Object.keys(next)[0]!; events.push(key === localKey ? 'persist-local' : 'persist-session'); if (key === localKey && failPending)
            throw Error('quota'); values[key] = structuredClone(next[key]); if (key === localKey && lostPending)
            throw Error('lostack'); }, async remove(key: string) { delete values[key]; } };
    const storage = new StepScreenshotCaptureStorage(adapter), preparation = new StepScreenshotCapturePreparation(adapter);
    const admission = new CaptureAdmission({ async workflowRecord() { return workflow; }, stepScreenshotRecord: () => storage.read() });
    const ports = { storage, preparation, admission, async authority() { return auth; }, async readHint() { events.push('hint'); return hint(); },
        async take(isCurrent: () => boolean) { events.push('pixels'); expect(isCurrent()).toBe(true); pixels++; return { pngDataUrl: png, viewport: { width: 800, height: 600 } }; },
        transport: { async reviewTarget() { events.push('review'); if (reviewFail)
                throw Error('stale'); return { target: target() }; }, async check() { events.push('check'); checks++; return { operation: checkFound ? receipt() : null }; }, async submit(_scope: unknown, _target: unknown, _id: unknown, bytes: string) { events.push('post'); expect(bytes).toBe(png); posts++; if (submitFail)
                throw Error('lost response'); return { operation: receipt(), recovered: false }; } }, uuid: () => operationId, timeoutMs: 100 };
    return { ports, controller: new StepScreenshotCaptureController(ports), values, events, counts: () => ({ pixels, posts, checks }), failPending() { failPending = true; }, losePending() { lostPending = true; }, losePost() { submitFail = true; }, recover() { submitFail = false; lostPending = false; checkFound = true; }, nullStatus() { checkFound = false; submitFail = false; }, stale() { reviewFail = true; }, workflow() { workflow = {}; }, changeAuth() { auth = { ...auth, credential: 'b'.repeat(43) }; }, foreign() { auth = { ...auth, scope: { ...scope, actorId: '01K6M000000000000000000002' } }; } };
}
test('fresh Take orders attempted barrier before pixels and durable bytes before one POST; view contains no private payload', async () => {
    const f = fixture();
    expect(await f.controller.prepare()).toMatchObject({ phase: 'prepared', operationId, target: target() });
    const view = await f.controller.take(operationId);
    expect(view.phase).toBe('confirmed');
    expect(f.counts()).toEqual({ pixels: 1, posts: 1, checks: 0 });
    expect(f.events.indexOf('pixels')).toBeGreaterThan(f.events.lastIndexOf('persist-session'));
    expect(f.events.indexOf('post')).toBeGreaterThan(f.events.indexOf('persist-local'));
    expect(JSON.stringify(view)).not.toContain(png);
    expect(JSON.stringify(view)).not.toContain('credential');
    expect(JSON.stringify(f.values[localKey])).not.toContain(png);
});
test('failed or lost pending write never POSTs; lost acknowledgement can recover the actual durable bytes', async () => {
    for (const lost of [false, true]) {
        const f = fixture();
        await f.controller.prepare();
        lost ? f.losePending() : f.failPending();
        await expect(f.controller.take(operationId)).rejects.toThrow();
        expect(f.counts().posts).toBe(0);
        expect((await f.controller.state()).phase).toBe(lost ? 'pending' : 'attempted');
    }
});
test('restarted recovery works without preparation; Check precedes preflight and Retry never takes another image', async () => {
    const f = fixture();
    await f.controller.prepare();
    f.losePost();
    await expect(f.controller.take(operationId)).rejects.toThrow();
    delete f.values[sessionKey];
    f.nullStatus();
    const restarted = new StepScreenshotCaptureController(f.ports);
    expect((await restarted.state()).phase).toBe('pending');
    await expect(restarted.take(operationId)).rejects.toThrow();
    expect((await restarted.check(operationId)).phase).toBe('retry-ready');
    const before = f.events.length;
    expect((await restarted.retry(operationId)).phase).toBe('confirmed');
    expect(f.events.slice(before).filter(value => ['check', 'review', 'post'].includes(value))).toEqual(['check', 'review', 'post']);
    expect(f.counts().pixels).toBe(1);
});
test('confirmed exact status recovers despite stale currenttarget and attempted marker never reacquires pixels', async () => {
    const f = fixture();
    await f.controller.prepare();
    await f.ports.preparation.begin(operationId);
    f.recover();
    f.stale();
    expect((await f.controller.check(operationId)).phase).toBe('confirmed');
    expect(f.values[localKey]).toBeUndefined();
    expect(f.counts()).toEqual({ pixels: 0, posts: 0, checks: 1 });
    const empty = fixture();
    await empty.controller.prepare();
    await empty.ports.preparation.begin(operationId);
    expect((await empty.controller.check(operationId)).phase).toBe('attempted');
    await expect(empty.controller.retry(operationId)).rejects.toThrow();
    expect(empty.counts().pixels).toBe(0);
});
test('retired or cleared heldnative work cannot later persist pixels or POST; staleClear does not retire current Take', async () => {
    const f = fixture();
    await f.controller.prepare();
    let release!: (value: {
        pngDataUrl: string;
        viewport: {
            width: number;
            height: number;
        };
    }) => void, started!: () => void, current!: () => boolean;
    const ready = new Promise<void>(resolve => { started = resolve; });
    f.ports.take = async (check) => { current = check; started(); return new Promise(resolve => { release = resolve; }); };
    const take = f.controller.take(operationId);
    await ready;
    await expect(f.controller.clear(nextId)).rejects.toThrow();
    expect(current()).toBe(true);
    const clearing = f.controller.clear(operationId);
    await expect(take).rejects.toThrow();
    expect((await clearing).phase).toBe('empty');
    expect(current()).toBe(false);
    release({ pngDataUrl: png, viewport: { width: 800, height: 600 } });
    await Promise.resolve();
    expect(f.values[localKey]).toBeUndefined();
    expect(f.counts().posts).toBe(0);
});
test('private scope changes withhold original recovery and preserve it; deadline bounds ignored native work', async () => {
    const f = fixture();
    await f.controller.prepare();
    f.losePost();
    await expect(f.controller.take(operationId)).rejects.toThrow();
    const original = structuredClone(f.values[localKey]);
    f.foreign();
    await expect(f.controller.state()).rejects.toThrow();
    await expect(f.controller.discard(operationId)).rejects.toThrow();
    expect(f.values[localKey]).toEqual(original);
    const timed = fixture();
    timed.ports.timeoutMs = 10;
    await timed.controller.prepare();
    timed.ports.take = () => new Promise(() => { });
    await expect(timed.controller.take(operationId)).rejects.toThrow();
    expect(timed.counts().posts).toBe(0);
    expect(timed.values[localKey]).toBeUndefined();
});
test('workflow admission and concurrent normal commands prevent a second capture owner', async () => {
    const blocked = fixture();
    blocked.workflow();
    await expect(blocked.controller.prepare()).rejects.toThrow();
    expect(blocked.events).not.toContain('hint');
    const f = fixture();
    let release!: (value: ReturnType<typeof hint>) => void, started!: () => void;
    const ready = new Promise<void>(resolve => { started = resolve; });
    f.ports.readHint = () => { started(); return new Promise(resolve => { release = resolve; }); };
    const preparing = f.controller.prepare();
    await ready;
    await expect(f.controller.prepare()).rejects.toMatchObject({ status: 409 });
    release(hint());
    await preparing;
});
test('lost response Check confirms durable original pixels without preflight even after target staleness', async () => {
    const f = fixture();
    await f.controller.prepare();
    f.losePost();
    await expect(f.controller.take(operationId)).rejects.toThrow();
    delete f.values[sessionKey];
    f.recover();
    f.stale();
    expect((await new StepScreenshotCaptureController(f.ports).check(operationId)).phase).toBe('confirmed');
    expect(f.counts().posts).toBe(1);
    expect(JSON.stringify(f.values[localKey])).not.toContain(png);
});
test('one-shot native acquisition holds shared workflow admission; retirement prevents late pixels', async () => {
    const f = fixture();
    await f.controller.prepare();
    let started!: () => void, release!: (value: {
        pngDataUrl: string;
        viewport: {
            width: number;
            height: number;
        };
    }) => void, current!: () => boolean;
    const ready = new Promise<void>(resolve => { started = resolve; });
    f.ports.take = async (check) => { current = check; started(); return new Promise(resolve => { release = resolve; }); };
    const taking = f.controller.take(operationId);
    await ready;
    await expect(f.ports.admission.workflowStart(async () => { })).rejects.toMatchObject({ status: 409 });
    f.controller.retire();
    await expect(taking).rejects.toThrow();
    expect(current()).toBe(false);
    release({ pngDataUrl: png, viewport: { width: 800, height: 600 } });
    await Promise.resolve();
    expect(f.values[localKey]).toBeUndefined();
    expect(f.counts().posts).toBe(0);
});
test('private authority change after native yield leaves only attempted marker and no POST', async () => {
    const f = fixture();
    await f.controller.prepare();
    f.ports.take = async () => { f.changeAuth(); return { pngDataUrl: png, viewport: { width: 800, height: 600 } }; };
    await expect(f.controller.take(operationId)).rejects.toMatchObject({ status: 403 });
    expect(f.values[localKey]).toBeUndefined();
    expect((await f.ports.preparation.read())?.attempted).toBe(true);
    expect(f.counts().posts).toBe(0);
});
test('attempted persistence failure blocks pixels; freshPrepare replaces only ready intent and explicitDiscard retains server assets', async () => {
    const f = fixture();
    await f.controller.prepare();
    f.ports.uuid = () => nextId;
    expect((await f.controller.prepare()).operationId).toBe(nextId);
    await expect(f.controller.take(operationId)).rejects.toThrow();
    const marker = f.ports.preparation.begin.bind(f.ports.preparation);
    f.ports.preparation.begin = async () => { throw Error('quota'); };
    await expect(f.controller.take(nextId)).rejects.toThrow();
    expect(f.counts().pixels).toBe(0);
    f.ports.preparation.begin = marker;
    const saved = fixture();
    await saved.controller.prepare();
    await saved.controller.take(operationId);
    expect((await saved.controller.discard(operationId)).phase).toBe('empty');
    expect(saved.counts()).toEqual({ pixels: 1, posts: 1, checks: 0 });
});

test('default UUID is generated without an unbound native method and public view carries only approved keys', async () => {
    const f = fixture(), controller = new StepScreenshotCaptureController({ ...f.ports, uuid: undefined });
    const view = await controller.prepare();
    expect(view.operationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(Object.keys(view).sort()).toEqual(['operationId', 'phase', 'target']);
});
test('ignored native-hint timeout cannot prepare, preflight or acquire after its late completion', async () => {
    const f = fixture(); f.ports.timeoutMs = 10;
    let release!: (value: ReturnType<typeof hint>) => void;
    f.ports.readHint = () => new Promise(resolve => { release = resolve; });
    await expect(f.controller.prepare()).rejects.toThrow(); release(hint()); await Promise.resolve();
    expect(f.values[sessionKey]).toBeUndefined(); expect(f.values[localKey]).toBeUndefined(); expect(f.events).not.toContain('review'); expect(f.counts().posts).toBe(0);
});

test('deadline releases admission held by ignored workflow read; its late completion cannot touch a newer owner', async () => {
    const f = fixture(); f.ports.timeoutMs = 10;
    let reads = 0, release!: (value: null) => void;
    f.ports.admission = new CaptureAdmission({
        workflowRecord: () => ++reads === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve(null),
        stepScreenshotRecord: () => f.ports.storage.read(),
    });
    await expect(f.controller.prepare()).rejects.toThrow();
    f.ports.uuid = () => nextId;
    expect((await f.controller.prepare()).operationId).toBe(nextId);
    release(null); await Promise.resolve(); await Promise.resolve();
    expect(f.events.filter(event => event === 'hint')).toHaveLength(1);
    expect((await f.ports.preparation.read())?.operationId).toBe(nextId);
    expect(f.counts().pixels).toBe(0); expect(f.counts().posts).toBe(0);
});

test('retirement while attempted-marker storage read is held prevents its undispatched write and native acquisition', async () => {
    const f = fixture(); await f.controller.prepare();
    let reads = 0, writes = 0, release!: () => void, started!: () => void;
    const blocked = new Promise<void>(resolve => { started = resolve; });
    f.ports.preparation = new StepScreenshotCapturePreparation({
        async get(key) { if (++reads === 2) { started(); await new Promise<void>(resolve => { release = resolve; }); } return { [key]: f.values[key] }; },
        async set(value) { writes++; Object.assign(f.values, structuredClone(value)); },
        async remove(key) { delete f.values[key]; },
    });
    const taking = f.controller.take(operationId); await blocked;
    f.controller.retire(); await expect(taking).rejects.toThrow(); release();
    await f.ports.preparation.read();
    expect(writes).toBe(0); expect((await f.ports.preparation.read())?.attempted).toBe(false);
    expect(f.counts().pixels).toBe(0); expect(f.counts().posts).toBe(0);
});

test('Return bounds held initial and post-status authority reads and never opens after late completion', async () => {
    for (const afterStatus of [false, true]) {
        const f = fixture();
        await f.ports.storage.savePending({ version: 1, scope, target: target(), operationId,
            recovery: { type: 'pending', pngDataUrl: png } }, null);
        f.recover();
        const authority = f.ports.authority;
        let release!: () => void, started!: () => void, held = false, opens = 0;
        const ready = new Promise<void>(resolve => { started = resolve; });
        f.ports.authority = async () => {
            if (!held && (!afterStatus || f.events.includes('check'))) {
                held = true; started(); await new Promise<void>(resolve => { release = resolve; });
            }
            return authority();
        };
        f.ports.timeoutMs = 20;
        const returning = f.controller.returnToPortal(operationId, async () => { opens++; });
        void returning.catch(() => {});
        await ready;
        await expect(returning).rejects.toMatchObject({ status: 408 });
        release();
        await Bun.sleep(0);
        expect(opens).toBe(0);
        expect(f.counts()).toEqual({ pixels: 0, posts: 0, checks: afterStatus ? 1 : 0 });
        expect((f.values[localKey] as { recovery: {type: string} }).recovery.type).toBe('pending');
    }
});

test('retiring Return during a post-status private authority read prevents late tab dispatch', async () => {
    const f = fixture();
    await f.ports.storage.savePending({ version: 1, scope, target: target(), operationId,
        recovery: { type: 'pending', pngDataUrl: png } }, null);
    f.recover();
    const authority = f.ports.authority;
    let release!: () => void, started!: () => void, held = false, opens = 0;
    const ready = new Promise<void>(resolve => { started = resolve; });
    f.ports.authority = async () => {
        if (!held && f.events.includes('check')) {
            held = true; started(); await new Promise<void>(resolve => { release = resolve; });
        }
        return authority();
    };
    const returning = f.controller.returnToPortal(operationId, async () => { opens++; });
    void returning.catch(() => {});
    await ready;
    f.controller.retire();
    await expect(returning).rejects.toMatchObject({ status: 408 });
    release();
    await Bun.sleep(0);
    expect(opens).toBe(0);
    expect(f.counts()).toEqual({ pixels: 0, posts: 0, checks: 1 });
    expect((f.values[localKey] as { recovery: {type: string} }).recovery.type).toBe('pending');
});

test('Return bounds an already-dispatched ignored tab open without pretending to retract it', async () => {
    const f = fixture();
    await f.ports.storage.savePending({ version: 1, scope, target: target(), operationId,
        recovery: { type: 'pending', pngDataUrl: png } }, null);
    f.recover();
    f.ports.timeoutMs = 20;
    let release!: () => void, started!: () => void, opens = 0;
    const ready = new Promise<void>(resolve => { started = resolve; });
    const returning = f.controller.returnToPortal(operationId, async operation => {
        expect(operation).toEqual(receipt()); opens++; started();
        await new Promise<void>(resolve => { release = resolve; });
    });
    void returning.catch(() => {});
    await ready;
    await expect(returning).rejects.toMatchObject({ status: 408 });
    expect(opens).toBe(1);
    expect((f.values[localKey] as { recovery: {type: string} }).recovery.type).toBe('confirmed');
    // Ownership is released after the deadline, while the browser operation may still finish.
    expect((await f.controller.state()).phase).toBe('confirmed');
    release();
    await Bun.sleep(0);
    expect(opens).toBe(1);
    expect(f.counts()).toEqual({ pixels: 0, posts: 0, checks: 1 });
});
