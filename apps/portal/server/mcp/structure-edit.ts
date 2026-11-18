import { isDeepStrictEqual } from "node:util";
import type { SQL } from "bun";
import * as Y from "yjs";
import { sourceRef, structureEditInput, type DraftImageReference } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import {
  createId, createDocumentSection, createDocumentStep, createDocumentText, createDocumentCallout,
  createDocumentHeader, createDocumentDivider, createDocumentGif, removeDocumentSection,
  removeDocumentStep, removeDocumentText, removeDocumentCallout, removeDocumentHeader, removeDocumentDivider,
  removeDocumentGif, documentSectionPlacement, documentBlockPlacement, moveDocumentSection, moveDocumentBlock,
  duplicateDocumentBlock, createDemoChapter, createDemoScreen, createDemoCardScreen, deleteDemoChapter, deleteDemoScreen,
  demoChapterPlacement, demoScreenPlacement, moveDemoChapter, moveDemoScreen, duplicateDemoScreen, demoNavigation,
  editDraftLabel, editDraftCover, editDocumentIcon, getDocumentBody,
  type Draft, type DraftCover, type DocumentDraft, type DemoDraft, type DemoScreen,
} from "@ossie/shared";
import type { z } from "zod";
import type { createCollaboration } from "../collaboration";
import { collaborationScratch, persistCollaborationDraftForActor, type LockedCollaborationDraft } from "../collaboration-store";
import { ApiError } from "../core";
import { verifiedLibraryScreenshot } from "../document-screenshot";
import { extensionDigest } from "../extension-protocol";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy } from "./authority";
import { lockMcpContent, readLockedMcpDraft } from "./content-source";
import { readMcpDraftImage } from "./media-claim";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import { recordMcpStructureMove } from "./structure-move-history";
import type { McpResourceRequest } from "./transport";

type Input = z.infer<typeof structureEditInput>;
type Action = Input["action"];
type Position = { parent_id?: string; after_id?: string | null };
type Rooms = Pick<Awaited<ReturnType<typeof createCollaboration>>, "mutateMcpSavedDraft">;
type ReadImage = (image: DraftImageReference) => Promise<{
  asset: Awaited<ReturnType<typeof verifiedLibraryScreenshot>>;
  claim: Awaited<ReturnType<typeof readMcpDraftImage>>;
}>;
const tool = "edit_draft_structure" as const;
const unavailable = () => new ApiError(404, "This Draft node is unavailable.");
const invalid = () => new ApiError(422, "This structural action is not valid for the selected Draft or position.");

function gap(units: readonly { id: string }[], after: Position["after_id"], omit?: string) {
  const ids = units.map(unit => unit.id).filter(id => id !== omit);
  const index = after === undefined ? ids.length - 1 : after === null ? -1 : ids.indexOf(after);
  if (typeof after === "string" && index < 0) throw invalid();
  return { previous: ids[index] ?? null, next: ids[index + 1] ?? null };
}

function owningContainer<T extends { id: string }>(containers: readonly T[], parentId?: string) {
  const parent = parentId ? containers.find(item => item.id === parentId) : containers.length === 1 ? containers[0] : undefined;
  if (!parent) throw new ApiError(422, "Choose the destination section or chapter using parent_id.");
  return parent;
}

function rootPosition(units: readonly { id: string }[], action: Position, omit?: string) {
  if (action.parent_id) throw invalid();
  return gap(units, action.after_id, omit);
}

function requireUnmodifiedImage(claim: Awaited<ReturnType<ReadImage>>["claim"]) {
  if (claim.node.crop || claim.kind === "document" && claim.node.annotations.length) {
    throw new ApiError(422, "Choose a Library image or screenshot without a crop or annotations for this placement.");
  }
}

async function editDetails(doc: Y.Doc, draft: Draft, action: Extract<Action, { type: "details" }>, image: ReadImage, origin: object) {
  if (action.node_id) {
    if (!action.title || action.summary !== undefined || action.icon !== undefined || action.cover !== undefined) throw invalid();
    const containers = draft.kind === "document" ? draft.sections : draft.chapters;
    if (!containers.some(node => node.id === action.node_id)) throw unavailable();
    editDraftLabel(doc, { type: draft.kind === "document" ? "section" : "chapter", id: action.node_id, field: "title" }, action.title, origin);
    return action.node_id;
  }
  if (action.title !== undefined) editDraftLabel(doc, { type: "draft", field: "title" }, action.title, origin);
  if (action.summary !== undefined) editDraftLabel(doc, { type: "draft", field: "summary" }, action.summary, origin);
  if (action.icon !== undefined) {
    if (draft.kind !== "document") throw invalid();
    editDocumentIcon(doc, draft.icon, action.icon, origin);
  }
  if (action.cover !== undefined) {
    const proposed = action.cover;
    let cover: DraftCover | null = null;
    if (proposed) {
      const { asset, claim } = await image(proposed.image);
      requireUnmodifiedImage(claim);
      cover = { assetId: asset.id, altText: proposed.alt_text, ...(proposed.decorative && { decorative: true }) };
    }
    editDraftCover(doc, draft.cover, cover, origin);
  }
  return null;
}

async function editDocument(doc: Y.Doc, draft: DocumentDraft, action: Exclude<Action, { type: "details" }>, image: ReadImage, origin: object) {
  const nodeId = "node_id" in action ? action.node_id : createId();
  const section = draft.sections.find(item => item.id === nodeId);
  if (section || action.type === "insert" && action.node.type === "section") {
    if (action.type === "remove") {
      removeDocumentSection(doc, nodeId, documentSectionPlacement(draft, nodeId), origin);
      return nodeId;
    }
    const { previous, next } = rootPosition(draft.sections, action, action.type === "move" ? nodeId : undefined);
    const placement = { previousSectionId: previous, nextSectionId: next };
    if (action.type === "insert" && action.node.type === "section") createDocumentSection(doc, nodeId, action.node.title, placement, origin);
    else if (action.type === "move") {
      if (!isDeepStrictEqual(documentSectionPlacement(draft, nodeId), placement)) {
        moveDocumentSection(doc, { sectionId: nodeId, source: documentSectionPlacement(draft, nodeId), destination: placement }, origin);
      }
    }
    else if (action.type === "duplicate" && section) {
      const copyId = createId();
      createDocumentSection(doc, copyId, section.title, placement, origin);
      let previousBlockId = null as string | null;
      for (const block of section.blocks) {
        const id = createId();
        duplicateDocumentBlock(doc, id, block.id, block.type === "step" ? block.annotations.map(() => createId()) : [],
          { sectionId: copyId, previousBlockId, nextBlockId: null }, origin);
        previousBlockId = id;
      }
      return copyId;
    } else throw invalid();
    return nodeId;
  }

  const source = draft.sections.find(item => item.blocks.some(block => block.id === nodeId));
  const block = source?.blocks.find(item => item.id === nodeId);
  if (action.type !== "insert" && (!source || !block)) throw unavailable();
  if (action.type === "remove" && block) {
    const placement = documentBlockPlacement(draft, nodeId);
    const remove = { step: removeDocumentStep, text: removeDocumentText, tip: removeDocumentCallout,
      alert: removeDocumentCallout, header: removeDocumentHeader, divider: removeDocumentDivider, gif: removeDocumentGif };
    remove[block.type](doc, nodeId, placement, origin);
    return nodeId;
  }
  if (action.type === "remove") throw unavailable();
  const parent = owningContainer(draft.sections, action.parent_id ?? source?.id);
  const { previous, next } = gap(parent.blocks, action.after_id, action.type === "move" ? nodeId : undefined);
  const placement = { sectionId: parent.id, previousBlockId: previous, nextBlockId: next };
  if (action.type === "move") {
    if (!isDeepStrictEqual(documentBlockPlacement(draft, nodeId), placement)) {
      moveDocumentBlock(doc, { blockId: nodeId, source: documentBlockPlacement(draft, nodeId), destination: placement }, origin);
    }
    return nodeId;
  }
  if (action.type === "duplicate" && block) {
    const id = createId();
    duplicateDocumentBlock(doc, id, nodeId, block.type === "step" ? block.annotations.map(() => createId()) : [], placement, origin);
    return id;
  }
  if (action.type !== "insert") throw invalid();
  const node = action.node;
  switch (node.type) {
    case "step": {
      createDocumentStep(doc, nodeId, node.title, placement, origin);
      if (node.image) {
        const { asset, claim } = await image(node.image);
        const map = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(nodeId)!;
        const altText = node.alt_text ?? claim.node.altText;
        map.set("assetId", asset.id);
        if (claim.node.crop) map.set("crop", structuredClone(claim.node.crop));
        if (claim.kind === "document") {
          const marks = map.get("annotations") as Y.Array<unknown>;
          if (claim.node.annotations.length) marks.insert(0, claim.node.annotations.map(mark => ({ ...mark, id: createId() })));
          if (claim.node.decorative && node.alt_text === undefined) map.set("decorative", true);
        }
        if (!altText.trim() && map.get("decorative") !== true) throw new ApiError(422, "Describe the screenshot in alt_text.");
        editDraftLabel(doc, { type: "step", id: nodeId, field: "altText" }, altText, origin);
      } else if (node.alt_text) throw invalid();
      break;
    }
    case "text": createDocumentText(doc, nodeId, placement, origin); break;
    case "tip": case "alert": createDocumentCallout(doc, nodeId, node.type, placement, origin); break;
    case "header": createDocumentHeader(doc, nodeId, node.title, placement, origin); break;
    case "divider": createDocumentDivider(doc, nodeId, placement, origin); break;
    case "gif": {
      const { asset, claim } = await image(node.image);
      requireUnmodifiedImage(claim);
      if (asset.mimeType !== "image/gif") throw new ApiError(422, "Select a GIF from the Project Media Library.");
      createDocumentGif(doc, nodeId, { assetId: asset.id, altText: node.alt_text,
        ...(node.decorative ? { decorative: true as const } : {}) }, placement, origin);
      break;
    }
    default: throw invalid();
  }
  if ("body" in node && node.body) (getDocumentBody(doc, nodeId).get(0) as Y.XmlElement).insert(0, [new Y.XmlText(node.body)]);
  return nodeId;
}

function copyScreen(doc: Y.Doc, source: DemoScreen, placement: Parameters<typeof duplicateDemoScreen>[4], origin: object) {
  return duplicateDemoScreen(doc, createId(), source.id, source.overlays.map(() => createId()), placement, origin).screen;
}

async function editDemo(doc: Y.Doc, draft: DemoDraft, action: Exclude<Action, { type: "details" }>, image: ReadImage, origin: object) {
  const nodeId = "node_id" in action ? action.node_id : createId();
  const chapter = draft.chapters.find(item => item.id === nodeId);
  if (chapter || action.type === "insert" && action.node.type === "chapter") {
    if (action.type === "remove") {
      deleteDemoChapter(doc, nodeId, demoChapterPlacement(draft, nodeId), origin);
      return nodeId;
    }
    const { previous, next } = rootPosition(draft.chapters, action, action.type === "move" ? nodeId : undefined);
    const placement = { previousChapterId: previous, nextChapterId: next };
    if (action.type === "insert" && action.node.type === "chapter") createDemoChapter(doc, nodeId, { title: action.node.title }, placement, origin);
    else if (action.type === "move") {
      if (!isDeepStrictEqual(demoChapterPlacement(draft, nodeId), placement)) {
        moveDemoChapter(doc, { chapterId: nodeId, from: demoChapterPlacement(draft, nodeId), to: placement }, origin);
      }
    }
    else if (action.type === "duplicate" && chapter) {
      const chapterId = createId();
      createDemoChapter(doc, chapterId, { title: chapter.title }, placement, origin);
      let previousScreenId = null as string | null;
      const screens = new Map<string, DemoScreen>();
      for (const original of chapter.screens) {
        const copy = copyScreen(doc, original, { chapterId, previousScreenId, nextScreenId: null }, origin);
        screens.set(original.id, copy);
        previousScreenId = copy.id;
      }
      // When copying an entire Chapter, links inside the copy stay inside it.
      // The shared screen copier already remaps links back to that same screen.
      const records = doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
      doc.transact(() => {
        for (const screen of screens.values()) for (const overlay of screen.overlays) {
          if (!("destination" in overlay)) continue;
          const destination = overlay.destination;
          const native = records.get(overlay.id)?.get("destination") as Y.Map<unknown>;
          if (destination.type === "screen" && screens.has(destination.screenId)) native.set("screenId", screens.get(destination.screenId)!.id);
          if (destination.type === "chapter" && destination.chapterId === nodeId) native.set("chapterId", chapterId);
        }
      }, origin);
      return chapterId;
    } else throw invalid();
    return nodeId;
  }

  const source = draft.chapters.find(item => item.screens.some(screen => screen.id === nodeId));
  const screen = source?.screens.find(item => item.id === nodeId);
  if (action.type !== "insert" && !screen) throw unavailable();
  if (action.type === "remove") {
    deleteDemoScreen(doc, nodeId, demoScreenPlacement(draft, nodeId), origin);
    return nodeId;
  }
  const parent = owningContainer(draft.chapters, action.parent_id ?? source?.id);
  const { previous, next } = gap(parent.screens, action.after_id, action.type === "move" ? nodeId : undefined);
  const placement = { chapterId: parent.id, previousScreenId: previous, nextScreenId: next };
  if (action.type === "move") {
    if (!isDeepStrictEqual(demoScreenPlacement(draft, nodeId), placement)) {
      moveDemoScreen(doc, { screenId: nodeId, from: demoScreenPlacement(draft, nodeId), to: placement }, origin);
    }
    return nodeId;
  }
  if (action.type === "duplicate" && screen) return copyScreen(doc, screen, placement, origin).id;
  if (action.type !== "insert") throw invalid();
  const node = action.node;
  if (node.type === "screenshot") {
    const { asset, claim } = await image(node.image);
    if (claim.kind === "document" && claim.node.annotations.length) throw new ApiError(422, "Choose a screenshot without Document annotations.");
    createDemoScreen(doc, nodeId, { assetId: asset.id, title: node.title, altText: node.alt_text }, asset.width, asset.height, placement, origin);
    if (claim.node.crop) (doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>).get(nodeId)!.set("crop", structuredClone(claim.node.crop));
  } else if (node.type === "welcome" || node.type === "finish") {
    const title = node.type === "welcome" ? "Next" : "Finish";
    createDemoCardScreen(doc, nodeId, createId(), { cardKind: node.type, title: node.title,
      body: { type: "doc", content: [{ type: "markdown", text: node.body ?? "" }] },
      action: { title, accessibleText: title, style: "primary", destination: { type: node.type === "welcome" ? "next" : "finish" } },
    }, placement, origin);
  } else throw invalid();
  return nodeId;
}

function order(draft: Draft) {
  return draft.kind === "document"
    ? draft.sections.map(section => ({ id: section.id, children: section.blocks.map(block => block.id) }))
    : draft.chapters.map(chapter => ({ id: chapter.id, children: chapter.screens.map(screen => screen.id) }));
}

function impact(before: Draft, after: Draft, nodeId: string | null) {
  const beforeOrder = order(before), afterOrder = order(after);
  const afterIds = new Set(afterOrder.flatMap(entry => [entry.id, ...entry.children]));
  const removedChildren = beforeOrder.flatMap(entry => [entry.id, ...entry.children])
    .filter(id => id !== nodeId && !afterIds.has(id));
  if (before.kind !== "demo" || after.kind !== "demo") return { affected_ids: removedChildren.sort() };
  const previous = demoNavigation(before), updated = demoNavigation(after);
  const targets = new Map(updated.destinations.map(destination => [destination.overlayId, destination]));
  const previousScreenIds = new Set(before.chapters.flatMap(chapter => chapter.screens.map(screen => screen.id)));
  const removedOverlays = before.chapters.flatMap(chapter => chapter.screens)
    .filter(screen => !afterIds.has(screen.id)).flatMap(screen => screen.overlays.map(overlay => overlay.id));
  const destinationChanges = previous.destinations.flatMap(prior => {
    const next = targets.get(prior.overlayId);
    if (!next || !previousScreenIds.has(next.screenId) ||
        prior.status === next.status && prior.targetScreenId === next.targetScreenId) return [];
    return [{ overlay_id: prior.overlayId, previous_screen_id: prior.targetScreenId,
      current_screen_id: next.targetScreenId, status: next.status }];
  });
  return {
    affected_ids: [...new Set([...removedChildren, ...removedOverlays, ...destinationChanges.map(change => change.overlay_id)])].sort(),
    destination_changes: destinationChanges, previous_start: previous.startScreenId, current_start: updated.startScreenId,
  };
}

export const structureEditReceiptGuard: OperationReceiptGuard = async (tx, authority, result, policy) => {
  if (typeof result.content_id !== "string") throw unavailable();
  await lockMcpContent(tx, { ...authority, configured: policy, issued: policy, remaining: policy }, tool, result.content_id, ["draft:write"]);
  return result;
};

function reference(contentId: string, generation: number, revision: number, draft: Draft) {
  return { kind: "draft" as const, content_id: contentId, generation, revision, draft_digest: extensionDigest(JSON.stringify(draft)) };
}

export async function mcpEditDraftStructure(
  db: SQL, rooms: Rooms, credential: Parameters<typeof withMcpAuthority>[1], input: Input,
  storage: MediaStorage, secret: string, signal: AbortSignal,
) {
  return rooms.mutateMcpSavedDraft(input.content_id, input.generation, signal, (roomRevision, assertOwner) =>
    withMcpAuthority(db, credential, async (tx, authority) => {
      const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
      let update: Uint8Array | null = null;
      let revision = content.revision;
      const identity = { operationId: input.operation_id, tool, target: { content_id: input.content_id },
        proposalDigest: mcpProposalDigest({ tool, arguments: input }) };
      const mutate = async () => {
        const [saved] = await tx`SELECT encoded_state,schema_version,generation AS draft_generation,revision AS draft_revision
          FROM content_drafts WHERE content_id=${content.id} AND project_id=${content.projectId} FOR UPDATE`;
        if (!saved || saved.schema_version !== 1 || saved.draft_generation !== content.generation || saved.draft_revision !== content.revision) {
          throw new ApiError(503, "This saved Draft could not be checked.");
        }
        const previous = collaborationScratch(new Uint8Array(saved.encoded_state));
        const currentSource = reference(content.id, content.generation, content.revision, previous.draft);
        if (input.generation !== content.generation || input.revision !== content.revision ||
            input.draft_digest !== currentSource.draft_digest || roomRevision !== null && roomRevision !== content.revision) {
          throw new ApiError(409, "This Draft changed. Fetch its current saved version.", undefined, { currentSource });
        }
        const row: LockedCollaborationDraft = { ...saved, kind: content.kind, generation: content.generation, revision: content.revision,
          organization_id: content.organizationId, project_id: content.projectId };
        const image: ReadImage = async imageRef => {
          const claim = await readMcpDraftImage(tx, authority, content.projectId, imageRef, secret, tool);
          const asset = await verifiedLibraryScreenshot(tx, storage, content.projectId, claim.assetId);
          if (claim.kind !== "document" && (asset.width !== claim.node.width || asset.height !== claim.node.height)) {
            throw new ApiError(409, "This image no longer matches its saved dimensions.");
          }
          return { claim, asset };
        };
        const doc = new Y.Doc(), origin = {};
        try {
          Y.applyUpdate(doc, previous.state);
          const baseline = Y.encodeStateVector(doc);
          const action = input.action;
          let nodeId: string | null;
          let next: ReturnType<typeof collaborationScratch>;
          try {
            if (action.type === "details") nodeId = await editDetails(doc, previous.draft, action, image, origin);
            else if (previous.draft.kind === "document") nodeId = await editDocument(doc, previous.draft, action, image, origin);
            else nodeId = await editDemo(doc, previous.draft, action, image, origin);
            next = collaborationScratch(Y.encodeStateAsUpdate(doc));
          } catch (error) { if (error instanceof ApiError) throw error; throw invalid(); }
          const effects = impact(previous.draft, next.draft, nodeId);
          if (input.mode === "preview") return { result: {
            content_id: content.id, source: currentSource, impact: effects,
            ...(action.type !== "insert" && action.type !== "duplicate" && { order: order(next.draft) }),
          } };
          if (action.type === "remove" && JSON.stringify([...(action.confirm_affected ?? [])].sort()) !== JSON.stringify(effects.affected_ids)) {
            throw new ApiError(409, "Review the structural consequences and pass the exact affected IDs before removing this item.",
              undefined, { impact: effects });
          }
          const changed = JSON.stringify(previous.draft) !== JSON.stringify(next.draft);
          if (changed) {
            await assertOwner();
            const committed = await persistCollaborationDraftForActor(tx, authority, content.id, content.generation, row, previous, next,
              "content.draft.edited", { source: "mcp", connectionId: authority.connectionId, operationId: input.operation_id,
                action: action.type, nodeId, impact: effects });
            revision = committed.revision;
            if (action.type === "move") await recordMcpStructureMove(tx, {
              userId: authority.userId, operationId: input.operation_id, projectId: content.projectId, contentId: content.id,
              generation: content.generation, revision, nodeId: action.node_id,
            }, previous.draft, next.draft);
            update = Y.encodeStateAsUpdate(doc, baseline);
          }
          return { result: { content_id: content.id, operation_id: input.operation_id, proposal_digest: identity.proposalDigest,
            node_id: nodeId, source: reference(content.id, content.generation, revision, next.draft), order: order(next.draft), impact: effects },
            state: changed ? "committed" as const : "no-op" as const };
        } finally { doc.destroy(); }
      };
      const outcome = input.mode === "preview" ? { state: "preview", ...(await mutate()) }
        : await commitMcpOperation(tx, authority, identity, async () => {
          const result = await mutate();
          if (!result.state) throw invalid();
          return { state: result.state, result: result.result };
        }, (result, policy) => structureEditReceiptGuard(tx, authority, result, policy));
      await assertOwner();
      return { ...outcome, content: { revision }, update };
    }));
}

export function structureEditBinding(db: SQL, rooms: Rooms, storage: MediaStorage, secret: string) {
  return bindTool<McpResourceRequest, typeof tool>(tool, {
    annotations: { destructiveHint: true, idempotentHint: true },
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, authority) => lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]));
        return true;
      } catch (error) { if (error instanceof ApiError && error.status < 500) return false; throw error; }
    },
    async run(request, input, { signal }) {
      try {
        const { state, result } = await mcpEditDraftStructure(db, rooms, request, input, storage, secret, signal);
        if (result) request.guardOutput(async (tx, authority) => {
          await structureEditReceiptGuard(tx, authority, result, effectiveMcpPolicy(authority));
        });
        const outcome = { state, ...(result && { result }) };
        return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
      } catch (error) {
        const safe = error instanceof ApiError && error.status < 500;
        const current = safe && error.status === 409 && sourceRef.safeParse(error.data?.currentSource);
        const currentSource = current && current.success && current.data.kind === "draft" ? current.data : undefined;
        const impact = safe && error.status === 409 && error.data?.impact;
        if (currentSource || impact) request.guardOutput(async (tx, authority) => {
          const content = await lockMcpContent(tx, authority, tool, input.content_id, ["draft:write"]);
          await readLockedMcpDraft(tx, content, currentSource ?? { kind: "draft", content_id: content.id,
            generation: input.generation, revision: input.revision, draft_digest: input.draft_digest });
        });
        const failure = { error: safe ? error.message : "This Draft edit is temporarily unavailable.",
          ...(currentSource && { currentSource }), ...(impact ? { impact } : {}) };
        return { isError: true, content: [{ type: "text", text: JSON.stringify(failure) }], structuredContent: failure };
      }
    },
  });
}
