import { instanceHostPermission } from './instance-origin';
import type { CaptureScope } from './capture-types';
/** Internal only: credentials stay in the service worker and never form a URL. */
export type CaptureAuthority = {
    scope: CaptureScope;
    credential: string;
};
export class CaptureError extends Error {
    constructor(message: string, public status = 0) { super(message); }
}
export const captureId = (id: unknown): id is string => typeof id === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id);
export const operationId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
async function boundedBytes(response: Response, maximum: number) {
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        if (reader)
            for (;;) {
                const next = await reader.read();
                if (next.done)
                    break;
                size += next.value.byteLength;
                if (size > maximum) {
                    await reader.cancel();
                    throw new CaptureError('The instance response was too large to confirm.');
                }
                chunks.push(next.value);
            }
    }
    catch (error) {
        if (error instanceof CaptureError)
            throw error;
        throw new CaptureError('The instance response was interrupted. Check the original outcome.');
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}
export class CaptureTransport {
    constructor(private authority: (scope: CaptureScope) => Promise<CaptureAuthority>) { }
    private async response(scope: CaptureScope, path: string, body?: unknown | FormData, preview = false) {
        const auth = await this.authority(scope);
        if (!await chrome.permissions.contains({ origins: [instanceHostPermission(scope.origin)] }))
            throw new CaptureError('Restore access to the original instance before checking capture.', 403);
        // A replacement deployment at the same origin is not the original capture destination.
        let discovery: Response;
        try {
            discovery = await fetch(scope.origin + '/.well-known/ossie', { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000) });
        }
        catch {
            throw new CaptureError('The original instance could not be reached. Capture stays paused.');
        }
        let identity: {
            instance?: {
                id?: string;
                origin?: string;
            };
            protocol?: {
                major?: number;
            };
        };
        try {
            identity = JSON.parse(new TextDecoder().decode(await boundedBytes(discovery, 16384)));
        }
        catch {
            throw new CaptureError('The original instance identity could not be confirmed.');
        }
        if (!discovery.ok || identity.instance?.id !== scope.instanceId || identity.instance.origin !== scope.origin || identity.protocol?.major !== 1)
            throw new CaptureError('This origin no longer identifies the original Ossie instance. Recovery cannot move to another instance.', 409);
        let response: Response;
        try {
            response = await fetch(scope.origin + path, { method: body === undefined ? 'GET' : 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${auth.credential}`, ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
        }
        catch {
            throw new CaptureError('The instance could not confirm this action. Check its exact outcome before retrying.');
        }
        if (preview && response.ok) {
            if (response.headers.get('content-type')?.split(';')[0] !== 'image/webp')
                throw new CaptureError('The screenshot preview could not be confirmed.');
            const width = response.headers.get('X-Ossie-Source-Width'), height = response.headers.get('X-Ossie-Source-Height');
            const dimension = (value: string | null) => value !== null && /^[1-9][0-9]{0,4}$/.test(value) && Number(value) <= 32768;
            if ((width !== null || height !== null) && (!dimension(width) || !dimension(height)))
                throw new CaptureError('The screenshot source geometry could not be confirmed.');
            return { bytes: await boundedBytes(response, 512 * 1024),
                ...(width !== null && height !== null ? { source: { width: Number(width), height: Number(height) } } : {}) };
        }
        const bytes = await boundedBytes(response, 512 * 1024);
        let data: Record<string, unknown>;
        try {
            data = JSON.parse(new TextDecoder().decode(bytes));
        }
        catch {
            throw new CaptureError('The instance response could not be confirmed.', response.ok ? 0 : response.status);
        }
        if (!response.ok)
            throw new CaptureError(typeof data.error === 'string' ? data.error : 'The original instance rejected this capture request.', response.status);
        return data;
    }
    async json<T>(scope: CaptureScope, path: string, body?: unknown | FormData): Promise<T> { return await this.response(scope, path, body) as T; }
    async preview(scope: CaptureScope, sessionId: string, actionId: string) {
        if (!captureId(sessionId) || !captureId(actionId))
            throw new CaptureError('Choose a confirmed action.');
        const preview = await this.response(scope, `/api/extension/capture-sessions/${sessionId}/actions/${actionId}/thumbnail`, undefined, true) as { bytes: Uint8Array; source?: { width: number; height: number } };
        const bytes = preview.bytes;
        let text = '';
        for (let offset = 0; offset < bytes.length; offset += 8192)
            text += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        return { dataUrl: 'data:image/webp;base64,' + btoa(text), ...(preview.source ? { source: preview.source } : {}) };
    }
}
