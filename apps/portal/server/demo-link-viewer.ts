import type { TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import { ApiError } from './core';
import { readStoredDemoPublication } from './demo-publications';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { decodeMediaImage } from './media-image';
import { readMediaFile, type MediaStorage } from './media-storage';
import { documentLinkViewerHeaders, type DocumentLinkViewerScope } from './document-link-viewer';

export type DemoLinkViewerScope = DocumentLinkViewerScope;
const unavailable = () => new ApiError(404, 'This Link is unavailable.');

/** Callers hold Organization, Project, Content and Link locks. */
export async function assertDemoLinkActive(tx: TransactionSQL, scope: DemoLinkViewerScope) {
  const row = (await tx`SELECT l.id FROM demo_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    JOIN projects p ON p.id=l.project_id AND p.organization_id=c.organization_id
    WHERE l.id=${scope.linkId} AND l.content_id=${scope.id} AND l.project_id=${scope.projectId}
      AND l.publication_id=${scope.publicationId} AND c.kind='demo'
      AND p.organization_id=${scope.organizationId} AND p.deleted_at IS NULL AND c.deleted_at IS NULL
      AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())`)[0];
  if (!row) throw unavailable();
}

/** Reduced image metadata lets anonymous playback choose a static GIF thumbnail
 * without making an authenticated Project Media Library request. */
export async function demoLinkViewerMedia(tx: TransactionSQL, storage: MediaStorage, scope: DemoLinkViewerScope,
  assetId: string, variant: 'original' | 'thumbnail' | 'metadata') {
  const copy = await readStoredDemoPublication(tx, scope, scope.publicationId);
  const screens = copy.draft.chapters.flatMap(chapter => chapter.screens).filter(screen => !('cardKind' in screen) && screen.assetId === assetId);
  if (!screens.length) throw unavailable();
  const claim = (await tx`SELECT asset_id FROM media_references WHERE project_id=${scope.projectId} AND asset_id=${assetId}
    AND reference_kind='publication' AND reference_id=${scope.publicationId}`)[0];
  if (!claim) throw unavailable();
  const asset = await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId);
  if (screens.some(screen => 'cardKind' in screen || screen.width !== asset.width || screen.height !== asset.height)) throw unavailable();
  if (variant === 'metadata') {
    await assertDemoLinkActive(tx, scope);
    return Response.json({ asset: { id: assetId, mimeType: asset.mimeType, width: asset.width, height: asset.height } },
      { headers: documentLinkViewerHeaders });
  }
  const row = (await tx`SELECT original_key,thumbnail_key,byte_size::float8 AS size,sha256
    FROM media_assets WHERE project_id=${scope.projectId} AND id=${assetId}`)[0];
  const bytes = await readMediaFile(storage, variant === 'original' ? row.original_key : row.thumbnail_key,
    variant === 'original' ? row.size : 1024 * 1024);
  if (variant === 'original') {
    if (bytes.byteLength !== row.size || createHash('sha256').update(bytes).digest('hex') !== row.sha256.toLowerCase())
      throw unavailable();
  } else {
    const preview = await decodeMediaImage(bytes, 'image/webp', 'preview.webp');
    if (preview.width > 480 || preview.height > 360) throw unavailable();
  }
  await assertDemoLinkActive(tx, scope);
  return new Response(bytes, { headers: { ...documentLinkViewerHeaders,
    'Content-Type': variant === 'original' ? asset.mimeType : 'image/webp',
    'Content-Disposition': `inline; filename="${variant === 'original' ? 'image' : 'preview.webp'}"` } });
}
