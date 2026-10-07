import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveGeneration, moveOperationId } from './document-moves';
import { demoScreenProposal } from './demo-screen-operations';
import type { createCollaboration } from './collaboration';
export type DemoScreenService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'readDemoScreenOperation' | 'changeDemoScreenOperation'>;
export async function demoScreenRoutes(request: Request, auth: Session | null, service?: DemoScreenService | null, origin?: string) {
    const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/demo-screen-operations\/([^/]+)$/.exec(url.pathname);
    if (!match)
        return null;
    if (!auth)
        throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(match[1]!), operationId = moveOperationId(match[2]);
    if (request.method !== 'GET' && request.method !== 'POST')
        throw new ApiError(405, 'Use GET or POST for a Screen change.');
    if (request.method === 'POST')
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, 'Screen change is temporarily unavailable.');
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === 'GET') {
            if ([...url.searchParams.keys()].some(key => key !== 'generation') || url.searchParams.getAll('generation').length !== 1 || !/^[1-9][0-9]*$/.test(url.searchParams.get('generation')!))
                throw new ApiError(422, 'Choose the exact Draft generation.');
            return service.readDemoScreenOperation(auth, id, moveGeneration(Number(url.searchParams.get('generation'))), operationId);
        }
        if (url.search)
            throw new ApiError(422, 'Submit the Screen change in JSON.');
        // Card creation carries a safe rich body; keep its transport bounded by
        // the same budget as a canonical Draft, before semantic scratch checks.
        return service.changeDemoScreenOperation(auth, id, operationId, demoScreenProposal(id, await finishBody(request, DRAFT_MAX_CANONICAL_BYTES)));
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' }
    });
}
import { DRAFT_MAX_CANONICAL_BYTES } from '@ossie/shared';
