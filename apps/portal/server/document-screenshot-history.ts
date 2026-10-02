import type { TransactionSQL } from "bun";
/** One Step-scoped ordering guard across effective screenshot mutations and inverses. */
export async function latestScreenshotOperation(tx: TransactionSQL, id: string, generation: number, stepId: string): Promise<{
    actorId: string;
    operationId: string;
} | undefined> {
    return (await tx `SELECT actor_id::text AS "actorId",operation_id::text AS "operationId" FROM (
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
 ) actions ORDER BY revision DESC LIMIT 1`)[0] as {
        actorId: string;
        operationId: string;
    } | undefined;
}
