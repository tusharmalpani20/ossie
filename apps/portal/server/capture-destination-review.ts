import type { SQL } from 'bun';
import { decodeDraft, describeCaptureGap, DocumentMoveConflict, DraftValidationError, validateCaptureDestination, validateCaptureDestinationCollection, validateCaptureDestinationReview,
  type CaptureDestination, type CaptureDestinationContent } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { requiredDraftId, unavailableContent } from './content-validation';
import { projectAccess } from './projects';

export type ExistingCaptureDestination = Extract<CaptureDestination, { type: 'existing' }>;
export type CaptureReviewSource = { content: CaptureDestinationContent; state: Uint8Array; schemaVersion: number };
export type CaptureReviewReader = (auth: Session, projectId: string, destination: ExistingCaptureDestination, signal: AbortSignal) => Promise<CaptureReviewSource>;
const unavailable = () => new ApiError(503, 'The capture destination could not be checked. Try again.');
function notAborted(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The capture destination check was interrupted.');
}
function destinationQuery(contentId: string, params: URLSearchParams): ExistingCaptureDestination {
  const keys = ['kind', 'generation', 'revision', 'parentId', 'previousId', 'nextId'];
  if (keys.some(key => params.getAll(key).length !== 1) || [...params.keys()].some(key => !keys.includes(key)))
    throw new ApiError(422, 'Review the existing Draft destination.');
  const kind = params.get('kind'), generation = params.get('generation')!, revision = params.get('revision')!;
  if (!/^[1-9][0-9]*$/.test(generation) || !/^[1-9][0-9]*$/.test(revision)) throw new ApiError(422, 'Review the existing Draft destination.');
  const previous = params.get('previousId') || null, next = params.get('nextId') || null, parent = params.get('parentId');
  try {
    return validateCaptureDestination({ type: 'existing', kind, contentId, expectedGeneration: Number(generation), expectedRevision: Number(revision),
      placement: kind === 'document' ? { sectionId: parent, previousBlockId: previous, nextBlockId: next }
        : { chapterId: parent, previousScreenId: previous, nextScreenId: next } }) as ExistingCaptureDestination;
  } catch (error) {
    if (error instanceof DraftValidationError) throw new ApiError(422, 'Review the existing Draft destination.');
    throw error;
  }
}
/** Fixed scoped read only. Reader must hold current Project/Content/session authority through its snapshot. */
export async function captureDestinationReviewRoutes(request: Request, auth: Session | null, read: CaptureReviewReader): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/capture-destinations\/([^/]+)\/review$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(404, 'This extension endpoint is unavailable.');
  const projectId = requiredDraftId(match[1]!), contentId = requiredDraftId(match[2]!);
  const destination = destinationQuery(contentId, url.searchParams);
  notAborted(request.signal);
  const source = await read(auth, projectId, destination, request.signal);
  notAborted(request.signal);
  const page = validateCaptureDestinationCollection({ items: [source.content], total: 1, totalAll: 1, page: 1, pageSize: 25 },
    { projectId, kind: destination.kind, q: '', page: 1, pageSize: 25 });
  const content = page?.items[0];
  if (!content || content.id !== contentId || source.schemaVersion !== 1 || !(source.state instanceof Uint8Array)) throw unavailable();
  if (content.generation !== destination.expectedGeneration || content.revision !== destination.expectedRevision)
    throw new ApiError(409, 'The Draft changed. Review the current destination again.');
  try {
    const draft = decodeDraft(source.state);
    if (draft.kind !== destination.kind || draft.title !== content.title) throw unavailable();
    const gap = describeCaptureGap(source.state, destination.kind, destination.placement);
    const result = validateCaptureDestinationReview({ content, gap }, { projectId, destination });
    if (!result) throw unavailable();
    notAborted(request.signal);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch (error) {
    if (error instanceof DocumentMoveConflict) throw new ApiError(409, 'The insertion position changed. Review the current destination again.');
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
}

/** Active same-Project encoded snapshot. Does not prepare Guide bodies or write any authoring state. */
export async function readCaptureReviewSource(db: SQL, auth: Session, projectId: string, destination: ExistingCaptureDestination, signal: AbortSignal): Promise<CaptureReviewSource> {
  notAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    const project = await projectAccess(tx, auth, projectId);
    notAborted(signal);
    const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
      c.kind,c.title,c.generation,c.revision,d.schema_version AS "schemaVersion",d.generation AS "draftGeneration",
      d.revision AS "draftRevision",d.project_id::text AS "draftProjectId",d.encoded_state AS state
      FROM contents c JOIN content_drafts d ON d.content_id=c.id
      WHERE c.id=${destination.contentId} AND c.project_id=${projectId} AND c.deleted_at IS NULL FOR UPDATE OF c,d`)[0];
    if (!row || row.kind !== destination.kind) throw unavailableContent();
    if (row.organizationId !== project.organizationId || row.draftProjectId !== projectId
      || row.generation !== row.draftGeneration || row.revision !== row.draftRevision) throw unavailable();
    await assertCurrentSession(tx, auth);
    notAborted(signal);
    return { content: { id: row.id, projectId: row.projectId, kind: row.kind, title: row.title, generation: row.generation, revision: row.revision },
      state: new Uint8Array(row.state), schemaVersion: row.schemaVersion };
  });
}
