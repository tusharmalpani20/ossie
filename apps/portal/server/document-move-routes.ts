import { sectionProposal } from "./document-section-operations";
import { sectionMoveProposal } from "./document-section-moves";
import {textProposal} from "./document-text-operations";
import { ApiError, requirePortalOrigin, type Session } from "./core";
import { finishBody, requiredDraftId } from "./content-validation";
import { moveGeneration, moveOperationId, moveProposal } from "./document-moves";
import type { createCollaboration } from "./collaboration";
export type DocumentMoveService = Pick<Awaited<ReturnType<typeof createCollaboration>>, "readDemoTextNoteSaveOperation" | "changeDemoTextNoteSaveOperation" | "readDemoTextNoteOperation" | "changeDemoTextNoteOperation" | "readDemoHighlightOperation" | "changeDemoHighlightOperation" | "readDemoHighlightSaveOperation" | "changeDemoHighlightSaveOperation" | "readDemoCtaSaveOperation" | "changeDemoCtaSaveOperation" | "readDemoCtaOperation" | "changeDemoCtaOperation" | "readDemoGuideOperation" | "changeDemoGuideOperation" | "readDemoGuideDestinationOperation" | "changeDemoGuideDestinationOperation" | "readDemoChapterMoveOperation" | "changeDemoChapterMoveOperation" | "readDemoScreenMoveOperation" | "changeDemoScreenMoveOperation" | "readDemoChapterOperation" | "changeDemoChapterOperation" | "readDemoScreenOperation" | "changeDemoScreenOperation" | "readDemoScreenReplacementOperation" | "changeDemoScreenReplacementOperation" | "readDemoScreenCropOperation" | "changeDemoScreenCropOperation" | "readGifOperation" | "changeGifOperation" | "readDividerOperation" | "changeDividerOperation" | "readHeaderOperation" | "changeHeaderOperation" | "readCalloutOperation" | "changeCalloutOperation" | "readStepOperation" | "changeStepOperation" | "readRedactionHistory" | "changeRedactionHistory" | "readAttachmentHistory" | "changeAttachmentHistory" | "readRemovalHistory" | "changeRemovalHistory" | "readReplacementHistory" | "changeReplacementHistory" | "readAnnotationHistory" | "changeAnnotationHistory" | "reviewAttachment" | "readAttachment" | "attachScreenshot" | "reviewRemoval" | "readRemoval" | "removeScreenshot" | "reviewReplacement" | "readReplacement" | "replaceScreenshot" | "reviewRedaction" | "readRedaction" | "redactDocument" | "reviewAnnotations" | "readAnnotations" | "saveAnnotations" | "reviewRestore" | "readRestore" | "restoreDocument" | "moveRequest" | "moveDocument" | "readMoveOperation" | "readTextOperation" | "changeDocumentText" | "readSectionMoveOperation" | "moveDocumentSection" | "readSectionOperation" | "changeDocumentSection">;
export async function documentMoveRoutes(request: Request, auth: Session | null, service?: DocumentMoveService | null, origin?: string) {
  const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/(move|text|section-move|section)-operations\/([^/]+)$/.exec(url.pathname);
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
      if(match[2]==="section")return service.readSectionOperation(auth,contentId,generation,operationId);
      if(match[2]==="section-move")return service.readSectionMoveOperation(auth,contentId,generation,operationId);
      if(match[2]==="text")return service.readTextOperation(auth,contentId,generation,operationId);
      return service.readMoveOperation(auth,contentId,generation,operationId);
    }
    if (url.search) throw new ApiError(422,"Submit the Draft action guard in JSON.");
    const body=await finishBody(request,16384);
    if(match[2]==="section")return service.changeDocumentSection(auth,contentId,operationId,sectionProposal(body));
    if(match[2]==="section-move")return service.moveDocumentSection(auth,contentId,operationId,sectionMoveProposal(body));
    if(match[2]==="text")return service.changeDocumentText(auth,contentId,operationId,textProposal(body));
    return service.moveDocument(auth,contentId,operationId,moveProposal(body));
  });
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
