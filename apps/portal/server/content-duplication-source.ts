import type { Draft } from '@ossie/shared';
import { ApiError } from './core';
import { collaborationScratch, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';

/** Read the authoritative saved state, including validation of retained hidden records. */
export function duplicateSource(row: LockedCollaborationDraft, sourceContentId: string) {
  const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
  if (row.schema_version !== 1 || draft.kind !== row.kind || row.generation !== row.draft_generation || row.revision !== row.draft_revision)
    throw new ApiError(409, 'Review the current saved Draft before duplicating it.');
  const ctas = draft.kind === 'demo' ? draft.chapters.reduce((n, chapter) => n + chapter.screens.reduce((m, screen) => m + screen.overlays.filter(overlay => overlay.type === 'cta').length, 0), 0) : 0;
  const highlights = draft.kind === 'demo' ? draft.chapters.reduce((n, chapter) => n + chapter.screens.reduce((m, screen) => m + screen.overlays.filter(overlay => overlay.type === 'highlight').length, 0), 0) : 0;
  const counts = draft.kind === 'document'
    ? { sections: draft.sections.length, blocks: draft.sections.reduce((n, section) => n + section.blocks.length, 0), steps: draft.sections.reduce((n, section) => n + section.blocks.filter(block => block.type === 'step').length, 0) }
    : { chapters: draft.chapters.length, screens: draft.chapters.reduce((n, chapter) => n + chapter.screens.length, 0), guides: draft.chapters.reduce((n, chapter) => n + chapter.screens.reduce((m, screen) => m + screen.overlays.filter(overlay => overlay.type === 'guide').length, 0), 0), ...(ctas ? {ctas} : {}), ...(highlights ? {highlights} : {}) };
  return { draft, review: { projectId: row.project_id, sourceContentId, kind: draft.kind,
    generation: row.generation, revision: row.revision, sourceDigest: extensionDigest(JSON.stringify(draft)), sourceTitle: draft.title,
    counts, mediaCount: duplicateMedia(draft).length } };
}

/** Only visible copied originals need verification/protection; hidden history stays with its source. */
export function duplicateMedia(draft: Draft) {
  const assets = new Map<string, { id: string; gif: boolean; dimensions: { width: number; height: number }[] }>();
  const add = (id: string, gif: boolean, dimensions?: { width: number; height: number }) => {
    const asset = assets.get(id) ?? { id, gif: false, dimensions: [] };
    asset.gif ||= gif;
    if (dimensions) asset.dimensions.push(dimensions);
    assets.set(id, asset);
  };
  if (draft.cover) add(draft.cover.assetId, false);
  if (draft.kind === 'document') for (const section of draft.sections) for (const block of section.blocks) {
    if (block.type === 'step' && block.assetId !== null) add(block.assetId, false);
    if (block.type === 'gif') add(block.assetId, true);
  }
  else for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    if ('cardKind' in screen) continue;
    add(screen.assetId, false, { width: screen.width, height: screen.height });
  }
  return [...assets.values()].sort((a, b) => a.id.localeCompare(b.id));
}
