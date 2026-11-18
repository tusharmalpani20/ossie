import type { TransactionSQL } from 'bun';

/** MCP shares saved History, but its edits are not browser-owned Undo entries. */
export async function hasLaterUnrecordedDemoScreenshotEdit(
    tx: TransactionSQL, contentId: string, generation: number, screenId: string, revision: number,
) {
    const [later] = await tx`SELECT 1 FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id
      WHERE h.content_id=${contentId} AND h.generation=${generation} AND h.revision>${revision}
        AND a.summary#>>'{changes,screenId}'=${screenId}
        AND ((a.operation='content.draft.demo_screen_crop_saved' AND NOT EXISTS (
          SELECT 1 FROM demo_screen_crop_operations n
          WHERE n.content_id=h.content_id AND n.generation=h.generation AND n.screen_id=${screenId} AND n.revision=h.revision
        )) OR (a.operation='content.draft.demo_screen_replaced' AND NOT EXISTS (
          SELECT 1 FROM demo_screen_replacement_operations n
          WHERE n.content_id=h.content_id AND n.generation=h.generation AND n.screen_id=${screenId} AND n.revision=h.revision
        )))
      LIMIT 1`;
    return !!later;
}
