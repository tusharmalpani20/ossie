import { expect, test } from 'bun:test';
import { api, ApiError } from './api';
// Real native fetch/body cancellation, rather than a mock that supplies a timeout.
test('optional read cancellation bounds stalled JSON bodies and keeps failure distinct from success', async () => {
    let release!: () => void;
    const received = new Promise<void>(resolve => { release = resolve; });
    const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(request) {
            if (new URL(request.url).pathname === '/held')
                return new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"project":')); release(); } }), { headers: { 'Content-Type': 'application/json' } });
            return Response.json({ ok: true });
        } });
    const abort = new AbortController();
    try {
        const read = api(server.url.origin + '/held', undefined, abort.signal).then(() => ({ success: true, error: null }), error => ({ success: false, error }));
        await received;
        abort.abort();
        const result = await read;
        expect(result.success).toBe(false);
        expect(result.error).toBeInstanceOf(ApiError);
        expect(result.error.status).toBe(0);
        expect(await api<{
            ok: boolean;
        }>(server.url.origin + '/ready')).toEqual({ ok: true });
    }
    finally {
        server.stop(true);
    }
}, 5000);
