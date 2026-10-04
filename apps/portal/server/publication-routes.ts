import type { SQL } from 'bun';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { documentPublicationRoutes } from './document-publication-routes';
import { demoPublicationRoutes } from './demo-publication-routes';
import type { MediaStorage } from './media-storage';

/** Kind chooses the implementation; each implementation independently authorizes its locked source. */
export async function publicationRoutes(
  db: SQL, storage: MediaStorage, request: Request, auth: Session | null, origin?: string,
): Promise<Response | null> {
  const route = /^\/api\/contents\/([^/]+)\/(?:publication-review|publication-operations\/[^/]+|publications\/[^/]+)$/.exec(new URL(request.url).pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  const id = requiredDraftId(route[1]!);
  const target = (await db`SELECT kind FROM contents WHERE id=${id}`)[0];
  return target?.kind === 'demo'
    ? demoPublicationRoutes(db, storage, request, auth, origin)
    : documentPublicationRoutes(db, storage, request, auth, origin);
}
