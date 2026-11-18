import type { TransactionSQL } from "bun";
import {
  canonicalDemoChapterMoveProposal, canonicalDemoScreenMoveProposal, demoChapterPlacement, demoScreenPlacement,
  documentBlockPlacement, documentSectionPlacement, type Draft,
} from "@ossie/shared";
import { ApiError } from "../core";
import { extensionDigest } from "../extension-protocol";

type Move = {
  userId: string; operationId: string; projectId: string; contentId: string; generation: number;
  revision: number; nodeId: string;
};

/** Keep native browser Undo from replaying stale placements after an MCP move. */
export async function recordMcpStructureMove(tx: TransactionSQL, move: Move, before: Draft, after: Draft) {
  const { userId, operationId, projectId, contentId, generation, revision, nodeId } = move;
  if (before.kind === "document" && after.kind === "document") {
    if (before.sections.some(section => section.id === nodeId)) {
      const source = documentSectionPlacement(before, nodeId), destination = documentSectionPlacement(after, nodeId);
      const digest = extensionDigest(JSON.stringify({ contentId, generation, move: { sectionId: nodeId, source, destination },
        expectedRevision: revision - 1, expectedMoveOperationId: null }));
      await tx`INSERT INTO document_section_move_operations
        (actor_id,operation_id,project_id,content_id,generation,section_id,proposal_digest,before_placement,after_placement,revision)
        VALUES (${userId},${operationId}::uuid,${projectId},${contentId},${generation},${nodeId},${digest},
          ${JSON.stringify(source)}::text::jsonb,${JSON.stringify(destination)}::text::jsonb,${revision})`;
    } else {
      const source = documentBlockPlacement(before, nodeId), destination = documentBlockPlacement(after, nodeId);
      const digest = extensionDigest(JSON.stringify({ contentId, generation, move: { blockId: nodeId, source, destination },
        expectedRevision: revision - 1, expectedMoveOperationId: null }));
      await tx`INSERT INTO document_move_operations
        (actor_id,operation_id,project_id,content_id,generation,block_id,proposal_digest,before_placement,after_placement,revision)
        VALUES (${userId},${operationId}::uuid,${projectId},${contentId},${generation},${nodeId},${digest},
          ${JSON.stringify(source)}::text::jsonb,${JSON.stringify(destination)}::text::jsonb,${revision})`;
    }
    return;
  }
  if (before.kind !== "demo" || after.kind !== "demo") throw new Error("Draft kind changed during a structure move.");
  const parameters = { contentId, generation, action: "move" as const, expectedRevision: revision - 1,
    sourceOperationId: null, expectedOperationId: null };
  const chapter = before.chapters.find(item => item.id === nodeId);
  if (chapter) {
    const from = demoChapterPlacement(before, nodeId), to = demoChapterPlacement(after, nodeId);
    const chapterDigest = extensionDigest(JSON.stringify(chapter));
    const digest = extensionDigest(canonicalDemoChapterMoveProposal({ ...parameters, chapterId: nodeId, from, to, chapterDigest }));
    await tx`INSERT INTO demo_chapter_move_operations
      (actor_id,operation_id,project_id,content_id,generation,chapter_id,action,from_placement,to_placement,
       chapter_digest,proposal_digest,revision,source_operation_id,initial_chapter)
      VALUES (${userId},${operationId}::uuid,${projectId},${contentId},${generation},${nodeId},'move',
        ${JSON.stringify(from)}::text::jsonb,${JSON.stringify(to)}::text::jsonb,${chapterDigest},${digest},
        ${revision},NULL,${JSON.stringify(chapter)}::text::jsonb)`;
    return;
  }
  const screen = before.chapters.flatMap(item => item.screens).find(item => item.id === nodeId);
  if (!screen) throw new Error("Screen moved without a saved source.");
  const from = demoScreenPlacement(before, nodeId), to = demoScreenPlacement(after, nodeId);
  const screenDigest = extensionDigest(JSON.stringify(screen));
  const digest = extensionDigest(canonicalDemoScreenMoveProposal({ ...parameters, screenId: nodeId, from, to, screenDigest }));
  const [anchor] = await tx`SELECT sequence::text AS sequence FROM demo_screen_watermarks
    WHERE content_id=${contentId} AND generation=${generation} AND screen_id=${nodeId} AND actor_id=${userId}`;
  if (!anchor) throw new ApiError(503, "This Screen move could not be recorded.");
  await tx`INSERT INTO demo_screen_move_operations
    (actor_id,operation_id,project_id,content_id,generation,screen_id,action,from_placement,to_placement,
     screen_digest,proposal_digest,revision,source_operation_id,initial_screen,causal_anchor)
    VALUES (${userId},${operationId}::uuid,${projectId},${contentId},${generation},${nodeId},'move',
      ${JSON.stringify(from)}::text::jsonb,${JSON.stringify(to)}::text::jsonb,${screenDigest},${digest},
      ${revision},NULL,${JSON.stringify(screen)}::text::jsonb,${anchor.sequence}::bigint)`;
}
