import type { Session } from "./core";
import { ApiError, requirePortalOrigin } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveOperationId } from "./document-moves";
import { restoreProposal } from "./document-restore";
import type { createCollaboration } from "./collaboration";
export type DocumentRestoreService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "reviewRestore" | "readRestore" | "restoreDocument">;
export async function documentRestoreRoutes(request: Request, auth: Session | null, service?: DocumentRestoreService | null, origin?: string) {
  const url = new URL(request.url), review = /^\/api\/contents\/([^/]+)\/history\/([^/]+)\/restore-review$/.exec(url.pathname), action = /^\/api\/contents\/([^/]+)\/restore-operations\/([^/]+)$/.exec(url.pathname);
  if (!review && !action)
    return null;
  if (!auth)
    throw new ApiError(401, "Sign in to continue.");
  const contentId = requiredDraftId((review ?? action)![1]!);
  if (review) {
    if (request.method !== "GET")
      throw new ApiError(405, "Use GET to review a Draft restoration.");
    if (url.search)
      throw new ApiError(422, "Choose the exact saved Draft point.");
    const historyId = requiredDraftId(review[2]!);
    if (!service)
      throw new ApiError(503, "Draft restoration is temporarily unavailable.");
    const result = await service.moveRequest(auth, contentId, () => service.reviewRestore(auth, contentId, historyId));
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  }
  const operationId = moveOperationId(action![2]);
  if (request.method !== "GET" && request.method !== "POST")
    throw new ApiError(405, "Use GET or POST for a Draft restoration.");
  if (request.method === "POST")
    requirePortalOrigin(request, origin);
  if (!service)
    throw new ApiError(503, "Draft restoration is temporarily unavailable.");
  // Admission spans the streamed body, before an asynchronous lease lookup or
  // SQL locks can let status overtake an earlier POST from this actor/content.
  const result = await service.moveRequest(auth, contentId, async () => {
    if (request.method === "GET") {
      const keys = ["historyId", "expectedGeneration", "expectedRevision"];
      if ([...url.searchParams.keys()].some(key => !keys.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1))
        throw new ApiError(422, "Check the exact restoration proposal.");
      const historyId = url.searchParams.get("historyId")!;
      for (const key of keys.slice(1))
        if (!/^[1-9][0-9]*$/.test(url.searchParams.get(key)!))
          throw new ApiError(422, "Check the exact restoration proposal.");
      const proposal = restoreProposal({ historyId, expectedGeneration: Number(url.searchParams.get("expectedGeneration")), expectedRevision: Number(url.searchParams.get("expectedRevision")) }, false);
      return service.readRestore(auth, contentId, operationId, proposal);
    }
    if (url.search)
      throw new ApiError(422, "Submit the restoration comparison in JSON.");
    const body = await finishBody(request, 16384);
    return service.restoreDocument(auth, contentId, operationId, restoreProposal(body));
  });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
