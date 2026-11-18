import { isDeepStrictEqual as equal } from "node:util";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { editDraftScreenshotInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import {
  annotationBaseline, createId, demoCropAffectedOverlays, documentCropProjection, DraftValidationError, editDraftLabel, replaceDemoScreenImage,
  setDemoScreenCrop, type DemoScreen, type DemoScreenshotScreen, type DocumentAnnotation, type DocumentStep,
} from "@ossie/shared";
import type { createCollaboration } from "../collaboration";
import { collaborationScratch, persistCollaborationDraftForActor, type LockedCollaborationDraft } from "../collaboration-store";
import { ApiError } from "../core";
import { documentStep, verifiedLibraryScreenshot } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { digestMcpEditTarget } from "./edit-guards";
import { readMcpDraftImage } from "./media-claim";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

type Input = ReturnType<typeof editDraftScreenshotInput.parse>;
type Fence = Pick<Input, "content_id" | "node_id" | "generation" | "revision" | "draft_digest" | "target_digest">;
export type ScreenshotRooms = Pick<Awaited<ReturnType<typeof createCollaboration>>, "mutateMcpSavedDraft">;
type ScreenshotTool = "edit_draft_screenshot" | "redact_screenshot";
type Target = { kind: "document"; node: DocumentStep } | { kind: "demo"; node: DemoScreenshotScreen };
const unavailable = () => new ApiError(404, "This Draft screenshot is unavailable.");
const invalid = () => new ApiError(422, "This screenshot change is invalid for the selected Step or Screen.");

export function screenshotEditReceiptGuard(tool: ScreenshotTool): OperationReceiptGuard {
  return async (tx, authority, result, policy) => {
    if (typeof result.content_id !== "string") throw unavailable();
    await lockMcpContent(tx, { ...authority, configured: policy, issued: policy, remaining: policy }, tool, result.content_id, ["draft:write"]);
    return result;
  };
}
export const draftScreenshotReceiptGuard = screenshotEditReceiptGuard("edit_draft_screenshot");

export async function readCheckedScreenshot(
  tx: TransactionSQL, content: Awaited<ReturnType<typeof lockMcpContent>>, input: Fence, roomRevision: number | null,
) {
  const [stored] = await tx`SELECT encoded_state,schema_version,generation AS draft_generation,revision AS draft_revision
    FROM content_drafts WHERE content_id=${content.id} AND project_id=${content.projectId} FOR UPDATE`;
  if (!stored || stored.schema_version !== 1 || stored.draft_generation !== content.generation || stored.draft_revision !== content.revision) throw unavailable();
  const previous = collaborationScratch(new Uint8Array(stored.encoded_state));
  const source = {
    kind: "draft" as const, content_id: content.id, generation: content.generation, revision: content.revision,
    draft_digest: extensionDigest(JSON.stringify(previous.draft)),
  };
  const stale = () => new ApiError(409, "The Draft changed. Fetch its current screenshot before editing.", undefined, { currentSource: source });
  if (input.generation !== source.generation || input.revision !== source.revision || input.draft_digest !== source.draft_digest ||
      (roomRevision !== null && roomRevision !== source.revision)) throw stale();
  let target: Target;
  if (previous.draft.kind === "document") target = { kind: "document", node: documentStep(previous.draft, input.node_id) };
  else {
    const node = previous.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === input.node_id);
    if (!node || "cardKind" in node) throw unavailable();
    target = { kind: "demo", node };
  }
  if (digestMcpEditTarget(target.node) !== input.target_digest) throw stale();
  const row: LockedCollaborationDraft = {
    ...stored, kind: content.kind, generation: source.generation, revision: source.revision,
    organization_id: content.organizationId, project_id: content.projectId,
  };
  return { previous, source, row, target };
}
type Snapshot = Awaited<ReturnType<typeof readCheckedScreenshot>>;

export function setDocumentScreenshot(
  doc: Y.Doc, step: DocumentStep, change: { assetId: string | null; altText: string; decorative: boolean;
    crop?: DocumentStep["crop"]; marks: DocumentAnnotation[] },
) {
  const baseline = change.assetId ? annotationBaseline({ annotations: change.marks, altText: change.altText, decorative: change.decorative,
    ...(change.crop ? { crop: change.crop } : {}) }) : { annotations: [], altText: "", decorative: false };
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(step.id)!;
  const origin = {};
  doc.transact(() => {
    if (step.assetId !== change.assetId) block.set("assetId", change.assetId);
    if (change.assetId) editDraftLabel(doc, { type: "step", id: step.id, field: "altText" }, baseline.altText, origin);
    if (baseline.decorative) block.set("decorative", true);
    else block.delete("decorative");
    if (!equal(step.crop, change.crop)) {
      if (change.crop && change.assetId) block.set("crop", change.crop);
      else block.delete("crop");
    }
    if (!equal(step.annotations, baseline.annotations)) {
      const marks = block.get("annotations") as Y.Array<DocumentAnnotation>;
      marks.delete(0, marks.length);
      if (baseline.annotations.length) marks.push(baseline.annotations);
    }
  }, origin);
}

async function cropEffects(tx: TransactionSQL, storage: MediaStorage, snapshot: Snapshot, input: Extract<Input["patch"], { type: "crop" }>) {
  const { target, row } = snapshot;
  const assetId = target.node.assetId;
  if (!assetId) throw invalid();
  const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, assetId);
  if (target.kind === "demo" && (asset.width !== target.node.width || asset.height !== target.node.height)) throw unavailable();
  if (input.rect && !documentCropProjection(asset, input.rect)) throw invalid();
  return target.kind === "demo" ? demoCropAffectedOverlays(target.node, input.rect)
    .map(({ id, type, title }) => ({ id, type, title })) : [];
}

async function applyPatch(tx: TransactionSQL, authority: LockedMcpAuthority, storage: MediaStorage, secret: string,
  snapshot: Snapshot, doc: Y.Doc, patch: Input["patch"]) {
  const { target, row } = snapshot;
  const node = target.node;
  if (patch.type === "attach" || patch.type === "replace") {
    const claim = await readMcpDraftImage(tx, authority, row.project_id, patch.image, secret, "edit_draft_screenshot");
    const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, claim.assetId);
    if (claim.kind !== "document" && (asset.width !== claim.node.width || asset.height !== claim.node.height)) throw unavailable();
    const crop = claim.node.crop;
    if (crop && !documentCropProjection(asset, crop)) throw invalid();
    if (patch.type === "attach" ? node.assetId !== null : node.assetId === null) throw invalid();
    if (target.kind === "demo") {
      if (patch.decorative) throw invalid();
      if (claim.kind === "document" && claim.node.annotations.length) {
        throw new ApiError(422, "Choose a screenshot without Document annotations for this Demo Screen.");
      }
      const origin = {}, keepGuides = patch.keep_overlays ?? true;
      if (crop && keepGuides && demoCropAffectedOverlays(target.node, crop).length) {
        throw new ApiError(422, "The source crop would cut off existing overlays. Choose a different image or set keep_overlays to false.");
      }
      const replacement = replaceDemoScreenImage(doc, node.id, target.node, { assetId: asset.id, altText: patch.alt_text, width: asset.width,
        height: asset.height, fit: "contain", keepGuides }, origin);
      if (crop && !equal(crop, replacement.after.crop)) setDemoScreenCrop(doc, node.id, replacement.after, crop, origin, []);
    } else {
      if (patch.keep_overlays !== undefined || asset.id === target.node.assetId) throw invalid();
      const marks = claim.kind === "document" ? claim.node.annotations.map(mark => ({ ...mark, id: createId() })) : [];
      setDocumentScreenshot(doc, target.node, { assetId: asset.id, altText: patch.alt_text, decorative: patch.decorative === true, marks, crop });
    }
    return { change: patch.type, width: asset.width, height: asset.height };
  }
  if (patch.type === "remove") {
    if (target.kind !== "document" || !target.node.assetId) throw invalid();
    setDocumentScreenshot(doc, target.node, { assetId: null, altText: "", decorative: false, marks: [] });
    return { change: "remove" };
  }
  if (patch.type === "crop") {
    const affected = await cropEffects(tx, storage, snapshot, patch);
    const ids = affected.map(item => item.id);
    if (!equal([...ids].sort(), [...(patch.remove_overlay_ids ?? [])].sort())) {
      throw new ApiError(409, "Review and approve the exact crop effects before saving.", undefined, { affected_overlays: affected });
    }
    if (target.kind === "demo") {
      if (!equal(target.node.crop ?? null, patch.rect)) setDemoScreenCrop(doc, node.id, target.node, patch.rect, {}, ids);
    } else setDocumentScreenshot(doc, target.node, { assetId: target.node.assetId, altText: target.node.altText,
      decorative: target.node.decorative === true, marks: target.node.annotations, crop: patch.rect ?? undefined });
    return { change: "crop", removed_overlay_ids: ids };
  }
  if (patch.type !== "annotations" || target.kind !== "document" || !target.node.assetId) throw invalid();
  await verifiedLibraryScreenshot(tx, storage, row.project_id, target.node.assetId);
  const currentIds = new Set(target.node.annotations.map(mark => mark.id));
  const marks = patch.marks.map(mark => {
    if (mark.id && !currentIds.has(mark.id)) throw invalid();
    return { ...mark, id: mark.id ?? createId() };
  });
  setDocumentScreenshot(doc, target.node, { assetId: target.node.assetId, altText: patch.alt_text ?? target.node.altText,
    decorative: patch.decorative ?? target.node.decorative === true, marks, crop: target.node.crop });
  return { change: "annotations", marks };
}

function screenshotHistoryEvent(target: Target, action: Input["patch"]["type"]) {
  if (target.kind === "demo") return action === "crop" ? "content.draft.demo_screen_crop_saved" : "content.draft.demo_screen_replaced";
  const events = {
    attach: "content.draft.screenshot-attached", remove: "content.draft.screenshot-removed",
    replace: "content.draft.screenshot-replaced", crop: "content.draft.annotations_saved", annotations: "content.draft.annotations_saved",
  };
  return events[action];
}

function screenshotHistorySummary(target: Target, after: DocumentStep | DemoScreen, action: Input["patch"]["type"]) {
  if (target.kind === "demo" && "assetId" in after && "overlays" in after) {
    return { screenId: after.id, beforeCrop: target.node.crop ?? null, afterCrop: after.crop ?? null,
      removedOverlayIds: target.node.overlays.filter(old => !after.overlays.some(overlay => overlay.id === old.id)).map(overlay => overlay.id) };
  }
  if (target.kind !== "document" || !("annotations" in after)) throw invalid();
  const before = target.node;
  const beforeMarks = new Map(before.annotations.map(mark => [mark.id, mark]));
  const afterMarks = new Map(after.annotations.map(mark => [mark.id, mark]));
  return {
    stepId: after.id, stepTitle: after.title, action, crop: !equal(before.crop, after.crop),
    altText: before.altText !== after.altText, decorative: before.decorative !== after.decorative,
    annotationsAdded: after.annotations.filter(mark => !beforeMarks.has(mark.id)).length,
    annotationsRemoved: before.annotations.filter(mark => !afterMarks.has(mark.id)).length,
    annotationsChanged: after.annotations.filter(mark => beforeMarks.has(mark.id) && !equal(mark, beforeMarks.get(mark.id))).length,
    annotationsOrder: before.annotations.length === after.annotations.length &&
      before.annotations.every(mark => afterMarks.has(mark.id)) &&
      !equal(before.annotations.map(mark => mark.id), after.annotations.map(mark => mark.id)),
  };
}

export function draftScreenshotBinding(db: SQL, rooms: ScreenshotRooms, storage: MediaStorage, secret: string) {
  const tool = "edit_draft_screenshot" as const;
  return bindTool<McpResourceRequest, typeof tool>(tool, {
    annotations: { idempotentHint: true },
    async authorize(request, input) {
      await withMcpAuthority(db, request, (tx, authority) => lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]));
      return true;
    },
    async run(request, input, { signal }) {
      try {
        const patch = input.patch;
        const outcome = patch.type === "crop" && patch.review
          ? await withMcpAuthority(db, request, async (tx, authority) => {
            const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
            const snapshot = await readCheckedScreenshot(tx, content, input, null);
            const affected = await cropEffects(tx, storage, snapshot, patch);
            return { state: "review", result: { content_id: content.id, source: snapshot.source, node_id: input.node_id,
              affected_overlays: affected, remove_overlay_ids: affected.map(item => item.id) } };
          })
          : await rooms.mutateMcpSavedDraft(input.content_id, input.generation, signal, (roomRevision, assertOwner) =>
            withMcpAuthority(db, request, async (tx, authority) => {
              const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
              let update: Uint8Array | null = null, revision = content.revision;
              const identity = { operationId: input.operation_id, tool, target: { content_id: content.id },
                proposalDigest: mcpProposalDigest({ tool, arguments: input }) };
              const saved = await commitMcpOperation(tx, authority, identity, async () => {
                const snapshot = await readCheckedScreenshot(tx, content, input, roomRevision);
                const doc = new Y.Doc();
                try {
                  Y.applyUpdate(doc, snapshot.previous.state);
                  const vector = Y.encodeStateVector(doc);
                  let changes: Awaited<ReturnType<typeof applyPatch>>;
                  try { changes = await applyPatch(tx, authority, storage, secret, snapshot, doc, patch); }
                  catch (error) {
                    if (error instanceof DraftValidationError) throw invalid();
                    throw error;
                  }
                  signal.throwIfAborted();
                  const next = collaborationScratch(Y.encodeStateAsUpdate(doc));
                  const savedNode = next.draft.kind === "document" ? documentStep(next.draft, input.node_id) :
                    next.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === input.node_id)!;
                  const event = screenshotHistoryEvent(snapshot.target, patch.type);
                  const result = await persistCollaborationDraftForActor(tx, authority, content.id, content.generation,
                    snapshot.row, snapshot.previous, next, event, screenshotHistorySummary(snapshot.target, savedNode, patch.type));
                  revision = result.revision;
                  if (result.changed) update = Y.encodeStateAsUpdate(doc, vector);
                  await assertOwner();
                  return { state: result.changed ? "committed" : "no-op", result: {
                    ...changes, content_id: content.id, node_id: input.node_id, operation_id: identity.operationId, proposal_digest: identity.proposalDigest,
                    target_digest: digestMcpEditTarget(savedNode),
                    source: { ...snapshot.source, revision, draft_digest: extensionDigest(JSON.stringify(next.draft)) },
                  } };
                } finally { doc.destroy(); }
              }, (result, policy) => draftScreenshotReceiptGuard(tx, authority, result, policy));
              await assertOwner();
              return { ...saved, content: { revision }, update };
            }));
        const result = outcome.result;
        if (result) request.guardOutput(async (tx, authority) => {
          await draftScreenshotReceiptGuard(tx, authority, result, effectiveMcpPolicy(authority));
          if (outcome.state === "review") {
            const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
            await readCheckedScreenshot(tx, content, input, null);
          }
        });
        const value = { state: outcome.state, ...(result && { result }) };
        return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
      } catch (error) {
        const detail = error instanceof ApiError && error.status < 500 ? { error: error.message, ...error.data } : { error: "The screenshot change could not be confirmed." };
        return { isError: true, content: [{ type: "text", text: JSON.stringify(detail) }], structuredContent: detail };
      }
    },
  });
}
