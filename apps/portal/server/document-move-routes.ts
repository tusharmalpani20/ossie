import { sectionMoveProposal } from "./document-section-moves";
import {textProposal} from "./document-text-operations";
import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId, moveProposal } from "./document-moves";
import type { createCollaboration } from "./collaboration";
export type DocumentMoveService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "moveRequest" | "moveDocument" | "readMoveOperation" | "readTextOperation" | "changeDocumentText" | "readSectionMoveOperation" | "moveDocumentSection">;
export async function documentMoveRoutes(request: Request, auth: Session | null, service?: DocumentMoveService | null, origin?: string) {
  const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/(move|text|section-move)-operations\/([^/]+)$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401,"Sign in to continue.");
  const contentId = requiredDraftId(match[1]!), operationId = moveOperationId(match[3]);
  if (!service) throw new ApiError(503,"Draft collaboration is temporarily unavailable. Reconnect before changing this Draft.");
  if (request.method !== "GET" && request.method !== "POST") throw new ApiError(405,"Use GET or POST for a Draft action.");
  if (request.method === "POST") requirePortalOrigin(request,origin);
  const result = await service.moveRequest(auth,contentId,async () => {
    if (request.method === "GET") {
      if ([...url.searchParams.keys()].some(key=>key!=="generation") || url.searchParams.getAll("generation").length!==1) throw new ApiError(422,"Choose the Draft generation.");
      const generation = moveGeneration(Number(url.searchParams.get("generation")));
      return match[2]==="section-move"?service.readSectionMoveOperation(auth,contentId,generation,operationId):match[2]==="text"?service.readTextOperation(auth,contentId,generation,operationId):service.readMoveOperation(auth,contentId,generation,operationId);
    }
    if (url.search) throw new ApiError(422,"Submit the Draft action guard in JSON.");
    const body=await finishBody(request,16384);
    return match[2]==="section-move"?service.moveDocumentSection(auth,contentId,operationId,sectionMoveProposal(body)):match[2]==="text"?service.changeDocumentText(auth,contentId,operationId,textProposal(body)):service.moveDocument(auth,contentId,operationId,moveProposal(body));
  });
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
