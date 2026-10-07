import type { collaborationScratch } from './collaboration-store';

/** Name each retained original once, preserving all visible/hidden recovery locations. */
export function documentRestoreMediaLocations(snapshot: ReturnType<typeof collaborationScratch>) {
  const requested = snapshot.draft;
  if (requested.kind !== 'document') throw new Error('Expected Document snapshot');
  const titles = new Map<string, string[]>();
  if (requested.cover) titles.set(requested.cover.assetId, ['Document cover']);
  for (const record of snapshot.steps) {
    if (record.step.assetId === null) continue;
    titles.set(record.step.assetId, [...(titles.get(record.step.assetId) ?? []), record.step.title]);
  }
  const gifAssets = new Set(snapshot.gifs.map(record => record.gif.assetId));
  for (const record of snapshot.gifs) {
    const section = requested.sections.find(section => section.blocks.some(block => block.id === record.id));
    const label = section ? `GIF in ${section.title}` : 'Retained GIF';
    titles.set(record.gif.assetId, [...(titles.get(record.gif.assetId) ?? []), label]);
  }
  return {titles, gifAssets};
}
