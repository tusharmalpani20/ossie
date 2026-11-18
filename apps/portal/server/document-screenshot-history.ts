import type { TransactionSQL } from "bun";
/** One Step-scoped ordering guard across effective screenshot mutations and inverses. */
export async function latestScreenshotOperation(tx: TransactionSQL, id: string, generation: number, stepId: string): Promise<{
    actorId: string;
    operationId: string;
} | undefined> {
    const latest = (await tx `SELECT actor_id::text AS "actorId",operation_id::text AS "operationId",revision FROM (
 SELECT actor_id,operation_id,revision FROM document_annotation_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId} AND changed IS TRUE
 UNION ALL SELECT actor_id,operation_id,revision FROM document_redaction_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_replacement_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_removal_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_attachment_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_annotation_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_replacement_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_removal_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_attachment_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 UNION ALL SELECT actor_id,operation_id,revision FROM document_redaction_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 ) actions ORDER BY revision DESC LIMIT 1`)[0];
    if (!latest) return;
    // MCP shares saved History and screenshot causality, but does not create a
    // browser Undo receipt. Its edit can restore identical values before an old inverse arrives.
    const [later] = await tx`SELECT 1 FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id
      WHERE h.content_id=${id} AND h.generation=${generation} AND h.revision>${latest.revision}
        AND a.summary#>>'{changes,stepId}'=${stepId}
        AND a.operation IN ('content.draft.annotations_saved','content.draft.redacted',
          'content.draft.screenshot-replaced','content.draft.screenshot-removed','content.draft.screenshot-attached')
      LIMIT 1`;
    if (!later) return { actorId: latest.actorId, operationId: latest.operationId };
}
