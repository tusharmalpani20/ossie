import type { SQL } from "bun";
import { mcpScreenshotMaxBytes, toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { permitsProjectTool } from "@ossie/mcp/policy";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { decodeMediaImage } from "../media-image";
import type { MediaStorage } from "../media-storage";
import { releaseMediaUploadFiles, reserveMediaUploadFiles, storeMediaUpload } from "../media-upload";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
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

async function decodeScreenshot(input: Extract<ToolInput<typeof tool>, {data_base64: string}>, storage: MediaStorage, signal: AbortSignal) {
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
      if ("transfer" in input) {
        const upload = new URL(request.origin + "/mcp/connections/" + request.connectionId + "/uploads/" + input.operation_id);
        upload.search = new URLSearchParams({ project_id: input.project_id, filename: input.filename, mime_type: input.mime_type }).toString();
        const result = { upload_url: upload.href, method: "PUT", mime_type: input.mime_type,
          max_bytes: Math.min(storage.maxFileBytes, binaryMax), operation_id: input.operation_id };
        request.guardOutput(async (tx, authority) => { await mcpProjectAccess(tx, authority, tool, input.project_id, []); });
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
      }
      if (inFlight >= 2) return { isError: true, content: [{ type: "text", text: "Screenshot uploads are busy. Try again." }] };
      inFlight++;
      try {
        const image = await decodeScreenshot(input, storage, signal);
        signal.throwIfAborted();
        const outcome = await commitScreenshot(db, storage, request, input, image, signal);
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

const binaryMax = 8 * 1024 * 1024;
async function commitScreenshot(db: SQL, storage: MediaStorage, request: Parameters<typeof withMcpAuthority>[1],
  input: ToolInput<typeof tool>, image: Awaited<ReturnType<typeof decodeMediaImage>>, signal: AbortSignal) {
  const keys = await reserveMediaUploadFiles(db);
  const identity = {
    tool, target: { project_id: input.project_id }, operationId: input.operation_id,
    proposalDigest: mcpProposalDigest({ tool, arguments: "transfer" in input ? { ...input, sha256: image.sha256 } : input }),
  };
  return await withMcpAuthority(db, request, async (tx, authority) => {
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
}

export function binaryScreenshotUploads(db: SQL, storage: MediaStorage, origin: string) {
  let active = 0;
  const pending = new Set<{ key: string; projectId: string }>();
  const uploadKey = (authority: LockedMcpAuthority, id: string) =>
    JSON.stringify([authority.userId, authority.connectionId, authority.lineage.kind, authority.lineage.authorizationId, id.toLowerCase()]);
  async function receive(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    const match = /^\/mcp\/connections\/([0-7][0-9A-HJKMNP-TV-Z]{25})\/uploads\/([^/]+)$/.exec(url.pathname);
    if (!match) return null;
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
    if (url.host !== new URL(origin).host || request.method !== "PUT" ||
        (request.headers.has("origin") && request.headers.get("origin") !== origin)) return reply({ error: "Upload unavailable." }, 404);
    const input = toolInputs.upload_screenshot.safeParse({
      transfer: "binary", operation_id: match[2],
      project_id: url.searchParams.get("project_id"), filename: url.searchParams.get("filename"), mime_type: url.searchParams.get("mime_type"),
    });
    if (!input.success || request.headers.get("content-type") !== input.data.mime_type) return reply({ error: "Check the upload metadata." }, 422);
    if (active >= 2) return reply({ error: "Uploads are busy. Try again." }, 429);
    const grant = { origin, connectionId: match[1]!, authorization: request.headers.get("authorization") };
    const limit = Math.min(binaryMax, storage.maxFileBytes);
    if (Number(request.headers.get("content-length")) > limit) return reply({ error: "Screenshot exceeds upload limit." }, 413);
    active++;
    let tracking: { key: string; projectId: string } | undefined;
    try {
      const key = await withMcpAuthority(db, grant, async (tx, authority) => {
        await mcpProjectAccess(tx, authority, tool, input.data.project_id, []);
        return uploadKey(authority, input.data.operation_id);
      });
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
      signal.throwIfAborted();
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: "Screenshot body is required." }, 422);
      tracking = { key, projectId: input.data.project_id };
      pending.add(tracking);
      const chunks: Uint8Array[] = [];
      let size = 0;
      const cancel = () => { void reader.cancel().catch(() => {}); };
      signal.addEventListener("abort", cancel, { once: true });
      try {
        for (;;) {
          const part = await reader.read();
          signal.throwIfAborted();
          if (part.done) break;
          size += part.value.length;
          if (size > limit) { cancel(); return reply({ error: "Screenshot exceeds upload limit." }, 413); }
          chunks.push(part.value);
        }
      } finally { signal.removeEventListener("abort", cancel); reader.releaseLock(); }
      const image = await decodeMediaImage(Buffer.concat(chunks, size), input.data.mime_type, input.data.filename, true);
      signal.throwIfAborted();
      return reply(await commitScreenshot(db, storage, grant, input.data, image, signal));
    } finally {
      if (tracking) pending.delete(tracking);
      active--;
    }
  }
  return {
    fetch: receive,
    pendingProjectId(authority: LockedMcpAuthority, operationId: string) {
      const key = uploadKey(authority, operationId);
      for (const entry of pending) if (entry.key === key) return entry.projectId;
    },
  };
}
