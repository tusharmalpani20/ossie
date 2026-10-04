import type { TransactionSQL } from 'bun';
import { ApiError } from './core';
import { readStoredDocumentPublication } from './document-publications';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { readMediaFile, type MediaStorage } from './media-storage';
import { decodeMediaImage } from './media-image';
import { createHash } from 'node:crypto';
import { appearancePresetIds, type AppearanceFontPairId } from '@ossie/shared';

const PUBLIC_PREVIEW_MAX_BYTES = 1024 * 1024; // Static 480×360 WebP previews fit below raw RGBA size.
export const documentLinkViewerThemes = appearancePresetIds;
const unavailable = () => new ApiError(404, 'This Link is unavailable.');
export const documentLinkViewerHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export type DocumentLinkViewerScope = { id: string; projectId: string; organizationId: string; linkId: string; publicationId: string; theme: string; fontPair: AppearanceFontPairId };
// Callers hold the Organization, Project, Content and Link locks, and establish
// either anonymous active-Link access or fresh authenticated Project read access.
export async function assertDocumentLinkActive(tx: TransactionSQL, scope: DocumentLinkViewerScope) {
  const row = (await tx`SELECT l.id FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    JOIN projects p ON p.id=l.project_id AND p.organization_id=c.organization_id
    WHERE l.id=${scope.linkId} AND l.content_id=${scope.id} AND l.project_id=${scope.projectId}
      AND p.organization_id=${scope.organizationId} AND p.deleted_at IS NULL AND c.deleted_at IS NULL
      AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())`)[0];
  if (!row) throw unavailable();
}
export async function documentLinkViewerMedia(tx: TransactionSQL, storage: MediaStorage, scope: DocumentLinkViewerScope, assetId: string, variant: string) {
  const claim = (await tx`SELECT asset_id FROM media_references WHERE project_id=${scope.projectId} AND asset_id=${assetId}
    AND reference_kind='publication' AND reference_id=${scope.publicationId}`)[0];
  if (!claim) throw unavailable();
  const asset = await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId);
  const row = (await tx`SELECT original_key,thumbnail_key,byte_size::float8 AS size,sha256
    FROM media_assets WHERE project_id=${scope.projectId} AND id=${assetId}`)[0];
  const bytes = await readMediaFile(storage, variant === 'original' ? row.original_key : row.thumbnail_key,
    variant === 'original' ? row.size : PUBLIC_PREVIEW_MAX_BYTES);
  if (variant === 'original') {
    if (bytes.byteLength !== row.size || createHash('sha256').update(bytes).digest('hex') !== row.sha256.toLowerCase()) throw Error('Invalid retained original');
  } else {
    const preview = await decodeMediaImage(bytes, 'image/webp', 'preview.webp');
    if (preview.width > 480 || preview.height > 360) throw Error('Invalid retained preview');
  }
  // GIF blocks must remain GIFs even if a damaged row claims an allowed other MIME.
  const { draft } = await readStoredDocumentPublication(tx, scope, scope.publicationId);
  if (draft.sections.some(section => section.blocks.some(block => block.type === 'gif' && block.assetId === assetId))
    && asset.mimeType !== 'image/gif') throw Error('Invalid GIF original');
  await assertDocumentLinkActive(tx, scope);
  return new Response(bytes, { headers: { ...documentLinkViewerHeaders, 'Content-Type': variant === 'original' ? asset.mimeType : 'image/webp',
    'Content-Disposition': `inline; filename="${variant === 'original' ? 'image' : 'preview.webp'}"` } });
}
