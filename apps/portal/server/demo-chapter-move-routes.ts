import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveGeneration, moveOperationId } from './document-moves';
import { demoChapterMoveProposal } from './demo-chapter-moves';
import type { createCollaboration } from './collaboration';
export type DemoChapterMoveService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'readDemoChapterMoveOperation' | 'changeDemoChapterMoveOperation'>;
export async function demoChapterMoveRoutes(request: Request, auth: Session | null, service?: DemoChapterMoveService | null, origin?: string) {
    const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/demo-chapter-move-operations\/([^/]+)$/.exec(url.pathname);
    if (!match)
        return null;
    if (!auth)
        throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(match[1]!), operationId = moveOperationId(match[2]);
    if (request.method !== 'GET' && request.method !== 'POST')
        throw new ApiError(405, 'Use GET or POST for a Chapter move.');
    if (request.method === 'POST')
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, 'Chapter move is temporarily unavailable.');
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === 'GET') {
            if ([...url.searchParams.keys()].some(key => key !== 'generation') || url.searchParams.getAll('generation').length !== 1 || !/^[1-9][0-9]*$/.test(url.searchParams.get('generation')!))
                throw new ApiError(422, 'Choose the exact Draft generation.');
            return service.readDemoChapterMoveOperation(auth, id, moveGeneration(Number(url.searchParams.get('generation'))), operationId);
        }
        if (url.search)
            throw new ApiError(422, 'Submit the Chapter move in JSON.');
        return service.changeDemoChapterMoveOperation(auth, id, operationId, demoChapterMoveProposal(id, await finishBody(request, 16384)));
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' }
    });
}
