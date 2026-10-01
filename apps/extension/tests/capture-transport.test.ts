import { test, expect } from 'bun:test';
import { CaptureTransport } from '../src/capture-transport';
import type { CaptureScope } from '../src/capture-types';
const scope: CaptureScope = { instanceId: '00000000000000000000000001', actorId: '00000000000000000000000002', organizationId: '00000000000000000000000003', projectId: '00000000000000000000000004', origin: 'https://synthetic.example', kind: 'document', instanceLabel: 'Synthetic', organizationName: 'Team', projectName: 'Project' };
const originalFetch = globalThis.fetch;
const originalChrome = (globalThis as unknown as {
    chrome?: unknown;
}).chrome;
function restore() { globalThis.fetch = originalFetch; (globalThis as unknown as {
    chrome?: unknown;
}).chrome = originalChrome; }
function setup(fetcher: typeof fetch) { (globalThis as unknown as {
    chrome: unknown;
}).chrome = { permissions: { contains: async () => true } }; globalThis.fetch = fetcher; return new CaptureTransport(async () => ({ scope, credential: 'synthetic-independent-credential' })); }
const discovery = () => Response.json({ instance: { id: scope.instanceId, origin: scope.origin }, protocol: { major: 1 } });
test('same-origin replacement instance never receives a pending credential or proposal', async () => {
    const seen: string[] = [];
    const transport = setup((async (input, options) => { seen.push(String(input)); expect(new Headers(options?.headers).has('Authorization')).toBe(false); return Response.json({ instance: { id: '00000000000000000000000099', origin: scope.origin }, protocol: { major: 1 } }); }) as typeof fetch);
    try {
        await expect(transport.json(scope, '/api/extension/capture-sessions', { proposal: 'Synthetic pending' })).rejects.toThrow('original Ossie instance');
        expect(seen).toEqual([scope.origin + '/.well-known/ossie']);
    }
    finally {
        restore();
    }
});
test('exact-origin transport omits cookies, rejects redirects and keeps credential only in header', async () => {
    let requests = 0;
    const transport = setup((async (input, options) => { requests++; expect(options?.credentials).toBe('omit'); expect(options?.redirect).toBe('error'); if (requests === 1)
        return discovery(); expect(String(input)).toBe(scope.origin + '/api/extension/capture-sessions'); expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer synthetic-independent-credential'); expect(options?.body).toBe(JSON.stringify({ kind: 'document' })); return Response.json({ confirmed: true }); }) as typeof fetch);
    try {
        expect(await transport.json(scope, '/api/extension/capture-sessions', { kind: 'document' })).toEqual({ confirmed: true });
        expect(requests).toBe(2);
    }
    finally {
        restore();
    }
});
test('preview parsing accepts bounded WebP bytes and rejects oversized or foreign MIME', async () => {
    for (const response of [new Response(new Uint8Array(512 * 1024 + 1), { headers: { 'Content-Type': 'image/webp' } }), new Response('synthetic', { headers: { 'Content-Type': 'text/html' } })]) {
        let requests = 0;
        const transport = setup((async () => ++requests === 1 ? discovery() : response) as typeof fetch);
        try {
            await expect(transport.preview(scope, '00000000000000000000000005', '00000000000000000000000006')).rejects.toThrow();
        }
        finally {
            restore();
        }
    }
    let requests = 0;
    const transport = setup((async () => ++requests === 1 ? discovery() : new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp' } })) as typeof fetch);
    try {
        expect(await transport.preview(scope, '00000000000000000000000005', '00000000000000000000000006')).toEqual({ dataUrl: 'data:image/webp;base64,AQID' });
    }
    finally {
        restore();
    }
});
