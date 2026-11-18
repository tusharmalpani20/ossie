import type { TransactionSQL } from "bun";
import * as Y from "yjs";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import {
  buildBlankDraft, createDocumentCallout, createDocumentDivider, createDocumentGif, createDocumentHeader,
  createDocumentSection, createDocumentStep, createDocumentText, createId, decodeDraft,
  DRAFT_MAX_ACTIONS, DraftValidationError, editDocumentIcon, editDraftCover, editDraftLabel, getDocumentBody,
  type DocumentStep, type DraftBootstrap,
} from "@ossie/shared";
import { createContentForActor } from "../content-store";
import { ApiError } from "../core";
import { verifiedLibraryScreenshot } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import type { MediaStorage } from "../media-storage";
import { mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { resolveMcpDraftCover } from "./draft-create-cover";
import { readMcpDraftImage } from "./media-claim";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";

export type McpDocumentCreateInput = Extract<ToolInput<"create_draft">, { kind: "document" }>;
type InitialBlock = NonNullable<McpDocumentCreateInput["initial_content"]>["sections"][number]["blocks"][number];
type ImageInput = NonNullable<Extract<InitialBlock, { type: "step" }>["image"]>;
type ImagePresentation = Pick<DocumentStep, "assetId" | "altText" | "annotations" | "crop" | "decorative"> & { mimeType: string };
const invalid = () => new ApiError(422, "This Document proposal is invalid or exceeds a native Draft limit.");

function validateAliases(input: McpDocumentCreateInput) {
  const aliases = new Set<string>();
  let blocks = 0;
  for (const section of input.initial_content?.sections ?? []) {
    if (section.title.length > 255) throw invalid();
    blocks += section.blocks.length;
    for (const unit of [section, ...section.blocks]) {
      if (unit.alias === undefined) continue;
      if (aliases.has(unit.alias)) throw new ApiError(422, "Document aliases must be unique within the proposal.");
      aliases.add(unit.alias);
    }
  }
  if (blocks > DRAFT_MAX_ACTIONS) throw invalid();
}

async function resolveImages(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: McpDocumentCreateInput, storage?: MediaStorage, secret?: string,
) {
  const locators = new Map<string, ImageInput>();
  for (const section of input.initial_content?.sections ?? []) {
    for (const block of section.blocks) {
      if (block.type !== "step" && block.type !== "gif") continue;
      if (block.type === "step" && !block.image && (block.crop || block.annotations?.length || block.decorative)) {
        throw new ApiError(422, "A Step needs an image before it can have screenshot settings.");
      }
      if (!block.image) continue;
      if ("upload_operation_id" in block.image && !block.decorative && !block.alt_text?.trim()) {
        throw new ApiError(422, "Describe the uploaded screenshot in alt_text.");
      }
      locators.set(mcpProposalDigest(block.image), block.image);
    }
  }
  const images = new Map<string, ImagePresentation>();
  if (locators.size && !storage) throw new ApiError(503, "Original media verification is temporarily unavailable.");
  for (const [key, image] of [...locators].sort(([left], [right]) => left.localeCompare(right))) {
    const claim = await readMcpDraftImage(tx, authority, input.project_id, image, secret);
    const asset = await verifiedLibraryScreenshot(tx, storage!, input.project_id, claim.assetId);
    if (claim.kind !== "document" && (asset.width !== claim.node.width || asset.height !== claim.node.height)) {
      throw new ApiError(409, "This image no longer matches its saved dimensions.");
    }
    images.set(key, {
      assetId: claim.assetId, altText: claim.node.altText, mimeType: asset.mimeType,
      annotations: claim.kind === "document" ? claim.node.annotations : [],
      ...(claim.node.crop ? { crop: structuredClone(claim.node.crop) } : {}),
      ...(claim.kind === "document" && claim.node.decorative ? { decorative: true } : {}),
    });
  }
  return images;
}

function buildDocument(input: McpDocumentCreateInput, images: ReadonlyMap<string, ImagePresentation>,
  cover: Awaited<ReturnType<typeof resolveMcpDraftCover>>) {
  const bootstrap = buildBlankDraft("document", input.title, input.summary ?? "");
  if (bootstrap.canonical.kind !== "document") throw invalid();
  const doc = new Y.Doc();
  const sections: { id: string; alias?: string; blocks: { id: string; type: InitialBlock["type"]; alias?: string }[] }[] = [];
  try {
    Y.applyUpdate(doc, bootstrap.state);
    const origin = {};
    if (cover) editDraftCover(doc, null, cover, origin);
    if (input.icon !== undefined) editDocumentIcon(doc, null, input.icon, origin);
    let previousSectionId: string | null = null;
    for (const [index, section] of (input.initial_content?.sections ?? []).entries()) {
      const id = index === 0 ? bootstrap.canonical.sections[0].id : createId();
      if (index === 0) editDraftLabel(doc, { type: "section", id, field: "title" }, section.title.trim(), origin);
      else createDocumentSection(doc, id, section.title, { previousSectionId, nextSectionId: null }, origin);
      const children: (typeof sections)[number]["blocks"] = [];
      let previousBlockId: string | null = null;
      for (const block of section.blocks) {
        const blockId = createId();
        const placement = { sectionId: id, previousBlockId, nextBlockId: null };
        switch (block.type) {
          case "step": createDocumentStep(doc, blockId, block.title, placement, origin); break;
          case "text": createDocumentText(doc, blockId, placement, origin); break;
          case "tip": case "alert": createDocumentCallout(doc, blockId, block.type, placement, origin); break;
          case "header": createDocumentHeader(doc, blockId, block.title, placement, origin); break;
          case "divider": createDocumentDivider(doc, blockId, placement, origin); break;
          case "gif": {
            const image = images.get(mcpProposalDigest(block.image));
            if (!image?.assetId || image.mimeType !== "image/gif" || image.crop || image.annotations.length) {
              throw new ApiError(422, "Choose an unmodified GIF from the Project Media Library.");
            }
            createDocumentGif(doc, blockId, { assetId: image.assetId, altText: block.alt_text,
              ...(block.decorative ? { decorative: true as const } : {}) }, placement, origin);
            break;
          }
        }
        if ("body" in block) {
          // Keep the same nested fragment/Markdown element used by ordinary editing.
          const markdown = getDocumentBody(doc, blockId).get(0) as Y.XmlElement;
          if (block.body) markdown.insert(0, [new Y.XmlText(block.body)]);
        }
        if (block.type === "step") {
          const records = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
          const target = records.get(blockId)!;
          const image = block.image && images.get(mcpProposalDigest(block.image));
          if (block.image && !image) throw invalid();
          if (image) {
            target.set("assetId", image.assetId);
            // Preserve exact selected derivative, Crop and marks; never substitute its original.
            if (block.crop && image.crop && (block.crop.x < image.crop.x || block.crop.y < image.crop.y ||
                block.crop.x + block.crop.width > image.crop.x + image.crop.width ||
                block.crop.y + block.crop.height > image.crop.y + image.crop.height)) {
              throw new ApiError(422, "A new crop cannot reveal pixels outside the reused screenshot view.");
            }
            const crop = block.crop ?? image.crop;
            if (crop) target.set("crop", structuredClone(crop));
            const marks = target.get("annotations") as Y.Array<unknown>;
            const annotations = [...image.annotations, ...(block.annotations ?? [])];
            if (annotations.length) marks.insert(0, annotations.map(mark => ({ ...structuredClone(mark), id: createId() })));
            if (block.decorative ?? (image.decorative && block.alt_text === undefined)) target.set("decorative", true);
          }
          editDraftLabel(doc, { type: "step", id: blockId, field: "altText" }, block.alt_text ?? image?.altText ?? "", origin);
        }
        children.push({ id: blockId, type: block.type, ...(block.alias === undefined ? {} : { alias: block.alias }) });
        previousBlockId = blockId;
      }
      sections.push({ id, ...(section.alias === undefined ? {} : { alias: section.alias }), blocks: children });
      previousSectionId = id;
    }
    const state = Y.encodeStateAsUpdate(doc);
    // The persisted projection comes from strict native decoding, never input JSON.
    const canonical = decodeDraft(state);
    if (!sections.length) sections.push({ id: bootstrap.canonical.sections[0].id, blocks: [] });
    return { bootstrap: { state, canonical } satisfies DraftBootstrap, sections };
  } finally { doc.destroy(); }
}

/** Also used by exact operation status/output guards; receipt data is not authority. */
export async function authorizeMcpDocumentCreationResult(
  tx: TransactionSQL, authority: LockedMcpAuthority, result: Record<string, unknown>, policy: ConnectionPolicy,
) {
  if (typeof result.content_id !== "string" || typeof result.project_id !== "string") {
    throw new ApiError(503, "This saved creation outcome is unavailable.");
  }
  const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
  const content = await lockMcpContent(tx, restricted, "create_draft", result.content_id, ["draft:write"]);
  if (content.kind !== "document" || content.projectId !== result.project_id) {
    throw new ApiError(404, "This creation outcome is unavailable.");
  }
  await authority.assertCurrent(tx);
  return result;
}

/** Transaction-level command only; transport admission and delivery guards belong to its caller. */
export async function mcpCreateDocument(
  tx: TransactionSQL, authority: LockedMcpAuthority, value: McpDocumentCreateInput,
  options: { origin: string; storage?: MediaStorage; secret?: string },
) {
  const parsed = toolInputs.create_draft.safeParse(value);
  if (!parsed.success || parsed.data.kind !== "document") throw invalid();
  const input = parsed.data;
  validateAliases(input);
  const project = await mcpProjectAccess(tx, authority, "create_draft", input.project_id, ["draft:write"]);
  const identity = {
    operationId: input.operation_id, tool: "create_draft" as const,
    proposalDigest: mcpProposalDigest({ tool: "create_draft", arguments: input }),
    target: { project_id: input.project_id },
  };
  return commitMcpOperation(tx, authority, identity, async () => {
    const images = await resolveImages(tx, authority, input, options.storage, options.secret);
    const cover = await resolveMcpDraftCover(tx, authority, input.project_id, input.cover, options.storage, options.secret);
    let built: ReturnType<typeof buildDocument>;
    try { built = buildDocument(input, images, cover); }
    catch (error) { if (error instanceof DraftValidationError) throw invalid(); throw error; }
    const created = await createContentForActor(tx, authority, project, built.bootstrap,
      { type: "mcp", connectionId: authority.connectionId, operationId: input.operation_id },
      [...new Set([...images.values()].map(image => image.assetId!).concat(cover ? [cover.assetId] : []))]);
    const contentId = String(created.content.id);
    const editor = new URL(`/projects/${input.project_id}`, options.origin);
    editor.search = new URLSearchParams({ view: "documents", contentId, contentEdit: "1" }).toString();
    return {
      state: "committed", resolvedContext: { source: "mcp", project_id: input.project_id },
      result: {
        operation_id: input.operation_id, proposal_digest: identity.proposalDigest,
        content_id: contentId, project_id: input.project_id, kind: "document", sections: built.sections,
        source: { kind: "draft", content_id: contentId, generation: 1, revision: 1,
          draft_digest: extensionDigest(JSON.stringify(created.draft)) },
        editor_url: editor.href, history_id: created.historyId, audit_event_id: created.auditEventId,
        created_at: (created.content.createdAt as Date).toISOString(),
      },
    };
  }, (result, policy) => authorizeMcpDocumentCreationResult(tx, authority, result, policy));
}
