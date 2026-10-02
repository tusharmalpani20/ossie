import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId } from "./document-moves";
import { replacementHistoryProposal } from "./document-replacement-history";
import type { createCollaboration } from "./collaboration";
export type DocumentReplacementHistoryService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "readReplacementHistory" | "changeReplacementHistory">;
function query(url: URL, keys: string[]) {
    if ([...url.searchParams.keys()].some(key => !keys.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1))
        throw new ApiError(422, "Check the exact saved replacement action proposal.");
}
function generation(url: URL) {
    const value = url.searchParams.get("generation")!;
    if (!/^[1-9][0-9]*$/.test(value))
        throw new ApiError(422, "Choose the Draft generation.");
    return moveGeneration(Number(value));
}
export async function documentReplacementHistoryRoutes(request: Request, auth: Session | null, service?: DocumentReplacementHistoryService | null, origin?: string) {
    const url = new URL(request.url), action = /^\/api\/contents\/([^/]+)\/replacement-history-operations\/([^/]+)$/.exec(url.pathname);
    if (!action)
        return null;
    if (!auth)
        throw new ApiError(401, "Sign in to continue.");
    const id = requiredDraftId(action[1]!);
    const operationId = moveOperationId(action![2]);
    if (request.method !== "GET" && request.method !== "POST")
        throw new ApiError(405, "Use GET or POST for a saved replacement action proposal.");
    if (request.method === "POST")
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, "Saved replacement history is temporarily unavailable.");
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === "GET") {
            query(url, ["generation", "stepId", "proposalDigest"]);
            const gen = generation(url), stepId = requiredDraftId(url.searchParams.get("stepId")!), proposalDigest = url.searchParams.get("proposalDigest")!;
            if (!/^[0-9a-f]{64}$/.test(proposalDigest))
                throw new ApiError(422, "Check the exact saved replacement action proposal.");
            return service.readReplacementHistory(auth, id, operationId, { generation: gen, stepId, proposalDigest });
        }
        if (url.search)
            throw new ApiError(422, "Submit the saved replacement action proposal in JSON.");
        const body = await finishBody(request, 16384);
        return service.changeReplacementHistory(auth, id, operationId, replacementHistoryProposal(id, body));
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
