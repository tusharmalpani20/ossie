import type { TransactionSQL } from "bun";
import * as Y from "yjs";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import {
  buildBlankDraft, createDocumentCallout, createDocumentDivider, createDocumentHeader,
  createDocumentSection, createDocumentStep, createDocumentText, createId, decodeDraft,
  DRAFT_MAX_ACTIONS, DraftValidationError, editDraftLabel, getDocumentBody,
  type DocumentStep, type DraftBootstrap,
} from "@ossie/shared";
import { createContentForActor } from "../content-store";
import { ApiError } from "../core";
import { verifiedLibraryScreenshot } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import type { MediaStorage } from "../media-storage";
import { mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { readMcpImageReuse } from "./media-claim";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";

export type McpDocumentCreateInput = Extract<ToolInput<"create_draft">, { kind: "document" }>;
type InitialBlock = NonNullable<McpDocumentCreateInput["initial_content"]>["sections"][number]["blocks"][number];
type ImageInput = NonNullable<Extract<InitialBlock, { type: "step" }>["image"]>;
type ImagePresentation = Pick<DocumentStep, "assetId" | "altText" | "annotations" | "crop" | "decorative">;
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
  tx: TransactionSQL, authority: LockedMcpAuthority, input: McpDocumentCreateInput, storage?: MediaStorage,
) {
  const locators = new Map<string, ImageInput>();
  for (const section of input.initial_content?.sections ?? []) {
    for (const block of section.blocks) {
      if (block.type === "step" && block.image) locators.set(mcpProposalDigest(block.image), block.image);
    }
  }
  const images = new Map<string, ImagePresentation>();
  if (locators.size && !storage) throw new ApiError(503, "Original media verification is temporarily unavailable.");
  for (const [key, image] of [...locators].sort(([left], [right]) => left.localeCompare(right))) {
    // Reject another Project before the source helper can acquire its tenant locks.
    const [scope] = await tx`SELECT id FROM contents WHERE id=${image.source.content_id}
      AND project_id=${input.project_id} AND organization_id=${authority.configured.organizationId}`;
    if (!scope) throw new ApiError(404, "This content image is unavailable.");
    const claim = await readMcpImageReuse(tx, authority, image.source, image.node_id);
    const asset = await verifiedLibraryScreenshot(tx, storage!, input.project_id, claim.assetId);
    if (claim.kind === "demo" && (asset.width !== claim.node.width || asset.height !== claim.node.height)) {
      throw new ApiError(409, "This image no longer matches its saved dimensions.");
    }
    images.set(key, {
      assetId: claim.assetId, altText: claim.node.altText,
      annotations: claim.kind === "document" ? claim.node.annotations : [],
      ...(claim.node.crop ? { crop: structuredClone(claim.node.crop) } : {}),
      ...(claim.kind === "document" && claim.node.decorative ? { decorative: true } : {}),
    });
  }
  return images;
}

function buildDocument(input: McpDocumentCreateInput, images: ReadonlyMap<string, ImagePresentation>) {
  const bootstrap = buildBlankDraft("document", input.title, input.summary ?? "");
  if (bootstrap.canonical.kind !== "document") throw invalid();
  const doc = new Y.Doc();
  const sections: { id: string; alias?: string; blocks: { id: string; type: InitialBlock["type"]; alias?: string }[] }[] = [];
  try {
    Y.applyUpdate(doc, bootstrap.state);
    const origin = {};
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
            if (image.crop) target.set("crop", structuredClone(image.crop));
            const marks = target.get("annotations") as Y.Array<unknown>;
            if (image.annotations.length) marks.insert(0, image.annotations.map(mark => ({ ...structuredClone(mark), id: createId() })));
            if (image.decorative && block.alt_text === undefined) target.set("decorative", true);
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
  options: { origin: string; storage?: MediaStorage },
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
    const images = await resolveImages(tx, authority, input, options.storage);
    let built: ReturnType<typeof buildDocument>;
    try { built = buildDocument(input, images); }
    catch (error) { if (error instanceof DraftValidationError) throw invalid(); throw error; }
    const created = await createContentForActor(tx, authority, project, built.bootstrap,
      { type: "mcp", connectionId: authority.connectionId, operationId: input.operation_id },
      [...images.values()].map(image => image.assetId!));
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
