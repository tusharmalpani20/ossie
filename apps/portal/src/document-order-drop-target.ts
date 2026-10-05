import { documentOrderGapForRow } from './document-order-gap';

export type DocumentOrderRect = { id: string; top: number; bottom: number };
export type DocumentOrderViewport = { left: number; right: number; top: number; bottom: number };
export type DocumentOrderDropTarget = { gap: number; rowId: string; edge: 'before' | 'after' };

/** Resolve a pointer against the unchanged, globally ordered rows. */
export function documentOrderDropTarget(
  ids: readonly string[], movingId: string, rows: readonly DocumentOrderRect[],
  viewport: DocumentOrderViewport, x: number, y: number,
): DocumentOrderDropTarget | null {
  if (x < viewport.left || x > viewport.right || y < viewport.top || y > viewport.bottom) return null;
  const visible = rows.filter(row => row.bottom > viewport.top && row.top < viewport.bottom);
  // Midpoints partition the viewport continuously, including padding between
  // rows. Pinned offscreen rows must not become artificial collection edges.
  const before = visible.find(row => y < (row.top + row.bottom) / 2);
  const row = before ?? visible.at(-1);
  if (!row) return null;
  const edge = before ? 'before' : 'after';
  const gap = documentOrderGapForRow(ids, movingId, row.id, edge);
  return gap === null ? null : { gap, rowId: row.id, edge };
}
