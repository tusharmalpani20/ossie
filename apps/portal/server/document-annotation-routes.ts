import { DRAFT_MAX_CANONICAL_BYTES } from "@ossie/shared";
import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId } from "./document-moves";
import { annotationProposal } from "./document-annotations";
import type { createCollaboration } from "./collaboration";
export type DocumentAnnotationService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "reviewAnnotations" | "readAnnotations" | "saveAnnotations">;
function query(url: URL, keys: string[]) { if ([...url.searchParams.keys()].some(key => !keys.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1))
    throw new ApiError(422, "Check the exact annotation proposal."); }
function generation(url: URL) { const value = url.searchParams.get("generation")!; if (!/^[1-9][0-9]*$/.test(value))
    throw new ApiError(422, "Choose the Draft generation."); return moveGeneration(Number(value)); }
export async function documentAnnotationRoutes(request: Request, auth: Session | null, service?: DocumentAnnotationService | null, origin?: string) {
    const url = new URL(request.url), review = /^\/api\/contents\/([^/]+)\/steps\/([^/]+)\/annotation-review$/.exec(url.pathname), action = /^\/api\/contents\/([^/]+)\/annotation-operations\/([^/]+)$/.exec(url.pathname);
    if (!review && !action)
        return null;
    if (!auth)
        throw new ApiError(401, "Sign in to continue.");
    const id = requiredDraftId((review ?? action)![1]!);
    if (review) {
        if (request.method !== "GET")
            throw new ApiError(405, "Use GET to review screenshot annotations.");
        query(url, ["generation"]);
        const stepId = requiredDraftId(review[2]!), gen = generation(url);
        if (!service)
            throw new ApiError(503, "Annotation editing is temporarily unavailable.");
        const result = await service.moveRequest(auth, id, () => service.reviewAnnotations(auth, id, stepId, gen));
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    const operationId = moveOperationId(action![2]);
    if (request.method !== "GET" && request.method !== "POST")
        throw new ApiError(405, "Use GET or POST for a annotation proposal.");
    if (request.method === "POST")
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, "Annotation editing is temporarily unavailable.");
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === "GET") {
            query(url, ["generation", "stepId", "proposalDigest"]);
            const gen = generation(url), stepId = requiredDraftId(url.searchParams.get("stepId")!), proposalDigest = url.searchParams.get("proposalDigest")!;
            if (!/^[0-9a-f]{64}$/.test(proposalDigest))
                throw new ApiError(422, "Check the exact annotation proposal.");
            return service.readAnnotations(auth, id, operationId, { generation: gen, stepId, proposalDigest });
        }
        if (url.search)
            throw new ApiError(422, "Submit the annotation proposal in JSON.");
        // Reuse the aggregate Draft bound; valid 200-label proposals exceed 16KiB.
        const body = await finishBody(request, DRAFT_MAX_CANONICAL_BYTES);
        return service.saveAnnotations(auth, id, operationId, annotationProposal(id, body));
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
