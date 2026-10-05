/** Convert an edge in the unchanged displayed order to a gap with the moving unit excluded. */
export function documentOrderGapForRow(ids: readonly string[], movingId: string, targetId: string, edge: 'before' | 'after'): number | null {
  if (new Set(ids).size !== ids.length) return null;
  const moving = ids.indexOf(movingId), target = ids.indexOf(targetId);
  if (moving < 0 || target < 0) return null;
  if (moving === target) return moving;
  return target - (moving < target ? 1 : 0) + (edge === 'after' ? 1 : 0);
}
