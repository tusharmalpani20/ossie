import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { draftBodyToMarkdown, editDraftLabel, getDocumentBody, type DocumentBlock } from "@ossie/shared";
import type { createCollaboration } from "../collaboration";
import { collaborationScratch, persistCollaborationDraftForActor, type LockedCollaborationDraft } from "../collaboration-store";
import { assertRawDraftRecords } from "../collaboration-records";
import { supportedCollaborationChange } from "../collaboration-differences";
import { ApiError } from "../core";
import { extensionDigest } from "../extension-protocol";
import { withMcpAuthority } from "./access-credentials";
import type { LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { digestMcpEditTarget } from "./edit-guards";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";

type Input = ToolInput<"update_document_block">;
type Rooms = Pick<Awaited<ReturnType<typeof createCollaboration>>, "mutateMcpSavedDraft">;
const invalid = () => new ApiError(422, "This Document block edit is invalid.");
const stale = () => new ApiError(409, "This saved Document changed. Fetch its current edit guards before editing.");

function splitSurrogate(text: string, index: number) {
  return index > 0 && index < text.length && /[\uD800-\uDBFF]/.test(text[index - 1]!) && /[\uDC00-\uDFFF]/.test(text[index]!);
}

/** Retain the fragment and existing Markdown text identities, including adjacent peer text nodes. */
function editBody(doc: Y.Doc, blockId: string, before: string, value: string) {
  if (before === value) return false;
  const body = getDocumentBody(doc, blockId);
  let markdown = body.get(0);
  if (body.length !== 1 || !(markdown instanceof Y.XmlElement) || markdown.nodeName !== "markdown") {
    markdown = new Y.XmlElement("markdown");
    body.delete(0, body.length);
    body.insert(0, [markdown]);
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
    const length = child.length;
    const from = Math.max(0, start - offset), to = Math.min(length, endBefore - offset);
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

function patchBlock(doc: Y.Doc, block: DocumentBlock, patch: Input["patch"]) {
  if (block.type !== patch.type) throw invalid();
  const changed: string[] = [];
  const origin = {};
  doc.transact(() => {
    if ((patch.type === "step" || patch.type === "header") && patch.title !== undefined &&
        editDraftLabel(doc, { type: patch.type, id: block.id, field: "title" }, patch.title, origin)) changed.push("title");
    if (patch.type === "step" && patch.alt_text !== undefined) {
      if (block.type !== "step" || !block.assetId || block.decorative) throw invalid();
      if (editDraftLabel(doc, { type: "step", id: block.id, field: "altText" }, patch.alt_text, origin)) changed.push("alt_text");
    }
    if ("body" in patch && patch.body !== undefined) {
      if (!("body" in block)) throw invalid();
      if (editBody(doc, block.id, draftBodyToMarkdown(block.body), patch.body)) changed.push("body");
    }
  }, origin);
  return changed;
}

/** Receipt locators are returned only while the same content remains editable through the approved policy. */
export async function authorizeMcpDocumentEditResult(
  tx: TransactionSQL, authority: LockedMcpAuthority, result: Record<string, unknown>, policy: ConnectionPolicy,
) {
  if (typeof result.content_id !== "string") throw new ApiError(503, "This saved edit outcome is unavailable.");
  const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
  const content = await lockMcpContent(tx, restricted, "update_document_block", result.content_id, ["draft:write"]);
  if (content.kind !== "document") throw new ApiError(404, "This edit outcome is unavailable.");
  return result;
}

/** Take the leased room turn before account/tenant locks, then fan out only the committed native update. */
export async function mcpUpdateDocumentBlock(
  db: SQL, rooms: Rooms, credential: Parameters<typeof withMcpAuthority>[1], value: Input, signal: AbortSignal,
) {
  const parsed = toolInputs.update_document_block.safeParse(value);
  if (!parsed.success) throw invalid();
  const input = parsed.data;
  return rooms.mutateMcpSavedDraft(input.content_id, input.generation, signal, (roomRevision, assertOwner) =>
    withMcpAuthority(db, credential, async (tx, authority) => {
      const content = await lockMcpContent(tx, authority, "update_document_block", input.content_id, ["draft:write"]);
      if (content.kind !== "document") throw new ApiError(404, "This Document is unavailable.");
      let update: Uint8Array | null = null;
      let revision = content.revision;
      const identity = { operationId: input.operation_id, tool: "update_document_block" as const,
        proposalDigest: mcpProposalDigest({ tool: "update_document_block", arguments: input }), target: { content_id: content.id } };
      const outcome = await commitMcpOperation(tx, authority, identity, async () => {
        const [draft] = await tx`SELECT encoded_state,schema_version,generation AS draft_generation,revision AS draft_revision
          FROM content_drafts WHERE content_id=${content.id} AND project_id=${content.projectId} FOR UPDATE`;
        if (!draft || draft.schema_version !== 1 || draft.draft_generation !== content.generation || draft.draft_revision !== content.revision) {
          throw new ApiError(503, "This saved Document could not be checked.");
        }
        if (input.generation !== content.generation || input.revision !== content.revision ||
            roomRevision !== null && roomRevision !== content.revision) throw stale();
        const row: LockedCollaborationDraft = { ...draft, kind: content.kind, generation: content.generation,
          revision: content.revision, organization_id: content.organizationId, project_id: content.projectId };
        const previous = collaborationScratch(new Uint8Array(draft.encoded_state));
        if (previous.draft.kind !== "document" || extensionDigest(JSON.stringify(previous.draft)) !== input.draft_digest) throw stale();
        const block = previous.draft.sections.flatMap(section => section.blocks).find(block => block.id === input.block_id);
        if (!block) throw new ApiError(404, "This Document block is unavailable.");
        if (digestMcpEditTarget(block) !== input.target_digest) throw stale();
        const doc = new Y.Doc();
        try {
          Y.applyUpdate(doc, previous.state);
          const vector = Y.encodeStateVector(doc);
          let changedFields: string[];
          try { changedFields = patchBlock(doc, block, input.patch); }
          catch (error) { if (error instanceof ApiError) throw error; throw invalid(); }
          const current = collaborationScratch(Y.encodeStateAsUpdate(doc));
          assertRawDraftRecords(previous, current);
          if (!supportedCollaborationChange(previous.draft, current.draft)) throw invalid();
          if (changedFields.length) {
            const saved = await persistCollaborationDraftForActor(tx, authority, content.id, content.generation, row, previous, current,
              "content.draft.edited", { source: "mcp", connectionId: authority.connectionId, operationId: input.operation_id,
                blockId: block.id, fields: changedFields });
            revision = saved.revision;
            update = Y.encodeStateAsUpdate(doc, vector);
          }
          await assertOwner();
          return { state: changedFields.length ? "committed" as const : "no-op" as const, result: {
            operation_id: input.operation_id, proposal_digest: identity.proposalDigest, content_id: content.id, block_id: block.id,
            changed_fields: changedFields, source: { kind: "draft", content_id: content.id, generation: content.generation,
              revision, draft_digest: extensionDigest(JSON.stringify(current.draft)) },
          } };
        } finally { doc.destroy(); }
      }, (result, policy) => authorizeMcpDocumentEditResult(tx, authority, result, policy));
      await assertOwner();
      return { ...outcome, content: { revision }, update };
    }));
}
