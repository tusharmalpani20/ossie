import type { SQL, TransactionSQL } from 'bun';
import { ApiError } from './core';
import { readStoredDocumentPublication } from './document-publications';
import { storedDocumentLink } from './document-links';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { readMediaFile, type MediaStorage } from './media-storage';
import { decodeMediaImage } from './media-image';
import { createHash } from 'node:crypto';

let admitted = 0;
const PUBLIC_PREVIEW_MAX_BYTES = 1024 * 1024; // Static 480×360 WebP previews fit below raw RGBA size.
const themes = ['ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current'];
const unavailable = () => new ApiError(404, 'This Link is unavailable.');
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
type PublicScope = { id: string; projectId: string; organizationId: string; linkId: string; publicationId: string; theme: string };
async function active(tx: TransactionSQL, scope: PublicScope) {
  const row = (await tx`SELECT l.id FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    JOIN projects p ON p.id=l.project_id AND p.organization_id=c.organization_id
    WHERE l.id=${scope.linkId} AND l.content_id=${scope.id} AND l.project_id=${scope.projectId}
      AND p.organization_id=${scope.organizationId} AND p.deleted_at IS NULL AND c.deleted_at IS NULL
      AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())`)[0];
  if (!row) throw unavailable();
}
async function publicScope(tx: TransactionSQL, organizationSlug: string, projectSlug: string, linkSlug: string): Promise<PublicScope> {
  // The lookup identifies locks only. Access is rechecked after every lock wait.
  const found = (await tx`SELECT l.id::text AS "linkId",l.content_id::text AS id,l.project_id::text AS "projectId",
    c.organization_id::text AS "organizationId",l.publication_id::text AS "publicationId"
    FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE l.organization_slug=${organizationSlug} AND l.project_slug=${projectSlug} AND l.slug=${linkSlug}`)[0];
  if (!found) throw unavailable();
  const organization = (await tx`SELECT publication_theme FROM organizations WHERE id=${found.organizationId} FOR UPDATE`)[0];
  if (!organization || !themes.includes(organization.publication_theme)) throw unavailable();
  await tx`SELECT id FROM projects WHERE id=${found.projectId} FOR UPDATE`;
  await tx`SELECT id FROM contents WHERE id=${found.id} FOR UPDATE`;
  const locked = (await tx`SELECT id FROM document_links WHERE id=${found.linkId} AND organization_slug=${organizationSlug}
    AND project_slug=${projectSlug} AND slug=${linkSlug} FOR UPDATE`)[0];
  if (!locked) throw unavailable();
  const scope = { ...found, theme: organization.publication_theme } as PublicScope;
  await active(tx, scope);
  return scope;
}
async function media(tx: TransactionSQL, storage: MediaStorage, scope: PublicScope, assetId: string, variant: string) {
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
  await active(tx, scope);
  return new Response(bytes, { headers: { ...headers, 'Content-Type': variant === 'original' ? asset.mimeType : 'image/webp',
    'Content-Disposition': `inline; filename="${variant === 'original' ? 'image' : 'preview.webp'}"` } });
}
export async function publicDocumentLinkRoutes(db: SQL, storage: MediaStorage, request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/public/documents/')) return null;
  const route = /^\/api\/public\/documents\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/media\/([0-9A-HJKMNP-TV-Z]{26})\/(original|thumbnail))?$/.exec(url.pathname);
  const retry = url.searchParams.get('readerRetry');
  const validQuery = !url.search || !!route?.[4] && [...url.searchParams.keys()].length === 1
    && retry !== null && /^(0|[1-9][0-9]{0,8})$/.test(retry);
  if (!route || !validQuery || request.method !== 'GET' || route.slice(1, 4).some(slug => !slug || slug.length < 2 || slug.length > 63))
    return Response.json({ error: 'This Link is unavailable.' }, { status: 404, headers });
  if (admitted >= 128) return Response.json({ error: 'This Link could not be loaded. Try again.' }, { status: 503, headers });
  admitted++;
  try {
    return await db.begin(async tx => {
      const scope = await publicScope(tx, route[1]!, route[2]!, route[3]!);
      await storedDocumentLink(tx, scope, scope.linkId);
      if (route[4]) return media(tx, storage, scope, route[4], route[5]!);
      const copy = await readStoredDocumentPublication(tx, scope, scope.publicationId);
      await active(tx, scope);
      return Response.json({ draft: copy.draft, publicationTheme: scope.theme }, { headers });
    });
  } catch (error) {
    // Never return private Publication/asset errors or differing lifecycle reasons.
    const denied = error instanceof ApiError && [404, 409, 410, 422].includes(error.status);
    return Response.json({ error: denied ? 'This Link is unavailable.' : 'This Link could not be loaded. Try again.' },
      { status: denied ? 404 : 503, headers });
  } finally { admitted--; }
}
