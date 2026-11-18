import { z } from "zod";
import { capabilities, toolIds, type ToolId } from "./policy";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const knownTool = z.enum(toolIds);
const unique = (items: readonly string[]) => items.length === new Set(items).size;
export const connectionPolicy = z.strictObject({
  organizationId: id,
  projects: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("all") }),
    z.strictObject({ mode: z.literal("selected"), projectIds: z.array(id).max(1000).refine(unique) }),
  ]),
  tools: z.array(knownTool).max(toolIds.length).refine(unique),
  capabilities: z.array(z.enum(capabilities)).max(capabilities.length).refine(unique),
});

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const revision = z.number().int().min(0).max(2_147_483_647);
const generation = revision.min(1);
const uuid = z.uuid();
const kind = z.enum(["document", "demo"]);
const text = (max: number) => z.string().max(max).refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value));
const requiredText = (max: number) => text(max).refine(value => value.trim().length > 0);
const label = requiredText(1000);
const alt = text(1000);
const markdown = text(100_000);
const paging = {
  cursor: z.string().min(1).max(2048).optional(),
  limit: z.number().int().min(1).max(100).optional(),
};
const fenceFields = { generation, revision, draft_digest: digest };
const fence = z.strictObject(fenceFields);
const draftSource = z.strictObject({ kind: z.literal("draft"), content_id: id, ...fenceFields });
const publicationSource = z.strictObject({ kind: z.literal("publication"), content_id: id, publication_id: id });
const historySource = z.strictObject({ kind: z.literal("history"), content_id: id, history_id: id });
export const sourceRef = z.discriminatedUnion("kind", [draftSource, publicationSource, historySource]);
export type SourceRef = z.infer<typeof sourceRef>;
const exportSource = z.discriminatedUnion("kind", [draftSource, publicationSource]);
export const mcpScreenshotMaxBytes = 700 * 1024;
const uploadReference = z.strictObject({ upload_operation_id: uuid, proposal_digest: digest })
  .describe("Copy the image reference returned by upload_screenshot.");
const media = z.union([z.strictObject({ source: sourceRef, node_id: id }), uploadReference]);
export type DraftImageReference = z.infer<typeof media>;
const alias = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const operation = { operation_id: uuid };
const content = { content_id: id };
const exportOptions = z.strictObject({
  includeContents: z.boolean(), includeSourceLinks: z.literal(false).optional(),
  includeCaptions: z.boolean(), themeColors: z.boolean(),
});
const pdfOptions = z.strictObject({
  pageSize: z.enum(["a4", "letter"]), orientation: z.enum(["portrait", "landscape"]),
  includeCover: z.boolean(), printBackground: z.boolean(), imageQuality: z.enum(["original", "compact"]),
});

const block = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("step"), alias: alias.optional(), title: label, body: markdown, alt_text: alt.optional(), image: media.optional() }),
  z.strictObject({ type: z.enum(["text", "tip", "alert"]), alias: alias.optional(), body: markdown }),
  z.strictObject({ type: z.literal("header"), alias: alias.optional(), title: label }),
  z.strictObject({ type: z.literal("divider"), alias: alias.optional() }),
]);
const guide = z.strictObject({
  alias: alias.optional(), title: label, instructions: markdown,
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  action: z.enum(["next", "finish"]),
});
const sourceRect = z.strictObject({
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  width: z.number().min(0.01).max(1), height: z.number().min(0.01).max(1),
}).refine(({ x, y, width, height }) => x + width <= 1 && y + height <= 1)
  .describe("Rectangle normalized to the original screenshot (0–1), measured from the top left.");
const highlightFields = {
  title: label, tooltip: text(4000).optional(), rect: sourceRect,
  style: z.enum(["outline", "scrim"]).optional(),
  intensity: z.enum(["low", "medium", "high"]).optional(),
  color: z.enum(["primary", "highlight"]).optional(),
};
const textCalloutFields = { title: label, body: markdown, rect: sourceRect };
const screen = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("welcome"), alias: alias.optional(), title: label, body: markdown, action: z.literal("next") }),
  z.strictObject({ type: z.literal("finish"), alias: alias.optional(), title: label, body: markdown, action: z.literal("finish") }),
  z.strictObject({
    type: z.literal("screenshot"), alias: alias.optional(), title: label, alt_text: alt.optional(), image: media,
    guides: z.array(guide).max(8),
    highlights: z.array(z.strictObject({ alias: alias.optional(), ...highlightFields })).max(8).optional(),
    text_callouts: z.array(z.strictObject({ alias: alias.optional(), ...textCalloutFields })).max(8).optional(),
  }),
]);
const create = { ...operation, project_id: id, title: requiredText(255), summary: text(2000).optional() };

const documentPatch = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("step"), title: label.optional(), body: markdown.optional(), alt_text: alt.optional() }),
  z.strictObject({ type: z.enum(["text", "tip", "alert"]), body: markdown }),
  z.strictObject({ type: z.literal("header"), title: label }),
]).refine(patch => Object.keys(patch).length > 1);
const demoPatch = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("screen"), title: label.optional(), alt_text: alt.optional() }),
  z.strictObject({ type: z.enum(["welcome", "finish"]), title: label.optional(), body: markdown.optional() }),
  z.strictObject({ type: z.literal("guide"), overlay_id: id, title: label.optional(), instructions: markdown.optional(), accessibility_label: alt.optional() }),
  z.strictObject({ type: z.literal("text"), overlay_id: id, body: markdown }),
  z.strictObject({ type: z.literal("cta"), overlay_id: id, title: label.optional(), accessibility_label: alt.optional() }),
  z.strictObject({ type: z.literal("highlight"), overlay_id: id, title: label.optional(), tooltip: alt.optional() }),
  z.strictObject({ type: z.literal("add_highlight"), ...highlightFields }),
  z.strictObject({ type: z.literal("add_text_callout"), ...textCalloutFields }),
]).refine(patch => Object.keys(patch).some(field => field !== "type" && field !== "overlay_id"));

const historyFields = { ...content, ...paging, kind: z.string().min(1).max(80).optional() };
const date = z.iso.date();
const history = z.strictObject({
  ...historyFields, history_id: id.optional(),
  detail: z.enum(["metadata", "snapshot", "comparison"]).optional(), node_id: id.optional(),
}).refine(input => input.history_id !== undefined || (!input.node_id && (!input.detail || input.detail === "metadata")));

const writeInputs = {
  upload_screenshot: z.strictObject({
    ...operation, project_id: id,
    filename: z.string().min(1).max(255).refine(value => value.trim() === value && value !== "." && value !== ".." &&
      !/[\\/\x00-\x1f\x7f\uD800-\uDFFF]/u.test(value)).describe("A filename without directory components."),
    mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]),
    data_base64: z.base64().min(4).max(4 * Math.ceil(mcpScreenshotMaxBytes / 3))
      .describe("Standard padded base64 of the screenshot bytes, without a data URL prefix."),
  }),
  create_project: z.strictObject({
    ...operation, name: requiredText(120), slug: z.string().min(2).max(63).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    description: text(2000).optional(),
  }),
  create_draft: z.discriminatedUnion("kind", [
    z.strictObject({
      ...create, kind: z.literal("document"),
      initial_content: z.strictObject({
        sections: z.array(z.strictObject({ alias: alias.optional(), title: label, blocks: z.array(block).max(100) })).max(20),
      }).optional(),
    }),
    z.strictObject({
      ...create, kind: z.literal("demo"),
      initial_content: z.strictObject({
        chapters: z.array(z.strictObject({ alias: alias.optional(), title: label, screens: z.array(screen).max(50) })).max(20),
      }).optional(),
    }),
  ]),
  update_document_block: z.strictObject({
    ...operation, ...content, block_id: id, ...fenceFields, target_digest: digest, patch: documentPatch,
  }),
  update_demo_screen: z.strictObject({
    ...operation, ...content, screen_id: id, ...fenceFields, target_digest: digest, patch: demoPatch,
  }),
  publish_content: z.strictObject({ ...operation, source: draftSource }),
  create_link: z.strictObject({
    ...operation, ...content, publication_id: id, name: requiredText(120),
    slug: z.string().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), expires_at: z.iso.datetime().optional(),
  }),
  revoke_link: z.strictObject({ ...operation, ...content, link_id: id, revision }),
  export_document: z.discriminatedUnion("format", [
    z.strictObject({ ...operation, source: exportSource, options: exportOptions, format: z.enum(["html", "markdown"]) }),
    z.strictObject({ ...operation, source: exportSource, options: exportOptions, format: z.literal("pdf"), pdf: pdfOptions }),
  ]),
};

const operationTarget = z.discriminatedUnion("tool", [
  z.strictObject({ tool: z.literal("create_project") }),
  z.strictObject({ tool: z.enum(["create_draft", "upload_screenshot"]), project_id: id }),
  z.strictObject({
    tool: z.enum(["update_document_block", "update_demo_screen", "publish_content", "create_link", "revoke_link", "export_document"]),
    ...content,
  }),
]);
const originalOperation = z.discriminatedUnion("tool", [
  z.strictObject({ tool: z.literal("create_project"), arguments: writeInputs.create_project }),
  z.strictObject({ tool: z.literal("upload_screenshot"), arguments: writeInputs.upload_screenshot }),
  z.strictObject({ tool: z.literal("create_draft"), arguments: writeInputs.create_draft }),
  z.strictObject({ tool: z.literal("update_document_block"), arguments: writeInputs.update_document_block }),
  z.strictObject({ tool: z.literal("update_demo_screen"), arguments: writeInputs.update_demo_screen }),
  z.strictObject({ tool: z.literal("publish_content"), arguments: writeInputs.publish_content }),
  z.strictObject({ tool: z.literal("create_link"), arguments: writeInputs.create_link }),
  z.strictObject({ tool: z.literal("revoke_link"), arguments: writeInputs.revoke_link }),
  z.strictObject({ tool: z.literal("export_document"), arguments: writeInputs.export_document }),
]);

export const toolInputs = {
  get_connection_info: z.strictObject({}),
  list_projects: z.strictObject({ ...paging, query: requiredText(120).optional() }),
  create_project: writeInputs.create_project,
  upload_screenshot: writeInputs.upload_screenshot,
  search: z.strictObject({
    ...paging, query: requiredText(200), project_id: id.optional(), kind: kind.optional(),
    source: z.enum(["draft", "publication"]).optional(),
  }),
  fetch: z.union([
    z.strictObject({ id: z.string().min(1).max(2048), node_id: id.optional(), cursor: paging.cursor }),
    z.strictObject({ source: sourceRef, node_id: id.optional(), cursor: paging.cursor }),
  ]),
  list_publications: z.strictObject({ ...content, ...paging }),
  list_links: z.strictObject({
    ...paging, project_id: id.optional(), content_id: id.optional(), publication_id: id.optional(),
    status: z.enum(["active", "expired", "revoked"]).optional(),
  }),
  get_analytics: z.strictObject({
    cursor: paging.cursor, limit: z.union([z.literal(25), z.literal(50), z.literal(100)]).optional(),
    from: date.optional(), to: date.optional(),
    target: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("project"), project_id: id }),
      z.strictObject({ kind: z.literal("content"), content_id: id }),
      z.strictObject({ kind: z.literal("link"), link_id: id }),
    ]),
  }),
  create_draft: writeInputs.create_draft,
  update_document_block: writeInputs.update_document_block,
  update_demo_screen: writeInputs.update_demo_screen,
  validate_publication: z.strictObject({ ...content, expected: fence.optional() }),
  publish_content: writeInputs.publish_content,
  create_link: writeInputs.create_link,
  revoke_link: writeInputs.revoke_link,
  get_operation_status: z.union([
    z.strictObject({ ...operation, proposal_digest: digest, target: operationTarget }),
    z.strictObject({ proposal: originalOperation }),
  ]),
  export_document: writeInputs.export_document,
  get_history: history,
  get_content_image: z.strictObject({
    source: sourceRef, node_id: id,
    max_width: z.number().int().min(1).max(2048).optional(),
    max_height: z.number().int().min(1).max(2048).optional(),
  }),
} satisfies Record<ToolId, z.ZodType>;

export type ToolInput<Id extends ToolId> = z.infer<(typeof toolInputs)[Id]>;
