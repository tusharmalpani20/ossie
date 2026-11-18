import type { TransactionSQL } from "bun";
import * as Y from "yjs";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import {
  buildBlankDraft, createDemoCardScreen, createDemoChapter, createDemoScreen, createId,
  decodeDraft, demoPublicationReadiness, DRAFT_MAX_ACTIONS, DraftValidationError, editDraftCover, editDraftLabel,
  type DemoGuideDestination, type DocumentCrop, type DraftBootstrap,
} from "@ossie/shared";
import { createContentForActor } from "../content-store";
import { ApiError } from "../core";
import { verifiedLibraryScreenshot } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import type { MediaStorage } from "../media-storage";
import { mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { createMcpDemoCta, createMcpDemoGuide, createMcpDemoHighlight, createMcpDemoTextCallout, requireVisibleRect } from "./demo-overlay-create";
import { resolveMcpDraftCover } from "./draft-create-cover";
import { readMcpDraftImage } from "./media-claim";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";

export type McpDemoCreateInput = Extract<ToolInput<"create_draft">, { kind: "demo" }>;
type InitialScreen = NonNullable<McpDemoCreateInput["initial_content"]>["chapters"][number]["screens"][number];
type ImageInput = Extract<InitialScreen, { type: "screenshot" }>["image"];
type InitialGuide = Extract<InitialScreen, { type: "screenshot" }>["guides"][number];
type InitialDestination = NonNullable<InitialGuide["destination"]>;
type ReusedImage = { assetId: string; altText: string; width: number; height: number; crop?: DocumentCrop };
const invalid = () => new ApiError(422, "This Demo proposal is invalid or exceeds a native Draft limit.");

function validateInitialUnits(input: McpDemoCreateInput) {
  const aliases = new Set<string>();
  let screens = 0, overlays = 0;
  for (const chapter of input.initial_content?.chapters ?? []) {
    if (chapter.title.length > 255) throw invalid();
    screens += chapter.screens.length;
    const screenshotOverlays = chapter.screens.flatMap(screen => screen.type === "screenshot"
      ? [...screen.guides, ...(screen.highlights ?? []), ...(screen.text_callouts ?? []), ...(screen.ctas ?? [])] : []);
    const units = [chapter, ...chapter.screens, ...screenshotOverlays];
    overlays += screenshotOverlays.length + chapter.screens.filter(screen => screen.type !== "screenshot").length;
    for (const unit of units) {
      if (unit.alias === undefined) continue;
      if (aliases.has(unit.alias)) throw new ApiError(422, "Demo aliases must be unique within the proposal.");
      aliases.add(unit.alias);
    }
  }
  if (screens > DRAFT_MAX_ACTIONS || overlays > DRAFT_MAX_ACTIONS) throw invalid();
}

async function resolveImages(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: McpDemoCreateInput, storage?: MediaStorage, secret?: string,
) {
  const locators = new Map<string, ImageInput>();
  for (const chapter of input.initial_content?.chapters ?? []) {
    for (const screen of chapter.screens) {
      if (screen.type !== "screenshot") continue;
      if ("upload_operation_id" in screen.image && !screen.alt_text?.trim()) {
        throw new ApiError(422, "Describe the uploaded screenshot in alt_text.");
      }
      locators.set(mcpProposalDigest(screen.image), screen.image);
    }
  }
  const images = new Map<string, ReusedImage>();
  if (locators.size && !storage) throw new ApiError(503, "Original media verification is temporarily unavailable.");
  for (const [key, image] of [...locators].sort(([left], [right]) => left.localeCompare(right))) {
    const claim = await readMcpDraftImage(tx, authority, input.project_id, image, secret);
    if (claim.kind === "document" && claim.node.annotations.length) {
      // Demo screenshots have no Document annotation container. Dropping marks
      // could also remove a visible Blur; cross-kind flattening needs its own renderer.
      throw new ApiError(422, "This Document image has annotations that cannot be preserved in a Demo. Choose an image without annotations.");
    }
    const asset = await verifiedLibraryScreenshot(tx, storage!, input.project_id, claim.assetId);
    if (claim.kind !== "document" && (asset.width !== claim.node.width || asset.height !== claim.node.height)) {
      throw new ApiError(409, "This image no longer matches its saved dimensions.");
    }
    images.set(key, { assetId: claim.assetId, altText: claim.node.altText, width: asset.width, height: asset.height,
      ...(claim.node.crop ? { crop: structuredClone(claim.node.crop) } : {}) });
  }
  return images;
}

function buildDemo(input: McpDemoCreateInput, images: ReadonlyMap<string, ReusedImage>,
  cover: Awaited<ReturnType<typeof resolveMcpDraftCover>>) {
  const bootstrap = buildBlankDraft("demo", input.title, input.summary ?? "");
  if (bootstrap.canonical.kind !== "demo") throw invalid();
  const initialChapterId = bootstrap.canonical.chapters[0].id;
  const chapters: { id: string; alias?: string; screens: {
    id: string; type: InitialScreen["type"]; alias?: string; overlays: { id: string; type: "guide" | "cta" | "highlight" | "text"; alias?: string }[];
  }[] }[] = [];
  const initialChapters = (input.initial_content?.chapters ?? []).map((chapter, index) => ({
    ...chapter, id: index === 0 ? initialChapterId : createId(),
    screens: chapter.screens.map(screen => ({ ...screen, id: createId() })),
  }));
  function destination(value: InitialDestination): DemoGuideDestination {
    if (value.type === "screen") {
      const screenId = initialChapters.flatMap(chapter => chapter.screens).find(screen => screen.alias === value.screen_alias)?.id;
      if (!screenId) throw new ApiError(422, "The Screen destination alias is missing from this proposal.");
      return { type: "screen", screenId };
    }
    if (value.type === "chapter") {
      const chapterId = initialChapters.find(chapter => chapter.alias === value.chapter_alias)?.id;
      if (!chapterId) throw new ApiError(422, "The Chapter destination alias is missing from this proposal.");
      return { type: "chapter", chapterId };
    }
    return value;
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bootstrap.state);
    const origin = {};
    if (cover) editDraftCover(doc, null, cover, origin);
    let previousChapterId: string | null = null;
    let screenCount = 0;
    for (const [index, chapter] of initialChapters.entries()) {
      const id = chapter.id;
      if (index === 0) editDraftLabel(doc, { type: "chapter", id, field: "title" }, chapter.title.trim(), origin);
      else createDemoChapter(doc, id, { title: chapter.title }, { previousChapterId, nextChapterId: null }, origin);
      const children: (typeof chapters)[number]["screens"] = [];
      let previousScreenId: string | null = null;
      for (const screen of chapter.screens) {
        const screenId = screen.id, placement = { chapterId: id, previousScreenId, nextScreenId: null };
        const overlays: (typeof children)[number]["overlays"] = [];
        const overlayPlacement = () => ({ screenId, previousOverlayId: overlays.at(-1)?.id ?? null, nextOverlayId: null });
        if (screen.type === "screenshot") {
          const image = images.get(mcpProposalDigest(screen.image));
          if (!image) throw invalid();
          if (screen.crop) requireVisibleRect(screen.crop, image.crop);
          const crop = screen.crop ?? image.crop;
          createDemoScreen(doc, screenId, { assetId: image.assetId, title: screen.title,
            altText: screen.alt_text ?? image.altText }, image.width, image.height, placement, origin);
          if (crop) {
            ((doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>).get(screenId)!).set("crop", structuredClone(crop));
          }
          for (const guide of screen.guides) {
            const guideId = createId();
            createMcpDemoGuide(doc, guideId, { ...guide, point: { x: guide.x, y: guide.y } },
              destination(guide.destination ?? { type: guide.action ?? "next" }), overlayPlacement(), origin, crop);
            overlays.push({ id: guideId, type: "guide", ...(guide.alias === undefined ? {} : { alias: guide.alias }) });
          }
          for (const cta of screen.ctas ?? []) {
            const id = createId();
            createMcpDemoCta(doc, id, cta, destination(cta.destination), overlayPlacement(), origin, crop);
            overlays.push({ id, type: "cta", ...(cta.alias === undefined ? {} : { alias: cta.alias }) });
          }
          for (const highlight of screen.highlights ?? []) {
            const id = createId();
            createMcpDemoHighlight(doc, id, highlight, overlayPlacement(), origin, crop);
            overlays.push({ id, type: "highlight", ...(highlight.alias === undefined ? {} : { alias: highlight.alias }) });
          }
          for (const note of screen.text_callouts ?? []) {
            const id = createId();
            createMcpDemoTextCallout(doc, id, note, overlayPlacement(), origin, crop);
            overlays.push({ id, type: "text", ...(note.alias === undefined ? {} : { alias: note.alias }) });
          }
        } else {
          const actionId = createId(), actionTitle = screen.type === "welcome" ? "Next" : "Finish";
          const actionDestination = screen.type === "welcome" ? destination(screen.destination ?? { type: "next" }) : { type: "finish" as const };
          createDemoCardScreen(doc, screenId, actionId, { cardKind: screen.type, title: screen.title,
            body: { type: "doc", content: [{ type: "markdown", text: screen.body }] },
            action: { title: actionTitle, accessibleText: actionTitle, style: "primary", destination: actionDestination },
          }, placement, origin);
          overlays.push({ id: actionId, type: "cta" });
        }
        children.push({ id: screenId, type: screen.type, ...(screen.alias === undefined ? {} : { alias: screen.alias }), overlays });
        previousScreenId = screenId;
        screenCount++;
      }
      chapters.push({ id, ...(chapter.alias === undefined ? {} : { alias: chapter.alias }), screens: children });
      previousChapterId = id;
    }
    const state = Y.encodeStateAsUpdate(doc);
    const canonical = decodeDraft(state);
    if (canonical.kind !== "demo") throw invalid();
    const readiness = demoPublicationReadiness(canonical);
    if (screenCount && !input.allow_incomplete && !readiness.ready) {
      throw new ApiError(422, "The populated Demo needs a valid start, reachable Finish and Guides inside the saved image view.");
    }
    if (!chapters.length) chapters.push({ id: bootstrap.canonical.chapters[0].id, screens: [] });
    return { bootstrap: { state, canonical } satisfies DraftBootstrap, chapters, readiness };
  } finally { doc.destroy(); }
}

export async function authorizeMcpDemoCreationResult(
  tx: TransactionSQL, authority: LockedMcpAuthority, result: Record<string, unknown>, policy: ConnectionPolicy,
) {
  if (typeof result.content_id !== "string" || typeof result.project_id !== "string") {
    throw new ApiError(503, "This saved creation outcome is unavailable.");
  }
  const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
  const content = await lockMcpContent(tx, restricted, "create_draft", result.content_id, ["draft:write"]);
  if (content.kind !== "demo" || content.projectId !== result.project_id) throw new ApiError(404, "This creation outcome is unavailable.");
  await authority.assertCurrent(tx);
  return result;
}

/** Native transaction command; the caller owns transport admission and protected output delivery. */
export async function mcpCreateDemo(
  tx: TransactionSQL, authority: LockedMcpAuthority, value: McpDemoCreateInput,
  options: { origin: string; storage?: MediaStorage; secret?: string },
) {
  const parsed = toolInputs.create_draft.safeParse(value);
  if (!parsed.success || parsed.data.kind !== "demo") throw invalid();
  const input = parsed.data;
  validateInitialUnits(input);
  const project = await mcpProjectAccess(tx, authority, "create_draft", input.project_id, ["draft:write"]);
  const identity = { operationId: input.operation_id, tool: "create_draft" as const,
    proposalDigest: mcpProposalDigest({ tool: "create_draft", arguments: input }), target: { project_id: input.project_id } };
  return commitMcpOperation(tx, authority, identity, async () => {
    const images = await resolveImages(tx, authority, input, options.storage, options.secret);
    const cover = await resolveMcpDraftCover(tx, authority, input.project_id, input.cover, options.storage, options.secret);
    let built: ReturnType<typeof buildDemo>;
    try { built = buildDemo(input, images, cover); }
    catch (error) { if (error instanceof DraftValidationError) throw invalid(); throw error; }
    const created = await createContentForActor(tx, authority, project, built.bootstrap,
      { type: "mcp", connectionId: authority.connectionId, operationId: input.operation_id },
      [...new Set([...images.values()].map(image => image.assetId).concat(cover ? [cover.assetId] : []))]);
    const contentId = String(created.content.id);
    const editor = new URL(`/projects/${input.project_id}`, options.origin);
    editor.search = new URLSearchParams({ view: "demos", contentId, contentEdit: "1" }).toString();
    return { state: "committed", resolvedContext: { source: "mcp", project_id: input.project_id }, result: {
      operation_id: input.operation_id, proposal_digest: identity.proposalDigest,
      content_id: contentId, project_id: input.project_id, kind: "demo", chapters: built.chapters,
      readiness: { ready: built.readiness.ready, issue_count: built.readiness.issues.length, issues: built.readiness.issues.slice(0, 24) },
      source: { kind: "draft", content_id: contentId, generation: 1, revision: 1,
        draft_digest: extensionDigest(JSON.stringify(created.draft)) },
      editor_url: editor.href, history_id: created.historyId, audit_event_id: created.auditEventId,
      created_at: (created.content.createdAt as Date).toISOString(),
    } };
  }, (result, policy) => authorizeMcpDemoCreationResult(tx, authority, result, policy));
}
