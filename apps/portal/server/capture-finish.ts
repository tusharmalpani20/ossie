import type { SQL } from "bun";
import { buildCaptureDraft, DraftValidationError } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { projectAudit, readProject } from "./projects";
import { extensionDigest } from "./extension-protocol";
import { readCaptureFinishInputs } from "./capture-finish-inputs";
import { captureReadNotAborted } from "./capture-destination-source";
import type { MediaStorage } from "./media-storage";
import { requireNewCaptureDestination } from "./capture-session-destination";
import { captureOperationPattern } from "./capture-validation";
import { captureAccess, captureReceipt, expiredCapture, requireLiveCapture, unavailableCapture } from "./capture-store";
import { releaseCaptureReferences } from "./capture-maintenance";
import { contentOperationLock, createContent, readContent } from "./content-store";
import { finishBody, finishProposal, goneContentOperation, draftIdPattern } from "./content-validation";

export type CaptureFinishService = Pick<Awaited<ReturnType<typeof import('./collaboration').createCollaboration>>,
  'moveRequest' | 'finishExistingCapture'>;

export async function captureFinishRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session, instanceId: string, origin: string, service?: Partial<CaptureFinishService> | null): Promise<Response | null> {
  const route = /^\/api\/extension\/capture-sessions\/([^/]+)\/(finish|finish-operations\/([^/]+))$/.exec(new URL(request.url).pathname);
  if (!route) return null;
  const sessionId = route[1]!;
  if (!draftIdPattern.test(sessionId)) throw unavailableCapture();
  const requestGate = async (tx: import("bun").TransactionSQL) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:capture-finish-request:${sessionId}`},0))`;
    await assertCurrentSession(tx, auth);
  };
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  const dispatch = async () => {
    if (route[3]) {
      const operationId = route[3];
      if (request.method !== "GET" || !captureOperationPattern.test(operationId)) throw unavailableCapture();
      return respond(await authenticatedMutation(db, auth, async tx => {
        await requestGate(tx);
        await contentOperationLock(tx, auth.user_id, operationId, "finish");
        await assertCurrentSession(tx, auth);
        const prior = await tx`SELECT session_id::text,content_id::text FROM capture_finish_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
        if (prior[0] && !prior[0].content_id) throw goneContentOperation();
        const { captureSession } = await captureAccess(tx, auth, sessionId, instanceId, origin);
        if (captureSession.destination?.type === 'existing' && (!service?.moveRequest || !service.finishExistingCapture))
          throw new ApiError(503, 'Capture into an existing Draft is temporarily unavailable.');
        if (captureSession.state !== "finished") await requireLiveCapture(tx, sessionId);
        if (!prior[0] || prior[0].session_id !== sessionId) {
          await assertCurrentSession(tx, auth);
          return { content: null };
        }
        const content = await readContent(tx, prior[0].content_id);
        await assertCurrentSession(tx, auth);
        return { content, captureSession };
      }));
    }
    if (request.method !== "POST") throw unavailableCapture();
    // Route from the original server-held destination, never from a caller's
    // proposed retarget. Release session/Project locks before entering a room tail.
    const existing = await authenticatedMutation(db, auth, async tx => {
      const scope = await tx`SELECT project_id::text,destination_type FROM capture_sessions
        WHERE id=${sessionId} AND actor_id=${auth.user_id} AND instance_id=${instanceId} AND origin=${origin}`;
      if (!scope[0]) throw unavailableCapture();
      await readProject(tx, auth, scope[0].project_id);
      await assertCurrentSession(tx, auth);
      return scope[0].destination_type === "existing";
    });
    if (existing) {
      if (!service?.moveRequest || !service.finishExistingCapture)
        throw new ApiError(503, "Capture into an existing Draft is temporarily unavailable.");
      const saved = await service.finishExistingCapture(auth, { sessionId, instanceId, origin }, await finishBody(request), request.signal);
      // Preserve the extension's bounded legacy receipt. Full actor Undo sources
      // remain behind the separate portal-only private source endpoint.
      return respond({ content: saved.content, captureSession: saved.captureSession,
        ...(saved.recovered ? { recovered: true } : {}) }, saved.recovered ? 200 : 201);
    }
    const result = await authenticatedMutation(db, auth, async tx => {
      // Serialize before reading an operation UUID from the streamed body. Status
      // across another login cannot report absence while this request can commit.
      await requestGate(tx);
      const scope = await tx`SELECT project_id::text FROM capture_sessions WHERE id=${sessionId} AND actor_id=${auth.user_id} AND instance_id=${instanceId} AND origin=${origin}`;
      if (!scope[0]) throw unavailableCapture();
      await readProject(tx, auth, scope[0].project_id);
      const proposal = finishProposal(await finishBody(request));
      const proposalDigest = extensionDigest(JSON.stringify({ sessionId, instanceId, origin, ...proposal }));
      await contentOperationLock(tx, auth.user_id, proposal.operationId, "finish");
      await assertCurrentSession(tx, auth);
      const prior = await tx`SELECT session_id::text,content_id::text,proposal_digest FROM capture_finish_operations WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`;
      if (prior[0] && !prior[0].content_id) throw goneContentOperation();
      const { project, captureSession } = await captureAccess(tx, auth, sessionId, instanceId, origin);
      requireNewCaptureDestination(captureSession);
      if (prior[0]) {
        if (prior[0].session_id !== sessionId || prior[0].proposal_digest !== proposalDigest) throw new ApiError(409, "This Finish operation already has another proposal. Check its saved outcome.");
        const content = await readContent(tx, prior[0].content_id);
        await assertCurrentSession(tx, auth);
        return { content, captureSession, recovered: true };
      }
      if (captureSession.state === "finished") {
        const rows = await tx`SELECT finished_content_id::text FROM capture_sessions WHERE id=${sessionId}`;
        const content = await readContent(tx, rows[0].finished_content_id);
        await assertCurrentSession(tx, auth);
        throw new ApiError(409, "This Capture Session already finished into a saved Draft.", undefined, { content, captureSession });
      }
      await requireLiveCapture(tx, sessionId);
      if (!["active", "paused"].includes(captureSession.state) || captureSession.revision !== proposal.revision || captureSession.kind !== proposal.destination.kind) throw new ApiError(409, "This Capture Session changed. Review its current state.", undefined, { captureSession });
      const inputs = await readCaptureFinishInputs(tx, storage, project.id, sessionId, proposal.actions, request.signal, auth.user_id);
      await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
      let bootstrap;
      try { bootstrap = buildCaptureDraft(proposal.destination.kind, proposal.title, proposal.summary, inputs); }
      catch (error) {
        if (error instanceof DraftValidationError) throw new ApiError(422, "The reviewed Draft exceeds supported structure or size bounds.");
        throw error;
      }
      captureReadNotAborted(request.signal);
      const { content } = await createContent(tx, auth, project, bootstrap, "capture", inputs.map(input => input.assetId));
      // References exist before temporary protection is released. Check the actual
      // database clock in the state transition after Yjs/history/reference work.
      const finished = await tx`UPDATE capture_sessions SET state='finished',finished_content_id=${content.id},finished_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp()
        WHERE id=${sessionId} AND state IN ('active','paused') AND recovery_deadline>clock_timestamp() RETURNING id`;
      if (!finished[0]) throw expiredCapture();
      await releaseCaptureReferences(tx, sessionId);
      await tx`INSERT INTO capture_finish_operations(actor_id,operation_id,project_id,session_id,content_id,proposal_digest)
        VALUES (${auth.user_id},${proposal.operationId},${project.id},${sessionId},${content.id},${proposalDigest})`;
      await projectAudit(tx, auth, project, "capture.session.finished", { captureSessionId: sessionId, contentId: content.id, kind: proposal.destination.kind });
      const finishedReceipt = await captureReceipt(tx, sessionId);
      await assertCurrentSession(tx, auth);
      captureReadNotAborted(request.signal);
      return { content, captureSession: finishedReceipt };
    });
    return respond(result, "recovered" in result ? 200 : 201);
  };
  // One actor/session admission spans streamed body reading, room waiting and
  // commit, including Check from another login. No SQL locks span the room wait.
  return service?.moveRequest ? service.moveRequest(auth, `capture-finish:${sessionId}`, dispatch) : dispatch();
}
