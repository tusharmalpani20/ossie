import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId, moveProposal } from "./document-moves";
import type { createCollaboration } from "./collaboration";
export type DocumentMoveService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "moveDocument" | "readMoveOperation">;
export async function documentMoveRoutes(request: Request, auth: Session | null, service?: DocumentMoveService | null, origin?: string) {
  const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/move-operations\/([^/]+)$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401,"Sign in to continue.");
  const contentId = requiredDraftId(match[1]!), operationId = moveOperationId(match[2]);
  if (!service) throw new ApiError(503,"Draft collaboration is temporarily unavailable. Reconnect before moving blocks.");
  if (request.method !== "GET" && request.method !== "POST") throw new ApiError(405,"Use GET or POST for a move operation.");
  if (request.method === "POST") requirePortalOrigin(request,origin);
  const result = await service.moveRequest(auth,contentId,async () => {
    if (request.method === "GET") {
      if ([...url.searchParams.keys()].some(key=>key!=="generation") || url.searchParams.getAll("generation").length!==1) throw new ApiError(422,"Choose the Draft generation.");
      const generation = moveGeneration(Number(url.searchParams.get("generation")));
      return service.readMoveOperation(auth,contentId,generation,operationId);
    }
    if (url.search) throw new ApiError(422,"Submit the move guard in JSON.");
    const proposal = moveProposal(await finishBody(request,16384));
    return service.moveDocument(auth,contentId,operationId,proposal);
  });
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
