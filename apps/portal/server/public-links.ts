import type { SQL, TransactionSQL } from 'bun';
import { validateAppearanceChoice } from '@ossie/shared';
import { ApiError } from './core';
import type { MediaStorage } from './media-storage';
import { publicScope } from './public-document-links';
import { storedDocumentLink } from './document-links';
import { storedDemoLink } from './demo-links';
import { readStoredDocumentPublication } from './document-publications';
import { readStoredDemoPublication } from './demo-publications';
import { assertDocumentLinkActive, documentLinkViewerMedia, documentLinkViewerHeaders as headers } from './document-link-viewer';
import { assertDemoLinkActive, demoLinkViewerMedia, type DemoLinkViewerScope } from './demo-link-viewer';

let admitted = 0;
const unavailable = () => new ApiError(404, 'This Link is unavailable.');
export function assertPublicLinkRequest(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'This Link request was interrupted.');
}

export async function publicDemoScope(tx: TransactionSQL, organizationSlug: string, projectSlug: string, linkSlug: string): Promise<DemoLinkViewerScope> {
  // This first read only finds identities to lock; it grants no access.
  const found = (await tx`SELECT l.id::text AS "linkId",l.content_id::text AS id,l.project_id::text AS "projectId",
    c.organization_id::text AS "organizationId",l.publication_id::text AS "publicationId"
    FROM demo_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE l.organization_slug=${organizationSlug} AND l.project_slug=${projectSlug} AND l.slug=${linkSlug} AND c.kind='demo'`)[0];
  if (!found) throw unavailable();
  const organization = (await tx`SELECT publication_theme,publication_font_pair FROM organizations WHERE id=${found.organizationId} FOR UPDATE`)[0];
  const appearance = organization && validateAppearanceChoice({ preset: organization.publication_theme, fontPair: organization.publication_font_pair });
  if (!appearance) throw unavailable();
  await tx`SELECT id FROM projects WHERE id=${found.projectId} FOR UPDATE`;
  await tx`SELECT id FROM contents WHERE id=${found.id} FOR UPDATE`;
  const locked = (await tx`SELECT id FROM demo_links WHERE id=${found.linkId} AND organization_slug=${organizationSlug}
    AND project_slug=${projectSlug} AND slug=${linkSlug} FOR UPDATE`)[0];
  if (!locked) throw unavailable();
  const scope = { ...found, theme: appearance.preset, fontPair: appearance.fontPair } as DemoLinkViewerScope;
  await assertDemoLinkActive(tx, scope);
  return scope;
}

/** One frozen path resolves one content kind. A damaged duplicate path denies
 * rather than disclosing whichever table happens to be queried first. */
export async function publicLinkKind(tx: TransactionSQL, organizationSlug: string, projectSlug: string, linkSlug: string) {
  const rows = await tx`SELECT 'document' AS kind FROM document_links
    WHERE organization_slug=${organizationSlug} AND project_slug=${projectSlug} AND slug=${linkSlug}
    UNION ALL SELECT 'demo' AS kind FROM demo_links
    WHERE organization_slug=${organizationSlug} AND project_slug=${projectSlug} AND slug=${linkSlug}`;
  if (rows.length !== 1) throw unavailable();
  return rows[0].kind as 'document' | 'demo';
}

export async function publicLinkRoutes(db: SQL, storage: MediaStorage, request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/public/links/')) return null;
  const route = /^\/api\/public\/links\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/media\/([0-7][0-9A-HJKMNP-TV-Z]{25})(?:\/(original|thumbnail))?)?$/.exec(url.pathname);
  const retry = url.searchParams.get('readerRetry');
  const validQuery = !url.search || !!route?.[5] && [...url.searchParams.keys()].length === 1
    && retry !== null && /^(0|[1-9][0-9]{0,8})$/.test(retry);
  if (!route || !validQuery || request.method !== 'GET' || route.slice(1, 4).some(slug => !slug || slug.length < 2 || slug.length > 63))
    return Response.json({ error: 'This Link is unavailable.' }, { status: 404, headers });
  if (admitted >= 128) return Response.json({ error: 'This Link could not be loaded. Try again.' }, { status: 503, headers });
  admitted++;
  try {
    return await db.begin(async tx => {
      assertPublicLinkRequest(request.signal);
      const kind = await publicLinkKind(tx, route[1]!, route[2]!, route[3]!);
      const scope = kind === 'demo' ? await publicDemoScope(tx, route[1]!, route[2]!, route[3]!)
        : await publicScope(tx, route[1]!, route[2]!, route[3]!);
      assertPublicLinkRequest(request.signal);
      if (kind === 'demo') {
        await storedDemoLink(tx, scope, scope.linkId);
        if (route[4]) {
          const response = await demoLinkViewerMedia(tx, storage, scope, route[4], route[5] as 'original' | 'thumbnail' ?? 'metadata');
          assertPublicLinkRequest(request.signal);
          return response;
        }
        const copy = await readStoredDemoPublication(tx, scope, scope.publicationId);
        await assertDemoLinkActive(tx, scope);
        assertPublicLinkRequest(request.signal);
        return Response.json({ kind, draft: copy.draft, publicationTheme: scope.theme, publicationFontPair: scope.fontPair }, { headers });
      }
      await storedDocumentLink(tx, scope, scope.linkId);
      if (route[4]) {
        if (!route[5]) throw unavailable();
        const response = await documentLinkViewerMedia(tx, storage, scope, route[4], route[5]);
        assertPublicLinkRequest(request.signal);
        return response;
      }
      const copy = await readStoredDocumentPublication(tx, scope, scope.publicationId);
      await assertDocumentLinkActive(tx, scope);
      assertPublicLinkRequest(request.signal);
      return Response.json({ kind, draft: copy.draft, publicationTheme: scope.theme, publicationFontPair: scope.fontPair }, { headers });
    });
  } catch (error) {
    const denied = error instanceof ApiError && [404, 409, 410, 422].includes(error.status);
    return Response.json({ error: denied ? 'This Link is unavailable.' : 'This Link could not be loaded. Try again.' },
      { status: denied ? 404 : 503, headers });
  } finally { admitted--; }
}
