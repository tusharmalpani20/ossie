import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, authenticatedMutation, jsonBody, requiredId, value, type Session } from "./core";
import { projectAccess, projectAudit, readProject } from "./projects";

// Accepted Project recovery policy, shared by deletion and maintenance.
export const PROJECT_RECOVERY_DAYS = 30;
const dependencyKeys = ["memberships", "auditEvents", "creationOperations", "captureSessions", "draftHistory", "publications", "documents", "demos", "mediaAssets", "sharedLinks", "analyticsEvents"] as const;

async function lifecycle(tx: TransactionSQL, auth: Session, id: string) {
  const project = await readProject(tx, auth, id, true);
  const counts = await tx`SELECT
    (SELECT count(*)::int FROM project_memberships WHERE project_id=${id}) AS memberships,
    (SELECT count(*)::int FROM audit_events WHERE project_id=${id}) AS "auditEvents",
    ((SELECT count(*)::int FROM project_create_operations WHERE project_id=${id})+(SELECT count(*)::int FROM media_upload_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM step_screenshot_capture_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM capture_create_operations WHERE project_id=${id})+(SELECT count(*)::int FROM capture_action_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM capture_redaction_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM content_create_operations WHERE project_id=${id})+(SELECT count(*)::int FROM capture_finish_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM content_duplicate_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM document_publication_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM demo_publication_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM document_link_operations WHERE project_id=${id})
      +(SELECT count(*)::int FROM demo_link_operations WHERE project_id=${id})) AS "creationOperations",
    (SELECT count(*)::int FROM capture_sessions WHERE project_id=${id}) AS "captureSessions",
    (SELECT count(*)::int FROM content_history WHERE project_id=${id}) AS "draftHistory",
    ((SELECT count(*)::int FROM document_publications WHERE project_id=${id})
      +(SELECT count(*)::int FROM demo_publications WHERE project_id=${id})) AS publications,
    (SELECT count(*)::int FROM contents WHERE project_id=${id} AND kind='document') AS documents,
    (SELECT count(*)::int FROM contents WHERE project_id=${id} AND kind='demo') AS demos,
    (SELECT count(*)::int FROM media_assets WHERE project_id=${id}) AS "mediaAssets",
    ((SELECT count(*)::int FROM document_link_visits WHERE project_id=${id})
      +(SELECT count(*)::int FROM document_link_events WHERE project_id=${id})
      +(SELECT count(*)::int FROM demo_link_visits WHERE project_id=${id})
      +(SELECT count(*)::int FROM demo_link_events WHERE project_id=${id})) AS "analyticsEvents",
    ((SELECT count(*)::int FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      WHERE l.project_id=${id} AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())
      AND c.deleted_at IS NULL)
      +(SELECT count(*)::int FROM demo_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      WHERE l.project_id=${id} AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())
      AND c.deleted_at IS NULL)) AS "sharedLinks"`;
  const dependencies = counts[0];
  const eligibility = await tx`SELECT ${project.deletedAt}::timestamptz IS NOT NULL AND ${project.recoveryDeadline}::timestamptz>clock_timestamp() AS allowed`;
  await assertCurrentSession(tx, auth);
  return { project, state: project.deletedAt ? "deleted" : "active", dependencies, canRestore: eligibility[0].allowed };
}

export async function projectLifecycleRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/projects\/([^/]+)\/(lifecycle|delete|restore)$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const id = requiredId(route[1]!);
  const respond = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET" && route[2] === "lifecycle") {
    return respond(await authenticatedMutation(db, auth, async tx => {
      await projectAccess(tx, auth, id, "owner", true);
      return await lifecycle(tx, auth, id);
    }));
  }
  if (request.method !== "POST" || route[2] === "lifecycle") throw new ApiError(404, "This endpoint is unavailable.");
  const body = await jsonBody(request, origin);
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) {
    throw new ApiError(422, "Review the current Project before continuing.", { revision: "A current revision is required." });
  }
  if (route[2] === "delete") {
    const reviewed = body.dependencies;
    if (!reviewed || typeof reviewed !== "object" || Array.isArray(reviewed) ||
      dependencyKeys.some(key => !Number.isSafeInteger((reviewed as Record<string, unknown>)[key]) || Number((reviewed as Record<string, unknown>)[key]) < 0)) {
      throw new ApiError(422, "Review Project dependencies before deleting.", { dependencies: "A current dependency review is required." });
    }
  }
  return respond(await authenticatedMutation(db, auth, async tx => {
    await projectAccess(tx, auth, id, "owner", true);
    const before = await lifecycle(tx, auth, id);
    const conflict = (message: string) => new ApiError(409, message, undefined, { lifecycle: before });
    if (before.project.revision !== body.revision) throw conflict("This Project changed. Review its current state before continuing.");
    if (route[2] === "delete") {
      if (before.state !== "active") throw conflict("This Project is already deleted. Check its current state.");
      if (value(body, "confirmationName") !== before.project.name) {
        throw new ApiError(422, "Type the current Project name exactly to confirm deletion.", { confirmationName: "The Project name does not match." });
      }
      if (dependencyKeys.some(key => (body.dependencies as Record<string, unknown>)[key] !== before.dependencies[key])) {
        throw conflict("Project dependencies changed. Review the current counts before deleting.");
      }
      await tx`WITH deletion AS (SELECT clock_timestamp() AS at)
        UPDATE projects SET deleted_at=deletion.at,recovery_deadline=deletion.at+${PROJECT_RECOVERY_DAYS}*interval '1 day',
        revision=revision+1,updated_at=deletion.at FROM deletion WHERE id=${id}`;
      await projectAudit(tx, auth, before.project, "project.deleted", { name: before.project.name, dependencies: before.dependencies, recoveryDays: PROJECT_RECOVERY_DAYS });
    } else {
      if (before.state !== "deleted") throw conflict("This Project is already active. Check its current state.");
      if (!before.canRestore) throw conflict("This Project's recovery window ended. It can no longer be restored.");
      // Check the deadline in the update as well: reading dependency counts must
      // never extend a recovery window that ends before the mutation executes.
      const restored = await tx`UPDATE projects SET deleted_at=NULL,recovery_deadline=NULL,revision=revision+1,updated_at=clock_timestamp()
        WHERE id=${id} AND recovery_deadline>clock_timestamp() RETURNING id`;
      if (!restored[0]) throw new ApiError(409, "This Project's recovery window ended. It can no longer be restored.", undefined, { lifecycle: await lifecycle(tx, auth, id) });
      await projectAudit(tx, auth, before.project, "project.restored", { name: before.project.name, previousDeletedAt: before.project.deletedAt });
    }
    return await lifecycle(tx, auth, id);
  }));
}
