import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveGeneration, moveOperationId } from './document-moves';
import { demoTextNoteProposal } from './demo-text-note-operations';
import type { createCollaboration } from './collaboration';
export type DemoTextNoteService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'readDemoTextNoteOperation' | 'changeDemoTextNoteOperation'>;
export async function demoTextNoteRoutes(request: Request, auth: Session | null, service?: DemoTextNoteService | null, origin?: string) {
    const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/demo-text-note-operations\/([^/]+)$/.exec(url.pathname);
    if (!match)
        return null;
    if (!auth)
        throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(match[1]!), operationId = moveOperationId(match[2]);
    if (request.method !== 'GET' && request.method !== 'POST')
        throw new ApiError(405, 'Use GET or POST for a Text note change.');
    if (request.method === 'POST')
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, 'Text note change is temporarily unavailable.');
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === 'GET') {
            if ([...url.searchParams.keys()].some(key => key !== 'generation') || url.searchParams.getAll('generation').length !== 1 || !/^[1-9][0-9]*$/.test(url.searchParams.get('generation')!))
                throw new ApiError(422, 'Choose the exact Draft generation.');
            return service.readDemoTextNoteOperation(auth, id, moveGeneration(Number(url.searchParams.get('generation'))), operationId);
        }
        if (url.search)
            throw new ApiError(422, 'Submit the Text note change in JSON.');
        // Scalar-limited labels can use four UTF-8 bytes or escaped surrogate pairs.
        return service.changeDemoTextNoteOperation(auth, id, operationId, demoTextNoteProposal(id, await finishBody(request, 65536)));
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' }
    });
}
