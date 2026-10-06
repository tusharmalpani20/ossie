import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveGeneration, moveOperationId } from './document-moves';
import { demoHighlightSaveProposal } from './demo-highlight-saves';
import type { createCollaboration } from './collaboration';
export type DemoHighlightSaveService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'readDemoHighlightSaveOperation' | 'changeDemoHighlightSaveOperation'>;
export async function demoHighlightSaveRoutes(request: Request, auth: Session | null, service?: DemoHighlightSaveService | null, origin?: string) {
    const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/demo-highlight-save-operations\/([^/]+)$/.exec(url.pathname);
    if (!match)
        return null;
    if (!auth)
        throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(match[1]!), operationId = moveOperationId(match[2]);
    if (request.method !== 'GET' && request.method !== 'POST')
        throw new ApiError(405, 'Use GET or POST for a Highlight Save.');
    if (request.method === 'POST')
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, 'Highlight Save is temporarily unavailable.');
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === 'GET') {
            if ([...url.searchParams.keys()].some(key => key !== 'generation') || url.searchParams.getAll('generation').length !== 1 || !/^[1-9][0-9]*$/.test(url.searchParams.get('generation')!))
                throw new ApiError(422, 'Choose the exact Draft generation.');
            return service.readDemoHighlightSaveOperation(auth, id, moveGeneration(Number(url.searchParams.get('generation'))), operationId);
        }
        if (url.search)
            throw new ApiError(422, 'Submit the Highlight Save in JSON.');
        // Both literal bundles can contain maximum-length escaped Unicode labels.
        return service.changeDemoHighlightSaveOperation(auth, id, operationId, demoHighlightSaveProposal(id, await finishBody(request, 131072)));
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' }
    });
}
