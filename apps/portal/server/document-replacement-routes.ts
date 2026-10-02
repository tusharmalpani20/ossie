import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId } from "./document-moves";
import { replacementProposal } from "./document-replacements";
import type { createCollaboration } from "./collaboration";
export type DocumentReplacementService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "reviewReplacement" | "readReplacement" | "replaceScreenshot">;
function query(url: URL, keys: string[]) {
    if ([...url.searchParams.keys()].some(key => !keys.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1))
        throw new ApiError(422, "Check the exact replacement proposal.");
}
function generation(url: URL) {
    const value = url.searchParams.get("generation")!;
    if (!/^[1-9][0-9]*$/.test(value))
        throw new ApiError(422, "Choose the Draft generation.");
    return moveGeneration(Number(value));
}
export async function documentReplacementRoutes(request: Request, auth: Session | null, service?: DocumentReplacementService | null, origin?: string) {
    const url = new URL(request.url), review = /^\/api\/contents\/([^/]+)\/steps\/([^/]+)\/replacement-review$/.exec(url.pathname), action = /^\/api\/contents\/([^/]+)\/replacement-operations\/([^/]+)$/.exec(url.pathname);
    if (!review && !action)
        return null;
    if (!auth)
        throw new ApiError(401, "Sign in to continue.");
    const id = requiredDraftId((review ?? action)![1]!);
    if (review) {
        if (request.method !== "GET")
            throw new ApiError(405, "Use GET to review screenshot replacements.");
        query(url, ["generation", "replacementAssetId"]);
        const stepId = requiredDraftId(review[2]!), gen = generation(url), replacementAssetId = requiredDraftId(url.searchParams.get("replacementAssetId")!);
        if (!service)
            throw new ApiError(503, "Replacement editing is temporarily unavailable.");
        const result = await service.moveRequest(auth, id, () => service.reviewReplacement(auth, id, stepId, gen, replacementAssetId));
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    const operationId = moveOperationId(action![2]);
    if (request.method !== "GET" && request.method !== "POST")
        throw new ApiError(405, "Use GET or POST for a replacement proposal.");
    if (request.method === "POST")
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, "Replacement editing is temporarily unavailable.");
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === "GET") {
            query(url, ["generation", "stepId", "proposalDigest"]);
            const gen = generation(url), stepId = requiredDraftId(url.searchParams.get("stepId")!), proposalDigest = url.searchParams.get("proposalDigest")!;
            if (!/^[0-9a-f]{64}$/.test(proposalDigest))
                throw new ApiError(422, "Check the exact replacement proposal.");
            return service.readReplacement(auth, id, operationId, { generation: gen, stepId, proposalDigest });
        }
        if (url.search)
            throw new ApiError(422, "Submit the replacement proposal in JSON.");
        const body = await finishBody(request, 16384);
        return service.replaceScreenshot(auth, id, operationId, replacementProposal(id, body));
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
