import type { SQL } from "bun";
import { mcpScreenshotMaxBytes, type ToolInput } from "@ossie/mcp/contracts";
import { permitsProjectTool } from "@ossie/mcp/policy";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { decodeMediaImage } from "../media-image";
import type { MediaStorage } from "../media-storage";
import { releaseMediaUploadFiles, reserveMediaUploadFiles, storeMediaUpload } from "../media-upload";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectAccess } from "./authority";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

const tool = "upload_screenshot" as const;
const unavailable = () => new ApiError(404, "This screenshot upload is unavailable.");

export const screenshotUploadReceiptGuard: OperationReceiptGuard = async (tx, authority, result, policy) => {
  if (typeof result.project_id !== "string" || typeof result.asset_id !== "string") throw unavailable();
  const projectId = result.project_id;
  if (!permitsProjectTool(policy, tool, { projectId, organizationId: authority.configured.organizationId, canManage: false })) {
    throw unavailable();
  }
  await mcpProjectAccess(tx, authority, tool, projectId, []);
  const [asset] = await tx`SELECT id FROM media_assets WHERE project_id=${projectId} AND id=${result.asset_id}
    AND sha256=${String(result.sha256)} FOR SHARE`;
  if (!asset) throw unavailable();
  return result;
};

async function decodeScreenshot(input: ToolInput<typeof tool>, storage: MediaStorage, signal: AbortSignal) {
  const bytes = Buffer.from(input.data_base64, "base64");
  if (bytes.byteLength > Math.min(storage.maxFileBytes, mcpScreenshotMaxBytes)) {
    throw new ApiError(413, "This screenshot exceeds the upload limit. Use an image under 700 KiB and the deployment limit.");
  }
  if (bytes.toString("base64") !== input.data_base64) throw new ApiError(422, "Use standard padded base64.");
  signal.throwIfAborted();
  return decodeMediaImage(bytes, input.mime_type, input.filename, true);
}

export function screenshotUploadBinding(db: SQL, storage: MediaStorage) {
  let inFlight = 0;
  return bindTool<McpResourceRequest, typeof tool>(tool, {
    annotations: { idempotentHint: true },
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, authority) => mcpProjectAccess(tx, authority, tool, input.project_id, []));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) return false;
        throw error;
      }
    },
    async run(request, input, { signal }) {
      if (inFlight >= 2) return { isError: true, content: [{ type: "text", text: "Screenshot uploads are busy. Try again." }] };
      inFlight++;
      try {
        const image = await decodeScreenshot(input, storage, signal);
        signal.throwIfAborted();
        const keys = await reserveMediaUploadFiles(db);
        const identity = {
          tool, target: { project_id: input.project_id }, operationId: input.operation_id,
          proposalDigest: mcpProposalDigest({ tool, arguments: input }),
        };
        const outcome = await withMcpAuthority(db, request, async (tx, authority) => {
          const project = await mcpProjectAccess(tx, authority, tool, input.project_id, []);
          const result = await commitMcpOperation(tx, authority, identity, async () => {
            signal.throwIfAborted();
            const stored = await storeMediaUpload(tx, storage, keys, project, {
              userId: authority.userId,
              async assertCurrent() { signal.throwIfAborted(); await authority.assertCurrent(tx); },
            }, image);
            return { state: "committed", result: {
              project_id: project.id, asset_id: stored.assetId, filename: image.filename, mime_type: image.mimeType,
              width: image.width, height: image.height, byte_size: image.bytes.byteLength, sha256: image.sha256,
              duplicate: stored.duplicate, operation_id: identity.operationId, proposal_digest: identity.proposalDigest,
              image: { upload_operation_id: identity.operationId, proposal_digest: identity.proposalDigest },
            } };
          }, (result, policy) => screenshotUploadReceiptGuard(tx, authority, result, policy));
          await releaseMediaUploadFiles(tx, keys);
          signal.throwIfAborted();
          return result;
        });
        const saved = "result" in outcome ? outcome.result : undefined;
        if (saved) request.guardOutput(async (tx, authority) => {
          await screenshotUploadReceiptGuard(tx, authority, saved, effectiveMcpPolicy(authority));
        });
        return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message
          : "The upload outcome could not be confirmed. Check the operation status before retrying.";
        return { isError: true, content: [{ type: "text", text: message }] };
      } finally {
        inFlight--;
      }
    },
  });
}
