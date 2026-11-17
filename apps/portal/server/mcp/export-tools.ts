import type { SQL } from "bun";
import { ResourceTemplate, bindTool, type RegisterMcpResources } from "@ossie/mcp/server";
import { ApiError } from "../core";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { assertSameArtifact, maxArtifactChunk, readArtifactBytes } from "./artifact-io";
import { readMcpArtifactState } from "./artifact-lifecycle";
import { effectiveMcpPolicy } from "./authority";
import { readMcpContentSource } from "./content-source";
import { mcpExportReceiptGuard, runMcpDocumentExport, type McpExportStorage } from "./export-run";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

const idPattern = "[0-7][0-9A-HJKMNP-TV-Z]{25}";
const rangePattern = new RegExp(`^/(${idPattern})/(0|[1-9][0-9]{0,15})/([1-9][0-9]{0,5})$`);
const locatorTemplate = "ossie-export://artifacts/{artifact}/{offset}/{length}";

function manifest(result: Record<string, unknown>, origin: string) {
  if (typeof result.artifact_id !== "string" || typeof result.bytes !== "number") return result;
  const first = Math.min(result.bytes, maxArtifactChunk);
  return {
    ...result, resource_uri: `ossie-export://artifacts/${result.artifact_id}/0/${first}`,
    resource_template: locatorTemplate, max_chunk_bytes: maxArtifactChunk,
    download_url: new URL(`/api/account/private-exports/${result.artifact_id}`, origin).href,
  };
}

export function exportReceiptGuard(storage: McpExportStorage): OperationReceiptGuard {
  const guard = mcpExportReceiptGuard(storage);
  return async (tx, authority, result, policy) => manifest(await guard(tx, authority, result, policy), new URL(authority.resource).origin);
}

export function privateExportBinding(db: SQL, media: MediaStorage, storage: McpExportStorage) {
  return bindTool<McpResourceRequest, "export_document">("export_document", {
    annotations: { destructiveHint: false, idempotentHint: true },
    async authorize(request, input) {
      try {
        const selected = await withMcpAuthority(db, request, (tx, authority) => readMcpContentSource(tx, authority, "export_document", input.source));
        return selected.content.kind === "document";
      } catch (error) {
        // An old saved source may still have a valid, exact export receipt.
        if (error instanceof ApiError && error.status === 409) return true;
        if (error instanceof ApiError && error.status < 500) return false;
        throw error;
      }
    },
    async run(request, input, { signal }) {
      try {
        const outcome = await runMcpDocumentExport(db, request, input, media, storage, signal);
        const hashed = "result" in outcome ? outcome.result : undefined;
        const value = { state: outcome.state, ...(hashed && { result: manifest(hashed, request.origin) }) };
        if (hashed && typeof hashed.artifact_id === "string") {
          const artifactId = hashed.artifact_id;
          request.guardOutput(async (tx, authority) => {
            const artifact = await readMcpArtifactState(tx, authority, artifactId);
            if (artifact.checksum !== hashed.sha256 || artifact.byte_size !== hashed.bytes) throw new Error("This private export is unavailable.");
          });
        }
        return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "This private export is temporarily unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}

export function privateExportResources(db: SQL, storage: McpExportStorage): RegisterMcpResources<McpResourceRequest> {
  return (server, request, visibleTools) => {
    if (!visibleTools.has("export_document")) return;
    const template = new ResourceTemplate(locatorTemplate, { list: undefined });
    server.registerResource("private-export-range", template, {
      title: "Private export file range", mimeType: "application/octet-stream",
    }, async (uri, _variables, ctx) => {
      try {
        const range = rangePattern.exec(uri.pathname);
        if (uri.protocol !== "ossie-export:" || uri.host !== "artifacts" || uri.username || uri.password || uri.search || uri.hash || !range) {
          throw new ApiError(416, "This private export byte range is unavailable.");
        }
        const [, id, start, count] = range;
        const artifact = await withMcpAuthority(db, request, (tx, authority) => readMcpArtifactState(tx, authority, id));
        const offset = Number(start), length = Number(count);
        const bytes = await readArtifactBytes(storage, artifact, offset, length);
        ctx.mcpReq.signal.throwIfAborted();
        request.guardOutput(async (tx, authority) => assertSameArtifact(artifact, await readMcpArtifactState(tx, authority, id)));
        const following = offset + length;
        const remaining = artifact.byte_size - following;
        return { contents: [{
          uri: uri.href, mimeType: "application/octet-stream", blob: bytes.toString("base64"),
          _meta: { next_uri: remaining ? `ossie-export://artifacts/${id}/${following}/${Math.min(remaining, maxArtifactChunk)}` : null },
        }] };
      } catch {
        throw new Error("This private export range is unavailable.");
      }
    });
  };
}
