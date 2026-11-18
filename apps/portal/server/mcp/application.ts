import type { SQL } from "bun";
import type { Pool } from "pg";
import { toolIds } from "@ossie/mcp/policy";
import type { createCollaboration } from "../collaboration";
import type { MediaStorage } from "../media-storage";
import { contentImageBinding } from "./content-image";
import { createDraftReceiptGuard, draftCreationBinding } from "./creation-tool";
import { authorizeMcpDemoEditResult } from "./demo-edit";
import { directoryToolBindings } from "./directory-tools";
import { distributionToolBindings } from "./distribution-tools";
import { authorizeMcpDocumentEditResult } from "./document-edit";
import { draftEditBindings } from "./edit-tools";
import type { McpExportStorage } from "./export-run";
import { exportReceiptGuard, privateExportBinding } from "./export-tools";
import { historyReadBinding } from "./history-read";
import { createMcpHttpRoutes } from "./http-routes";
import { linkReceiptGuards, linkWriteBindings } from "./link-write";
import { operationStatusBinding } from "./operation-status";
import { privateCitationUrl } from "./private-citations";
import { createProjectReceiptGuard, projectCreationBinding } from "./project-create";
import { publicationValidationBinding } from "./publication-review";
import { publicationReceiptGuard, publicationWriteBinding } from "./publication-write";
import { binaryScreenshotUploads, screenshotUploadBinding, screenshotUploadReceiptGuard } from "./screenshot-upload";
import { projectMediaBinding } from "./project-media";
import { structureEditBinding, structureEditReceiptGuard } from "./structure-edit";
import { draftScreenshotBinding, draftScreenshotReceiptGuard } from "./screenshot-edit";
import { redactScreenshotBinding, redactScreenshotReceiptGuard } from "./screenshot-redaction";
import { sourceToolBindings, type PrivateCitation } from "./source-tools";

export type McpApplicationOptions = {
  origin: string;
  secret: string;
  media: MediaStorage;
  exportStorage: McpExportStorage;
  collaboration: Awaited<ReturnType<typeof createCollaboration>>;
};

/** Compose the entire catalogue with the portal's canonical citation reader. */
export function createMcpApplication(db: SQL, providerDb: Pool, options: McpApplicationOptions) {
  const { origin, secret, media, exportStorage, collaboration } = options;
  const citation: PrivateCitation = locator => privateCitationUrl(origin, locator);
  if (Buffer.byteLength(secret) < 32) throw new Error("The MCP OAuth secret must contain at least 32 bytes.");
  const uploads = binaryScreenshotUploads(db, media, origin);
  const bindings = [
    ...directoryToolBindings(db, secret),
    projectCreationBinding(db),
    ...sourceToolBindings(db, secret, citation),
    ...distributionToolBindings(db, secret),
    screenshotUploadBinding(db, media),
    draftCreationBinding(db, { origin, storage: media, secret }),
    projectMediaBinding(db, secret),
    structureEditBinding(db, collaboration, media, secret),
    draftScreenshotBinding(db, collaboration, media, secret),
    redactScreenshotBinding(db, collaboration, media, secret),
    ...draftEditBindings(db, collaboration),
    publicationValidationBinding(db, media),
    publicationWriteBinding(db, collaboration, media),
    ...linkWriteBindings(db),
    operationStatusBinding(db, {
      create_project: createProjectReceiptGuard,
      upload_screenshot: screenshotUploadReceiptGuard,
      create_draft: createDraftReceiptGuard,
      edit_draft_structure: structureEditReceiptGuard,
      edit_draft_screenshot: draftScreenshotReceiptGuard,
      redact_screenshot: redactScreenshotReceiptGuard,
      update_document_block: authorizeMcpDocumentEditResult,
      update_demo_screen: authorizeMcpDemoEditResult,
      publish_content: publicationReceiptGuard,
      ...linkReceiptGuards,
      export_document: exportReceiptGuard(exportStorage),
    }, uploads.pendingProjectId),
    privateExportBinding(db, media, exportStorage),
    historyReadBinding(db, secret, citation),
    contentImageBinding(db, media),
  ];
  const mounted = new Set(bindings.map(binding => binding.id));
  if (bindings.length !== toolIds.length || toolIds.some(tool => !mounted.has(tool))) {
    throw new Error("The MCP release requires the complete tool catalogue.");
  }
  return createMcpHttpRoutes(db, providerDb, origin, secret, bindings, undefined, exportStorage, uploads.fetch);
}
