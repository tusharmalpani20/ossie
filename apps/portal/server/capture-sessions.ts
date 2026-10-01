import type { SQL } from "bun";
import { ApiError, assertCurrentSession, authenticatedMutation, requiredId, value, type Session } from "./core";
import { projectAccess, projectAudit } from "./projects";
import { extensionBody, extensionDigest } from "./extension-protocol";
import { CAPTURE_RETENTION_DAYS, captureOperationPattern, exactFields } from "./capture-validation";
import { actionReceipt, captureAccess, captureOperationLock, captureReceipt, expiredCapture, requireLiveCapture, unavailableCapture } from "./capture-store";
import { releaseCaptureReferences } from "./capture-maintenance";
import { saveCaptureAction } from "./capture-actions";
import type { MediaStorage } from "./media-storage";

export async function captureRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session, instanceId: string, origin: string): Promise<Response | null> {
  const url = new URL(request.url);
  const creation = /^\/api\/extension\/projects\/([^/]+)\/(capture-sessions|capture-operations(?:\/([^/]+))?)$/.exec(url.pathname);
  const route = /^\/api\/extension\/capture-sessions\/([^/]+)(?:\/(actions(?:\/([^/]+))?|pause|resume|discard))?$/.exec(url.pathname);
  if (!creation && !route) return null;
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (creation) {
    const projectId = requiredId(creation[1]!);
    if (creation[3] && request.method === "GET") {
      const operationId = creation[3];
      if (!captureOperationPattern.test(operationId)) throw unavailableCapture();
      return respond(await authenticatedMutation(db, auth, async tx => {
        await captureOperationLock(tx, auth.user_id, operationId, "create");
        await assertCurrentSession(tx, auth);
        await projectAccess(tx, auth, projectId);
        const prior = await tx`SELECT project_id::text,session_id::text FROM capture_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
        if (prior[0] && !prior[0].session_id) throw expiredCapture();
        if (!prior[0] || prior[0].project_id !== projectId) return { captureSession: null };
        const current = await captureAccess(tx, auth, prior[0].session_id, instanceId, origin);
        if (current.captureSession.state === "expired") throw expiredCapture();
        return { captureSession: current.captureSession };
      }));
    }
    if (request.method !== "POST" || creation[2] !== "capture-sessions") throw unavailableCapture();
    const body = await extensionBody(request); exactFields(body, ["operationId", "kind"]);
    const operationId = value(body, "operationId");
    if (!captureOperationPattern.test(operationId) || !["document", "demo"].includes(value(body, "kind"))) throw new ApiError(422, "Choose a valid capture kind and operation.");
    const proposalDigest = extensionDigest(JSON.stringify({ projectId, instanceId, origin, kind: body.kind }));
    const result = await authenticatedMutation(db, auth, async tx => {
      await captureOperationLock(tx, auth.user_id, operationId, "create");
      await assertCurrentSession(tx, auth);
      const project = await projectAccess(tx, auth, projectId);
      const prior = await tx`SELECT session_id::text,proposal_digest FROM capture_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
      if (prior[0]) {
        if (!prior[0].session_id) throw expiredCapture();
        if (prior[0].proposal_digest !== proposalDigest) throw new ApiError(409, "This capture operation already has another destination. Check its saved outcome.");
        const current = await captureAccess(tx, auth, prior[0].session_id, instanceId, origin);
        if (current.captureSession.state === "expired") throw expiredCapture();
        return { captureSession: current.captureSession, recovered: true };
      }
      const rows = await tx`WITH started AS (SELECT clock_timestamp() AS at)
        INSERT INTO capture_sessions(actor_id,instance_id,origin,organization_id,project_id,kind,started_at,updated_at,recovery_deadline)
        SELECT ${auth.user_id},${instanceId},${origin},${project.organizationId},${projectId},${body.kind},at,at,at+${CAPTURE_RETENTION_DAYS}*interval '1 day' FROM started RETURNING id::text`;
      await tx`INSERT INTO capture_create_operations(actor_id,operation_id,project_id,session_id,proposal_digest) VALUES (${auth.user_id},${operationId},${projectId},${rows[0].id},${proposalDigest})`;
      await projectAudit(tx, auth, project, "capture.session.started", { captureSessionId: rows[0].id, kind: body.kind });
      await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
      await assertCurrentSession(tx, auth);
      return { captureSession: await captureReceipt(tx, rows[0].id) };
    });
    return respond(result, "recovered" in result ? 200 : 201);
  }
  const sessionId = requiredId(route![1]!); const action = route![2]; const operationId = route![3];
  if (operationId) {
    if (!captureOperationPattern.test(operationId)) throw unavailableCapture();
    if (request.method === "POST") {
      const result = await saveCaptureAction(db, storage, request, auth, sessionId, operationId, instanceId, origin);
      return respond(result, "recovered" in result ? 200 : 201);
    }
    if (request.method !== "GET") throw unavailableCapture();
    return respond(await authenticatedMutation(db, auth, async tx => {
      await captureOperationLock(tx, auth.user_id, operationId, "action");
      await assertCurrentSession(tx, auth);
      const prior = await tx`SELECT session_id::text,action_id::text FROM capture_action_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
      if (prior[0] && !prior[0].action_id) throw expiredCapture();
      await captureAccess(tx, auth, sessionId, instanceId, origin);
      await requireLiveCapture(tx, sessionId);
      if (!prior[0] || prior[0].session_id !== sessionId) return { action: null };
      const receipt = await actionReceipt(tx, prior[0].action_id);
      await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
      return receipt;
    }));
  }
  if (request.method === "GET" && (!action || action === "actions")) {
    const page = Number(url.searchParams.get("page") || 1); const pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid capture pagination.");
    return respond(await authenticatedMutation(db, auth, async tx => {
      const current = await captureAccess(tx, auth, sessionId, instanceId, origin);
      if (!action) return { captureSession: current.captureSession };
      await requireLiveCapture(tx, sessionId);
      const count = (await tx`SELECT count(*)::int AS total FROM capture_actions WHERE session_id=${sessionId}`)[0].total;
      const effectivePage = Math.min(page, Math.max(1, Math.ceil(count / pageSize)));
      const rows = await tx`SELECT id::text FROM capture_actions WHERE session_id=${sessionId} ORDER BY sequence LIMIT ${pageSize} OFFSET ${(effectivePage - 1) * pageSize}`;
      const items = []; for (const row of rows) items.push((await actionReceipt(tx, row.id)).action);
      await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
      return { items, total: count, totalAll: count, page: effectivePage, pageSize };
    }));
  }
  if (request.method !== "POST" || !["pause", "resume", "discard"].includes(action || "")) throw unavailableCapture();
  const body = await extensionBody(request); exactFields(body, ["revision"]);
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) throw new ApiError(422, "Review the current Capture Session revision.");
  return respond(await authenticatedMutation(db, auth, async tx => {
    const { project, captureSession } = await captureAccess(tx, auth, sessionId, instanceId, origin);
    await requireLiveCapture(tx, sessionId);
    const conflict = () => new ApiError(409, "This Capture Session changed. Review its current state.", undefined, { captureSession });
    if (captureSession.revision !== body.revision) throw conflict();
    const nextState = action === "pause" ? "paused" : action === "resume" ? "active" : "discarded";
    if (captureSession.state === nextState) return { captureSession };
    if (captureSession.state === "finished" || captureSession.state === "discarded" || action === "pause" && captureSession.state !== "active" || action === "resume" && captureSession.state !== "paused") throw conflict();
    const updated = await tx`UPDATE capture_sessions SET state=${nextState},revision=revision+1,updated_at=clock_timestamp() WHERE id=${sessionId} AND recovery_deadline>clock_timestamp() RETURNING id`;
    if (!updated[0]) throw expiredCapture();
    if (nextState === "discarded") await releaseCaptureReferences(tx, sessionId);
    await projectAudit(tx, auth, project, `capture.session.${nextState}`, { captureSessionId: sessionId });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${project.id}`;
    await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
    return { captureSession: await captureReceipt(tx, sessionId) };
  }));
}
