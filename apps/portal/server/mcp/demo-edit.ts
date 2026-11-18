import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import {
  canonicalDemoHighlightSaveProposal, createId, draftBodyToMarkdown, editDraftHighlightSave, editDraftLabel,
  getDemoBody, getDraftHighlightSave, prepareDemoGuideBodies,
  type DemoHighlight, type DemoHighlightSave, type DemoOverlay, type DemoScreen, type DemoTextNote,
} from "@ossie/shared";
import type { createCollaboration } from "../collaboration";
import { assertRawDraftRecords } from "../collaboration-records";
import { supportedCollaborationChange } from "../collaboration-differences";
import { collaborationScratch, persistCollaborationDraftForActor, type LockedCollaborationDraft } from "../collaboration-store";
import { ApiError } from "../core";
import { extensionDigest } from "../extension-protocol";
import { withMcpAuthority } from "./access-credentials";
import type { LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { createMcpDemoHighlight, createMcpDemoTextCallout } from "./demo-overlay-create";
import { digestMcpEditTarget } from "./edit-guards";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";

type Input = ToolInput<"update_demo_screen">;
type Rooms = Pick<Awaited<ReturnType<typeof createCollaboration>>, "mutateMcpSavedDraft">;
type HighlightChange = { id: string; before: DemoHighlightSave; after: DemoHighlightSave };
type PatchResult = { changed: string[]; highlight?: HighlightChange; addedOverlay?: DemoHighlight | DemoTextNote };
const invalid = () => new ApiError(422, "This Demo edit is invalid.");
const stale = () => new ApiError(409, "This saved Demo changed. Fetch its current edit guards before editing.");
const unavailable = () => new ApiError(404, "This Demo target is unavailable.");

function splitSurrogate(text: string, index: number) {
  return index > 0 && index < text.length && /[\uD800-\uDBFF]/.test(text[index - 1]!) && /[\uDC00-\uDFFF]/.test(text[index]!);
}

/** Retain the card/Note root and unchanged native Markdown text, including peer segments. */
function editBody(doc: Y.Doc, id: string, before: string, value: string) {
  if (before === value) return false;
  const body = getDemoBody(doc, id);
  let markdown = body.get(0);
  if (body.length !== 1 || !(markdown instanceof Y.XmlElement) || markdown.nodeName !== "markdown") {
    markdown = new Y.XmlElement("markdown");
    body.delete(0, body.length); body.insert(0, [markdown]);
    if (value) markdown.insert(0, [new Y.XmlText(value)]);
    return true;
  }
  const children = markdown.toArray();
  if (children.some(child => !(child instanceof Y.XmlText))) throw invalid();
  let start = 0, endBefore = before.length, endAfter = value.length;
  while (start < before.length && start < value.length && before[start] === value[start]) start++;
  if (splitSurrogate(before, start) || splitSurrogate(value, start)) start--;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === value[endAfter - 1]) { endBefore--; endAfter--; }
  if (splitSurrogate(before, endBefore) || splitSurrogate(value, endAfter)) { endBefore++; endAfter++; }
  const replacement = value.slice(start, endAfter);
  let offset = 0, inserted = false;
  for (const child of children as Y.XmlText[]) {
    const length = child.length, from = Math.max(0, start - offset), to = Math.min(length, endBefore - offset);
    if (to > from) child.delete(from, to - from);
    if (!inserted && start <= offset + length) {
      if (replacement) child.insert(Math.min(length, from), replacement);
      inserted = true;
    }
    offset += length;
  }
  if (!inserted && replacement) markdown.insert(markdown.length, [new Y.XmlText(replacement)]);
  return true;
}

function resolveTarget(screen: DemoScreen, patch: Input["patch"]): DemoScreen | DemoOverlay {
  if (patch.type === "add_highlight" || patch.type === "add_text_callout") {
    if ("cardKind" in screen) throw invalid();
    return screen;
  }
  if ("overlay_id" in patch) {
    const target = screen.overlays.find(overlay => overlay.id === patch.overlay_id);
    if (!target) throw unavailable();
    if (target.type !== patch.type) throw invalid();
    return target;
  }
  if (patch.type !== ("cardKind" in screen ? screen.cardKind : "screen")) throw invalid();
  return screen;
}

function patchTarget(doc: Y.Doc, screen: DemoScreen, target: DemoScreen | DemoOverlay, patch: Input["patch"]): PatchResult {
  const changed: string[] = [], origin = {};
  if (patch.type === "add_highlight" || patch.type === "add_text_callout") {
    if ("cardKind" in screen) throw invalid();
    const id = createId(), placement = { screenId: screen.id, previousOverlayId: screen.overlays.at(-1)?.id ?? null, nextOverlayId: null };
    const addedOverlay = patch.type === "add_highlight"
      ? createMcpDemoHighlight(doc, id, patch, placement, origin, screen.crop)
      : createMcpDemoTextCallout(doc, id, patch, placement, origin, screen.crop);
    return { changed: ["overlays"], addedOverlay };
  }
  let highlight: HighlightChange | undefined;
  if (patch.type === "highlight") {
    const before = getDraftHighlightSave(doc, patch.overlay_id);
    const after = { ...before, title: patch.title ?? before.title, tooltip: patch.tooltip ?? before.tooltip };
    if (editDraftHighlightSave(doc, patch.overlay_id, after, origin)) {
      if (after.title !== before.title) changed.push("title");
      if (after.tooltip !== before.tooltip) changed.push("tooltip");
      highlight = { id: patch.overlay_id, before, after };
    }
    return { changed, highlight };
  }
  doc.transact(() => {
    if (patch.type === "screen" || patch.type === "welcome" || patch.type === "finish") {
      if (patch.title !== undefined && editDraftLabel(doc, { type: "screen", id: screen.id, field: "title" }, patch.title, origin)) changed.push("title");
      if (patch.type === "screen" && patch.alt_text !== undefined &&
          editDraftLabel(doc, { type: "screen", id: screen.id, field: "altText" }, patch.alt_text, origin)) changed.push("alt_text");
      if ("body" in patch && patch.body !== undefined) {
        if (!("cardKind" in screen)) throw invalid();
        if (editBody(doc, screen.id, draftBodyToMarkdown(screen.body), patch.body)) changed.push("body");
      }
    } else if (patch.type === "text") {
      if (!("type" in target) || target.type !== "text") throw invalid();
      if (editBody(doc, target.id, draftBodyToMarkdown(target.body), patch.body)) changed.push("body");
    } else if (patch.type === "guide" || patch.type === "cta") {
      if (patch.title !== undefined && editDraftLabel(doc, { type: patch.type, id: patch.overlay_id, field: "title" }, patch.title, origin)) changed.push("title");
      if (patch.accessibility_label !== undefined &&
          editDraftLabel(doc, { type: patch.type, id: patch.overlay_id, field: "accessibleText" }, patch.accessibility_label, origin)) changed.push("accessibility_label");
      if (patch.type === "guide" && patch.instructions !== undefined &&
          editDraftLabel(doc, { type: "guide", id: patch.overlay_id, field: "body" }, patch.instructions, origin)) changed.push("instructions");
    } else throw invalid();
  }, origin);
  return { changed, highlight };
}

async function recordHighlightSave(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: Input, projectId: string, revision: number, change: HighlightChange,
) {
  const [watermark] = await tx`SELECT sequence::text FROM demo_highlight_watermarks WHERE content_id=${input.content_id}
    AND generation=${input.generation} AND highlight_id=${change.id} AND actor_id=${authority.userId}`;
  if (!watermark) throw new ApiError(503, "This Highlight edit could not be recorded.");
  const proposal = canonicalDemoHighlightSaveProposal({ contentId: input.content_id, generation: input.generation,
    action: "change", highlightId: change.id, before: change.before, after: change.after,
    expectedRevision: input.revision, sourceOperationId: null, expectedOperationId: null });
  // This native receipt also makes older same-account settings Undo observe a
  // newer semantic action. It commits alongside History/Audit and the MCP ledger.
  const inserted = await tx`INSERT INTO demo_highlight_save_operations(actor_id,operation_id,project_id,content_id,generation,
    highlight_id,action,before_bundle,after_bundle,proposal_digest,revision,source_operation_id,causal_anchor)
    VALUES (${authority.userId},${input.operation_id}::uuid,${projectId},${input.content_id},${input.generation},${change.id},'change',
      ${JSON.stringify(change.before)}::text::jsonb,${JSON.stringify(change.after)}::text::jsonb,${extensionDigest(proposal)},
      ${revision},NULL,${watermark.sequence}::bigint) ON CONFLICT(actor_id,operation_id) DO NOTHING RETURNING id`;
  if (!inserted.length) throw new ApiError(409, "This operation ID already belongs to a native Highlight action.");
}

export async function authorizeMcpDemoEditResult(
  tx: TransactionSQL, authority: LockedMcpAuthority, result: Record<string, unknown>, policy: ConnectionPolicy,
) {
  if (typeof result.content_id !== "string") throw new ApiError(503, "This saved edit outcome is unavailable.");
  const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
  if ((await lockMcpContent(tx, restricted, "update_demo_screen", result.content_id, ["draft:write"])).kind !== "demo") throw unavailable();
  return result;
}

export async function mcpUpdateDemoScreen(
  db: SQL, rooms: Rooms, credential: Parameters<typeof withMcpAuthority>[1], value: Input, signal: AbortSignal,
) {
  const parsed = toolInputs.update_demo_screen.safeParse(value);
  if (!parsed.success) throw invalid();
  const input = parsed.data;
  return rooms.mutateMcpSavedDraft(input.content_id, input.generation, signal, (roomRevision, assertOwner) =>
    withMcpAuthority(db, credential, async (tx, authority) => {
      const content = await lockMcpContent(tx, authority, "update_demo_screen", input.content_id, ["draft:write"]);
      if (content.kind !== "demo") throw unavailable();
      let update: Uint8Array | null = null, revision = content.revision;
      const identity = { operationId: input.operation_id, tool: "update_demo_screen" as const,
        proposalDigest: mcpProposalDigest({ tool: "update_demo_screen", arguments: input }), target: { content_id: content.id } };
      const outcome = await commitMcpOperation(tx, authority, identity, async () => {
        const [draft] = await tx`SELECT encoded_state,schema_version,generation AS draft_generation,revision AS draft_revision
          FROM content_drafts WHERE content_id=${content.id} AND project_id=${content.projectId} FOR UPDATE`;
        if (!draft || draft.schema_version !== 1 || draft.draft_generation !== content.generation || draft.draft_revision !== content.revision) {
          throw new ApiError(503, "This saved Demo could not be checked.");
        }
        if (input.generation !== content.generation || input.revision !== content.revision ||
            roomRevision !== null && roomRevision !== content.revision) throw stale();
        const row: LockedCollaborationDraft = { ...draft, kind: content.kind, generation: content.generation,
          revision: content.revision, organization_id: content.organizationId, project_id: content.projectId };
        let previous = collaborationScratch(new Uint8Array(draft.encoded_state));
        if (previous.draft.kind !== "demo" || extensionDigest(JSON.stringify(previous.draft)) !== input.draft_digest) throw stale();
        const screen = previous.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === input.screen_id);
        if (!screen) throw unavailable();
        const target = resolveTarget(screen, input.patch);
        if (digestMcpEditTarget(target) !== input.target_digest) throw stale();
        const doc = new Y.Doc();
        try {
          Y.applyUpdate(doc, previous.state);
          const vector = Y.encodeStateVector(doc);
          // A cold owner may perform the same canonical-equal legacy preparation
          // as the portal room loader; clients still cannot replace body roots.
          if (prepareDemoGuideBodies(doc)) {
            const prepared = collaborationScratch(Y.encodeStateAsUpdate(doc));
            if (JSON.stringify(prepared.draft) !== JSON.stringify(previous.draft)) throw invalid();
            previous = prepared;
          }
          let patch: ReturnType<typeof patchTarget>;
          try { patch = patchTarget(doc, screen, target, input.patch); }
          catch (error) { if (error instanceof ApiError) throw error; throw invalid(); }
          const current = collaborationScratch(Y.encodeStateAsUpdate(doc));
          if (patch.highlight || patch.addedOverlay) {
            // Trusted semantic commands can change fields and ownership that
            // raw collaboration clients are never allowed to change.
            const expected = structuredClone(previous.draft);
            if (expected.kind !== "demo") throw invalid();
            const expectedScreen = expected.chapters.flatMap(chapter => chapter.screens).find(candidate => candidate.id === screen.id);
            if (!expectedScreen) throw invalid();
            if (patch.addedOverlay) {
              if ("cardKind" in expectedScreen) throw invalid();
              expectedScreen.overlays.push(patch.addedOverlay);
            } else if (patch.highlight) {
              const edited = expectedScreen.overlays.find(overlay => overlay.id === patch.highlight!.id);
              if (edited?.type !== "highlight") throw invalid();
              edited.title = patch.highlight.after.title; edited.tooltip = patch.highlight.after.tooltip;
            }
            if (JSON.stringify(expected) !== JSON.stringify(current.draft)) throw invalid();
          } else {
            assertRawDraftRecords(previous, current);
            if (!supportedCollaborationChange(previous.draft, current.draft)) throw invalid();
          }
          const overlayId = patch.addedOverlay?.id ?? ("overlay_id" in input.patch ? input.patch.overlay_id : undefined);
          if (patch.changed.length) {
            const saved = await persistCollaborationDraftForActor(tx, authority, content.id, content.generation, row, previous, current,
              "content.draft.edited", { source: "mcp", connectionId: authority.connectionId, operationId: input.operation_id,
                screenId: screen.id, ...(overlayId ? { overlayId } : {}), fields: patch.changed });
            revision = saved.revision;
            if (patch.highlight) await recordHighlightSave(tx, authority, input, content.projectId, revision, patch.highlight);
            update = Y.encodeStateAsUpdate(doc, vector);
          }
          await assertOwner();
          return { state: patch.changed.length ? "committed" as const : "no-op" as const, result: {
            operation_id: input.operation_id, proposal_digest: identity.proposalDigest, content_id: content.id, screen_id: screen.id,
            ...(overlayId ? { overlay_id: overlayId } : {}), changed_fields: patch.changed,
            source: { kind: "draft", content_id: content.id, generation: content.generation, revision,
              draft_digest: extensionDigest(JSON.stringify(current.draft)) },
          } };
        } finally { doc.destroy(); }
      }, (result, policy) => authorizeMcpDemoEditResult(tx, authority, result, policy));
      await assertOwner();
      return { ...outcome, content: { revision }, update };
    }));
}
