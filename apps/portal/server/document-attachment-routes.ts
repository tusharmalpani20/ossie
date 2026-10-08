import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId } from "./document-moves";
import { attachmentProposal } from "./document-attachments";
import type { createCollaboration } from "./collaboration";
export type DocumentAttachmentService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "reviewAttachment" | "readAttachment" | "attachScreenshot">;
function query(url: URL, keys: string[], optional: string[] = []) {
    if ([...url.searchParams.keys()].some(key => !keys.includes(key) && !optional.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1) || optional.some(key => url.searchParams.getAll(key).length > 1))
        throw new ApiError(422, "Check the exact attachment proposal.");
}
function generation(url: URL) {
    const value = url.searchParams.get("generation")!;
    if (!/^[1-9][0-9]*$/.test(value))
        throw new ApiError(422, "Choose the Draft generation.");
    return moveGeneration(Number(value));
}
export async function documentAttachmentRoutes(request: Request, auth: Session | null, service?: DocumentAttachmentService | null, origin?: string) {
    const url = new URL(request.url), review = /^\/api\/contents\/([^/]+)\/steps\/([^/]+)\/attachment-review$/.exec(url.pathname), action = /^\/api\/contents\/([^/]+)\/attachment-operations\/([^/]+)$/.exec(url.pathname);
    if (!review && !action)
        return null;
    if (!auth)
        throw new ApiError(401, "Sign in to continue.");
    const id = requiredDraftId((review ?? action)![1]!);
    if (review) {
        if (request.method !== "GET")
            throw new ApiError(405, "Use GET to review screenshot attachments.");
        query(url, ["generation", "attachmentAssetId"], ["captureOperationId"]);
        const captureOperationId = url.searchParams.has("captureOperationId") ? moveOperationId(url.searchParams.get("captureOperationId")!) : undefined;
        const stepId = requiredDraftId(review[2]!), gen = generation(url), attachmentAssetId = requiredDraftId(url.searchParams.get("attachmentAssetId")!);
        if (!service)
            throw new ApiError(503, "Attachment editing is temporarily unavailable.");
        const result = await service.moveRequest(auth, id, () => service.reviewAttachment(auth, id, stepId, gen, attachmentAssetId, captureOperationId));
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    const operationId = moveOperationId(action![2]);
    if (request.method !== "GET" && request.method !== "POST")
        throw new ApiError(405, "Use GET or POST for an attachment proposal.");
    if (request.method === "POST")
        requirePortalOrigin(request, origin);
    if (!service)
        throw new ApiError(503, "Attachment editing is temporarily unavailable.");
    const result = await service.moveRequest(auth, id, async () => {
        if (request.method === "GET") {
            query(url, ["generation", "stepId", "proposalDigest"]);
            const gen = generation(url), stepId = requiredDraftId(url.searchParams.get("stepId")!), proposalDigest = url.searchParams.get("proposalDigest")!;
            if (!/^[0-9a-f]{64}$/.test(proposalDigest))
                throw new ApiError(422, "Check the exact attachment proposal.");
            return service.readAttachment(auth, id, operationId, { generation: gen, stepId, proposalDigest });
        }
        if (url.search)
            throw new ApiError(422, "Submit the attachment proposal in JSON.");
        const body = await finishBody(request, 16384);
        return service.attachScreenshot(auth, id, operationId, attachmentProposal(id, body));
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
