import type { SQL } from "bun";
import { buildCaptureDraft, DraftValidationError, type CaptureDraftInput } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { projectAudit, readProject } from "./projects";
import { extensionDigest } from "./extension-protocol";
import { requireNewCaptureDestination } from "./capture-session-destination";
import { captureOperationPattern } from "./capture-validation";
import { captureAccess, captureReceipt, expiredCapture, requireLiveCapture, unavailableCapture } from "./capture-store";
import { releaseCaptureReferences } from "./capture-maintenance";
import { contentOperationLock, createContent, readContent } from "./content-store";
import { finishBody, finishProposal, goneContentOperation, draftIdPattern } from "./content-validation";

export async function captureFinishRoutes(db: SQL, request: Request, auth: Session, instanceId: string, origin: string): Promise<Response | null> {
  const route = /^\/api\/extension\/capture-sessions\/([^/]+)\/(finish|finish-operations\/([^/]+))$/.exec(new URL(request.url).pathname);
  if (!route) return null;
  const sessionId = route[1]!;
  if (!draftIdPattern.test(sessionId)) throw unavailableCapture();
  const requestGate = async (tx: import("bun").TransactionSQL) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:capture-finish-request:${sessionId}`},0))`;
    await assertCurrentSession(tx, auth);
  };
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
    const inputs: CaptureDraftInput[] = [];
    for (const reviewed of proposal.actions) {
      const rows = await tx`SELECT a.sequence,a.asset_id::text,a.source_url,a.click_x,a.click_y,m.width,m.height
        FROM capture_actions a JOIN media_assets m ON m.id=a.asset_id AND m.project_id=a.project_id
        WHERE a.id=${reviewed.actionId} AND a.session_id=${sessionId} AND a.project_id=${project.id}`;
      if (!rows[0]) throw new ApiError(422, "Review existing confirmed actions from this capture.");
      const action = rows[0];
      inputs.push({ assetId: action.asset_id, width: action.width, height: action.height, sourceUrl: action.source_url,
        click: { x: action.click_x, y: action.click_y }, instruction: reviewed.instruction, altText: reviewed.altText });
    }
    await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
    let bootstrap;
    try { bootstrap = buildCaptureDraft(proposal.destination.kind, proposal.title, proposal.summary, inputs); }
    catch (error) {
      if (error instanceof DraftValidationError) throw new ApiError(422, "The reviewed Draft exceeds supported structure or size bounds.");
      throw error;
    }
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
    return { content, captureSession: finishedReceipt };
  });
  return respond(result, "recovered" in result ? 200 : 201);
}
