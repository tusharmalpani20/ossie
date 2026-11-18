import type { SQL, TransactionSQL } from "bun";
import { createHmac, timingSafeEqual } from "node:crypto";
import * as Y from "yjs";
import { redactScreenshotInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { annotationBaseline, validateDocumentCrop } from "@ossie/shared";
import { collaborationScratch, persistCollaborationDraftForActor } from "../collaboration-store";
import { ApiError } from "../core";
import { documentStep, protectedScreenshot, screenshotStep } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import { inspectRedactionSource, renderRedaction } from "../media-redaction";
import { writeMediaFile, type MediaStorage } from "../media-storage";
import { releaseMediaUploadFiles, reserveMediaUploadFiles } from "../media-upload";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { digestMcpEditTarget } from "./edit-guards";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import { readCheckedScreenshot, screenshotEditReceiptGuard, setDocumentScreenshot, type ScreenshotRooms } from "./screenshot-edit";
import type { McpResourceRequest } from "./transport";

const tool = "redact_screenshot" as const;
type Input = ReturnType<typeof redactScreenshotInput.parse>;
const invalid = () => new ApiError(422, "Choose a valid Document screenshot and redaction region.");
export const redactScreenshotReceiptGuard = screenshotEditReceiptGuard(tool);

async function checkedOriginal(tx: TransactionSQL, storage: MediaStorage, authority: LockedMcpAuthority, secret: string,
  input: Input, snapshot: Awaited<ReturnType<typeof readCheckedScreenshot>>) {
  if (snapshot.previous.draft.kind !== "document") throw invalid();
  const step = screenshotStep(snapshot.previous.draft, input.node_id);
  const original = await protectedScreenshot(tx, storage, snapshot.row, input.content_id, step);
  let baseline: ReturnType<typeof annotationBaseline>, rect: ReturnType<typeof validateDocumentCrop>;
  try {
    baseline = annotationBaseline({ annotations: [], altText: input.alt_text, decorative: input.decorative === true });
    rect = validateDocumentCrop(input.rect);
  } catch { throw invalid(); }
  const reviewDigest = createHmac("sha256", secret).update(JSON.stringify([
    tool, authority.userId, authority.connectionId, authority.lineage.authorizationId, input.operation_id,
    snapshot.source, input.node_id, input.target_digest, rect, baseline.altText, baseline.decorative,
  ])).digest("hex");
  return { step, original, baseline, rect, reviewDigest };
}

export function redactScreenshotBinding(db: SQL, rooms: ScreenshotRooms, storage: MediaStorage, secret: string) {
  let inFlight = 0;
  return bindTool<McpResourceRequest, typeof tool>(tool, {
    annotations: { idempotentHint: true, destructiveHint: true },
    async authorize(request, input) {
      return withMcpAuthority(db, request, async (tx, authority) =>
        (await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"])).kind === "document");
    },
    async run(request, input, { signal }) {
      if (inFlight >= 2) return { isError: true, content: [{ type: "text", text: "Screenshot redaction is busy. Try again." }] };
      inFlight++;
      try {
        const outcome = input.review ? await withMcpAuthority(db, request, async (tx, authority) => {
          const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
          const snapshot = await readCheckedScreenshot(tx, content, input, null);
          const { step, original, rect, reviewDigest } = await checkedOriginal(tx, storage, authority, secret, input, snapshot);
          const pixels = await inspectRedactionSource(original.bytes);
          if (pixels.width !== original.width || pixels.height !== original.height) throw invalid();
          signal.throwIfAborted();
          return { state: "review", result: { content_id: content.id, node_id: input.node_id, source: snapshot.source,
            review_digest: reviewDigest, rect, width: original.width, height: original.height, frames: pixels.pages,
            marks_removed: step.annotations.length, original_retained: true,
            consequence: "The current Step will use a new redacted image. History and existing Publications retain their previous versions." } };
        }) : await (async () => {
          if (!input.review_digest) throw new ApiError(422, "Review the exact region before applying redaction.");
          const keys = await reserveMediaUploadFiles(db);
          return rooms.mutateMcpSavedDraft(input.content_id, input.generation, signal, (roomRevision, assertOwner) =>
            withMcpAuthority(db, request, async (tx, authority) => {
              const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
              let update: Uint8Array | null = null, revision = content.revision;
              const identity = { operationId: input.operation_id, tool, target: { content_id: content.id },
                proposalDigest: mcpProposalDigest({ tool, arguments: input }) };
              const outcome = await commitMcpOperation(tx, authority, identity, async () => {
                const snapshot = await readCheckedScreenshot(tx, content, input, roomRevision);
                const { step, original, baseline, rect, reviewDigest } = await checkedOriginal(tx, storage, authority, secret, input, snapshot);
                if (!timingSafeEqual(Buffer.from(reviewDigest, "hex"), Buffer.from(input.review_digest!, "hex"))) {
                  throw new ApiError(409, "Redaction differs from the reviewed change.");
                }
                signal.throwIfAborted();
                const rendered = await renderRedaction(original.bytes, rect, storage.maxFileBytes);
                if (rendered.width !== original.width || rendered.height !== original.height) throw invalid();
                const reserved = await tx`SELECT storage_key FROM media_file_cleanup
                  WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
                if (reserved.length !== keys.length) throw new ApiError(503, "Redacted image storage is unavailable.");
                await assertOwner();
                await authority.assertCurrent(tx);
                signal.throwIfAborted();
                await writeMediaFile(storage, keys[0], rendered.bytes);
                await writeMediaFile(storage, keys[1], rendered.thumbnail);
                const filename = rendered.mimeType === "image/png" ? "redacted-screenshot.png" : "redacted-screenshot.webp";
                const [asset] = await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,alt_text,mime_type,width,height,
                  byte_size,sha256,original_key,thumbnail_key,source_type,source_asset_id)
                  VALUES (${content.projectId},${authority.userId},${filename},'Redacted screenshot',${baseline.altText},
                    ${rendered.mimeType},${rendered.width},${rendered.height},${rendered.bytes.byteLength},${rendered.sha256},
                    ${keys[0]},${keys[1]},'derivative',${step.assetId}) RETURNING id::text`;
                const doc = new Y.Doc();
                try {
                  Y.applyUpdate(doc, snapshot.previous.state);
                  const vector = Y.encodeStateVector(doc);
                  if (snapshot.previous.draft.kind !== "document") throw invalid();
                  const target = documentStep(snapshot.previous.draft, input.node_id);
                  setDocumentScreenshot(doc, target, { assetId: asset.id, altText: baseline.altText,
                    decorative: baseline.decorative, crop: target.crop, marks: [] });
                  signal.throwIfAborted();
                  const next = collaborationScratch(Y.encodeStateAsUpdate(doc));
                  if (next.draft.kind !== "document") throw invalid();
                  const result = await persistCollaborationDraftForActor(tx, authority, content.id, content.generation, snapshot.row,
                    snapshot.previous, next, "content.draft.redacted", { stepId: step.id, stepTitle: step.title,
                      sourceAssetId: step.assetId, derivativeAssetId: asset.id, region: rect, annotationsRemoved: step.annotations.length,
                      altText: step.altText !== baseline.altText, decorative: step.decorative !== baseline.decorative });
                  if (!result.changed) throw invalid();
                  revision = result.revision;
                  update = Y.encodeStateAsUpdate(doc, vector);
                  await assertOwner();
                  return { state: "committed", result: { content_id: content.id, node_id: input.node_id,
                    operation_id: identity.operationId, proposal_digest: identity.proposalDigest, redacted: true,
                    target_digest: digestMcpEditTarget(documentStep(next.draft, input.node_id)),
                    source: { ...snapshot.source, revision, draft_digest: extensionDigest(JSON.stringify(next.draft)) } } };
                } finally { doc.destroy(); }
              }, (result, policy) => redactScreenshotReceiptGuard(tx, authority, result, policy));
              await releaseMediaUploadFiles(tx, keys);
              await assertOwner();
              return { ...outcome, content: { revision }, update };
            }));
        })();
        const result = outcome.result;
        if (result) request.guardOutput(async (tx, authority) => {
          await redactScreenshotReceiptGuard(tx, authority, result, effectiveMcpPolicy(authority));
          if (outcome.state === "review") {
            const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
            await readCheckedScreenshot(tx, content, input, null);
          }
        });
        const value = { state: outcome.state, ...(result && { result }) };
        return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
      } catch (error) {
        const detail = error instanceof ApiError && error.status < 500 ? { error: error.message, ...error.data }
          : { error: "The screenshot redaction could not be confirmed." };
        return { isError: true, content: [{ type: "text", text: JSON.stringify(detail) }], structuredContent: detail };
      } finally { inFlight--; }
    },
  });
}
