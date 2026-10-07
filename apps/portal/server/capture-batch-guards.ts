import type { TransactionSQL } from 'bun';
import type { CaptureBatchSource } from '@ossie/shared';
import { ApiError } from './core';
import { foreignContainingSectionEffect } from './document-section-effects';

export const captureBatchConflict = () => new ApiError(409, 'This capture batch or its position changed. Keep it or explicitly Skip this history action.');
/** Original anchors never advance when the inserting author removes/restores. */
export async function assertCaptureBatchPeers(tx: TransactionSQL, batch: CaptureBatchSource) {
  for (const anchor of batch.anchors) {
    if (batch.kind === 'document') {
      const screenshotAnchor = batch.anchors.find(a => a.id === anchor.id)!.screenshotSequence;
      if (await foreignContainingSectionEffect(tx, batch.contentId, batch.generation, anchor.id, batch.actorId, batch.revision)
        || (await tx`SELECT id FROM document_section_operations WHERE content_id=${batch.contentId} AND generation=${batch.generation}
          AND section_id=${batch.placement.sectionId} AND actor_id<>${batch.actorId} AND revision>${batch.revision} LIMIT 1`)[0]
        || (await tx`SELECT id FROM document_step_watermarks WHERE content_id=${batch.contentId} AND generation=${batch.generation}
          AND step_id=${anchor.id} AND actor_id<>${batch.actorId} AND sequence>${anchor.sequence}::bigint LIMIT 1`)[0]
        || (await tx`SELECT id FROM document_screenshot_watermarks WHERE content_id=${batch.contentId} AND generation=${batch.generation}
          AND step_id=${anchor.id} AND actor_id<>${batch.actorId} AND sequence>${screenshotAnchor}::bigint LIMIT 1`)[0]
        || (await tx`SELECT id FROM document_move_operations WHERE content_id=${batch.contentId} AND generation=${batch.generation}
          AND block_id=${anchor.id} AND actor_id<>${batch.actorId} AND revision>${batch.revision}
          UNION ALL SELECT id FROM document_step_operations WHERE content_id=${batch.contentId} AND generation=${batch.generation}
          AND step_id=${anchor.id} AND actor_id<>${batch.actorId} AND revision>${batch.revision} LIMIT 1`)[0]) throw captureBatchConflict();
    } else if ((await tx`SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${batch.contentId} AND generation=${batch.generation}
      AND screen_id=${anchor.id} AND actor_id<>${batch.actorId} AND sequence>${anchor.sequence}::bigint LIMIT 1`)[0]
      || (await tx`SELECT id FROM demo_screen_operations WHERE content_id=${batch.contentId} AND generation=${batch.generation}
        AND screen_id=${anchor.id} AND actor_id<>${batch.actorId} AND revision>${batch.revision}
        UNION ALL SELECT id FROM demo_screen_move_operations WHERE content_id=${batch.contentId} AND generation=${batch.generation}
        AND screen_id=${anchor.id} AND actor_id<>${batch.actorId} AND revision>${batch.revision} LIMIT 1`)[0]) throw captureBatchConflict();
  }
}
