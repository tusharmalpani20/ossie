import type { SQL, TransactionSQL } from 'bun';
import { ApiError } from './core';
import { readStoredDocumentPublication } from './document-publications';
import { storedDocumentLink } from './document-links';
import type { MediaStorage } from './media-storage';
import { publicLinkPath, validateAppearanceChoice } from '@ossie/shared';
import { assertDocumentLinkActive, documentLinkViewerMedia, documentLinkViewerHeaders as headers, type DocumentLinkViewerScope as PublicScope } from './document-link-viewer';

let admitted = 0;
const unavailable = () => new ApiError(404, 'This Link is unavailable.');
export async function publicScope(tx: TransactionSQL, organizationSlug: string, projectSlug: string, linkSlug: string): Promise<PublicScope> {
  // The lookup identifies locks only. Access is rechecked after every lock wait.
  const found = (await tx`SELECT l.id::text AS "linkId",l.content_id::text AS id,l.project_id::text AS "projectId",
    c.organization_id::text AS "organizationId",l.publication_id::text AS "publicationId"
    FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE l.organization_slug=${organizationSlug} AND l.project_slug=${projectSlug} AND l.slug=${linkSlug}`)[0];
  if (!found) throw unavailable();
  const organization = (await tx`SELECT publication_theme,publication_font_pair FROM organizations WHERE id=${found.organizationId} FOR UPDATE`)[0];
  const appearance = organization && validateAppearanceChoice({ preset: organization.publication_theme, fontPair: organization.publication_font_pair });
  if (!appearance) throw unavailable();
  await tx`SELECT id FROM projects WHERE id=${found.projectId} FOR UPDATE`;
  await tx`SELECT id FROM contents WHERE id=${found.id} FOR UPDATE`;
  const locked = (await tx`SELECT id FROM document_links WHERE id=${found.linkId} AND organization_slug=${organizationSlug}
    AND project_slug=${projectSlug} AND slug=${linkSlug} FOR UPDATE`)[0];
  if (!locked) throw unavailable();
  const scope = { ...found, theme: appearance.preset, fontPair: appearance.fontPair } as PublicScope;
  await assertDocumentLinkActive(tx, scope);
  return scope;
}
export async function publicDocumentLinkRoutes(db: SQL, storage: MediaStorage, request: Request, configuredOrigin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/public/documents/')) return null;
  const route = /^\/api\/public\/documents\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/media\/([0-9A-HJKMNP-TV-Z]{26})\/(original|thumbnail)|\/(share-url))?$/.exec(url.pathname);
  const retry = url.searchParams.get('readerRetry');
  const validQuery = !url.search || !!route?.[4] && [...url.searchParams.keys()].length === 1
    && retry !== null && /^(0|[1-9][0-9]{0,8})$/.test(retry);
  if (!route || !validQuery || request.method !== 'GET' || route.slice(1, 4).some(slug => !slug || slug.length < 2 || slug.length > 63))
    return Response.json({ error: 'This Link is unavailable.' }, { status: 404, headers });
  if (admitted >= 128) return Response.json({ error: 'This Link could not be loaded. Try again.' }, { status: 503, headers });
  admitted++;
  try {
    return await db.begin(async tx => {
      if (route[6] && request.signal.aborted) throw unavailable();
      const scope = await publicScope(tx, route[1]!, route[2]!, route[3]!);
      const link = await storedDocumentLink(tx, scope, scope.linkId);
      if (route[4]) return documentLinkViewerMedia(tx, storage, scope, route[4], route[5]!);
      const copy = await readStoredDocumentPublication(tx, scope, scope.publicationId);
      await assertDocumentLinkActive(tx, scope);
      if (route[6]) {
        if (request.signal.aborted) throw unavailable();
        // Copy the stored public path; parent renames and later Drafts do not repoint it.
        return Response.json({ url: new URL(publicLinkPath(link.path), configuredOrigin ?? url.origin).href }, { headers });
      }
      return Response.json({ draft: copy.draft, publicationTheme: scope.theme, publicationFontPair: scope.fontPair }, { headers });
    });
  } catch (error) {
    // Never return private Publication/asset errors or differing lifecycle reasons.
    const denied = error instanceof ApiError && [404, 409, 410, 422].includes(error.status);
    return Response.json({ error: denied ? 'This Link is unavailable.' : 'This Link could not be loaded. Try again.' },
      { status: denied ? 404 : 503, headers });
  } finally { admitted--; }
}
