import type { SQL, TransactionSQL } from 'bun';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { storedDocumentLink } from './document-links';
import { readStoredDocumentPublication } from './document-publications';
import type { MediaStorage } from './media-storage';
import { validateAppearanceChoice } from '@ossie/shared';
import { assertDocumentLinkActive, documentLinkViewerMedia, documentLinkViewerHeaders as headers,
  type DocumentLinkViewerScope } from './document-link-viewer';

let admitted = 0;
const unavailable = () => new ApiError(404, 'This Link is unavailable.');
async function previewScope(tx: TransactionSQL, auth: Session, id: string, linkId: string): Promise<DocumentLinkViewerScope> {
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
  const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
  if (!target) throw unavailable();
  // Match the private read boundary, including Organization-before-Project locks.
  const project = await projectAccess(tx, auth, target.project_id);
  const content = (await tx`SELECT id::text,project_id::text AS "projectId",organization_id::text AS "organizationId"
    FROM contents WHERE id=${id} AND project_id=${project.id} AND kind='document' AND deleted_at IS NULL FOR UPDATE`)[0];
  if (!content || content.organizationId !== project.organizationId) throw unavailable();
  const organization = (await tx`SELECT publication_theme,publication_font_pair FROM organizations WHERE id=${content.organizationId}`)[0];
  const appearance = organization && validateAppearanceChoice({ preset: organization.publication_theme, fontPair: organization.publication_font_pair });
  if (!appearance) throw unavailable();
  const link = await storedDocumentLink(tx, { id, projectId: content.projectId }, linkId);
  const scope = { ...content, linkId, publicationId: link.publicationId, theme: appearance.preset, fontPair: appearance.fontPair } as DocumentLinkViewerScope;
  await assertDocumentLinkActive(tx, scope);
  return scope;
}
export async function documentLinkPreviewRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url);
  if (!/^\/api\/contents\/[^/]+\/links\/[^/]+\/preview(?:\/|$)/.test(url.pathname)) return null;
  const route = /^\/api\/contents\/([0-9A-HJKMNP-TV-Z]{26})\/links\/([0-9A-HJKMNP-TV-Z]{26})\/preview(?:\/media\/([0-9A-HJKMNP-TV-Z]{26})\/(original|thumbnail))?$/.exec(url.pathname);
  const retry = url.searchParams.get('readerRetry');
  const validQuery = !url.search || !!route?.[3] && [...url.searchParams.keys()].length === 1
    && retry !== null && /^(0|[1-9][0-9]{0,8})$/.test(retry);
  if (!route || !validQuery) return Response.json({ error: 'This Link is unavailable.' }, { status: 404, headers });
  if (!auth) return Response.json({ error: 'Sign in to continue.' }, { status: 401, headers });
  if (request.method !== 'GET') return Response.json({ error: 'Use GET to read a Link preview.' }, { status: 405, headers });
  if (admitted >= 128) return Response.json({ error: 'This Link could not be loaded. Try again.' }, { status: 503, headers });
  admitted++;
  try {
    return await authenticatedMutation(db, auth, async tx => {
      const scope = await previewScope(tx, auth, route[1]!, route[2]!);
      let response: Response;
      if (route[3]) response = await documentLinkViewerMedia(tx, storage, scope, route[3], route[4]!);
      else {
        const copy = await readStoredDocumentPublication(tx, scope, scope.publicationId);
        await assertDocumentLinkActive(tx, scope);
        response = Response.json({ draft: copy.draft, publicationTheme: scope.theme, publicationFontPair: scope.fontPair }, { headers });
      }
      // File reads/decoding and dependent lock waits can outlast session expiry.
      await assertCurrentSession(tx, auth);
      return response;
    });
  } catch (error) {
    const expiredSession = error instanceof ApiError && error.status === 401;
    const denied = error instanceof ApiError && [403, 404, 409, 410, 422].includes(error.status);
    return Response.json({ error: expiredSession ? 'Sign in to continue.' : denied ? 'This Link is unavailable.' : 'This Link could not be loaded. Try again.' },
      { status: expiredSession ? 401 : denied ? 404 : 503, headers });
  } finally { admitted--; }
}
