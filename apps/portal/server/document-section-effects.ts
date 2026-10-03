import type { TransactionSQL } from 'bun';
/** A parent lifecycle is a foreign effect on every child in its immutable unit.
 * Inverse rows join their actor-owned original snapshot; no synthetic child
 * receipts are written and independent hidden children are excluded.
 */
export async function foreignContainingSectionEffect(tx: TransactionSQL, contentId: string, generation: number, blockId: string, actorId: string, revision: number) {
    return !!(await tx `SELECT operation.id FROM document_section_operations operation
    LEFT JOIN document_section_operations source ON source.actor_id=operation.actor_id AND source.operation_id=operation.source_operation_id
    WHERE operation.content_id=${contentId} AND operation.generation=${generation} AND operation.actor_id<>${actorId}
      AND operation.revision>${revision} AND operation.protocol='modern'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(operation.initial_section,source.initial_section)->'blocks') child WHERE child->>'id'=${blockId}) LIMIT 1`)[0];
}
