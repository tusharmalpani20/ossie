import type { SQL } from 'bun';
import { validateAppearanceChoice, type PublicationAppearance } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { projectAccess } from './projects';

let admitted = 0;
const unavailable = () => new ApiError(404, 'This content is unavailable.');
function notAborted(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The appearance read was cancelled.');
}

/** A current read, with no Publication/Link requirement or persisted appearance snapshot. */
export async function contentPublicationAppearanceRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/contents\/([^/]+)\/publication-appearance$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  const id = requiredDraftId(route[1]!);
  if (url.search) throw new ApiError(422, 'Use the exact appearance endpoint without query fields.');
  if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read publication appearance.');
  if (admitted >= 128) throw new ApiError(503, 'Appearance is busy. Try again.');
  admitted++;
  try {
    notAborted(request.signal);
    const result = await authenticatedMutation(db, auth, async tx => {
      if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
      const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
      if (!target) throw unavailable();
      // projectAccess pins Organization before membership and Project, including dependent lock waits.
      const project = await projectAccess(tx, auth, target.project_id);
      notAborted(request.signal);
      const content = (await tx`SELECT id::text,project_id::text AS "projectId",organization_id::text AS "organizationId",kind
        FROM contents WHERE id=${id} AND project_id=${project.id} AND deleted_at IS NULL FOR UPDATE`)[0];
      if (!content || content.organizationId !== project.organizationId || !['document', 'demo'].includes(content.kind)) throw unavailable();
      const organization = (await tx`SELECT publication_theme,publication_font_pair FROM organizations WHERE id=${content.organizationId}`)[0];
      const appearance = organization && validateAppearanceChoice({ preset: organization.publication_theme, fontPair: organization.publication_font_pair });
      if (!appearance) throw new ApiError(503, 'Publication appearance could not be loaded. Try again.');
      await assertCurrentSession(tx, auth);
      notAborted(request.signal);
      return { content: { id: content.id, projectId: content.projectId, kind: content.kind }, appearance } as PublicationAppearance;
    });
    notAborted(request.signal);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } finally { admitted--; }
}
