import type { SQL } from "bun";
import { buildBlankDraft } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, requirePortalOrigin, type Session } from "./core";
import { projectAccess, readProject } from "./projects";
import { extensionDigest } from "./extension-protocol";
import { captureOperationPattern, exactFields } from "./capture-validation";
import { contentAccess, contentOperationLock, contentSelect, contentSummary, createContent, readContent, readDraft } from "./content-store";
import { contentIdentity, contentKind, contentOperation, goneContentOperation, unavailableContent, finishBody, requiredDraftId } from "./content-validation";

export async function contentRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const collection = /^\/api\/projects\/([^/]+)\/(contents|content-operations\/([^/]+))$/.exec(url.pathname);
  const detail = /^\/api\/contents\/([^/]+)$/.exec(url.pathname);
  if (!collection && !detail) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (detail) {
    if (request.method !== "GET") throw unavailableContent();
    const id = requiredDraftId(detail[1]!);
    return respond(await authenticatedMutation(db, auth, async tx => {
      const content = await contentAccess(tx, auth, id);
      // Polls still recheck access and return current author metadata. Only
      // decode and transfer the full document when its saved version changed.
      const unchanged = content.kind === "document" &&
        url.searchParams.get("knownDraft") === `${content.generation}.${content.revision}`;
      const draft = unchanged ? null : await readDraft(tx, id);
      await assertCurrentSession(tx, auth);
      return { content, draft };
    }));
  }
  const projectId = requiredDraftId(collection![1]!);
  const requestGate = async (tx: import("bun").TransactionSQL) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:content-create-request:${projectId}`},0))`;
    await assertCurrentSession(tx, auth);
  };
  if (collection![3]) {
    const operationId = collection![3];
    if (request.method !== "GET" || !captureOperationPattern.test(operationId)) throw unavailableContent();
    return respond(await authenticatedMutation(db, auth, async tx => {
      await requestGate(tx);
      await contentOperationLock(tx, auth.user_id, operationId, "create");
      await assertCurrentSession(tx, auth);
      await projectAccess(tx, auth, projectId);
      const rows = await tx`SELECT project_id::text,content_id::text FROM content_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
      if (rows[0] && !rows[0].content_id) throw goneContentOperation();
      if (!rows[0] || rows[0].project_id !== projectId) return { content: null };
      const content = await readContent(tx, rows[0].content_id);
      await assertCurrentSession(tx, auth);
      return { content };
    }));
  }
  if (request.method === "GET") {
    const kind = contentKind(url.searchParams.get("kind"));
    const q = (url.searchParams.get("q") || "").trim();
    const sort = url.searchParams.get("sort") || "newest";
    const page = Number(url.searchParams.get("page") || 1), pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (q.length > 2000 || q.includes("\0") || !["newest", "name"].includes(sort) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid content search and pagination.");
    return respond(await authenticatedMutation(db, auth, async tx => {
      await projectAccess(tx, auth, projectId);
      const counts = await tx`SELECT count(*)::int AS "totalAll",count(*) FILTER(WHERE position(lower(${q}) in lower(title))>0)::int AS total
        FROM contents WHERE project_id=${projectId} AND kind=${kind} AND deleted_at IS NULL`;
      const { total, totalAll } = counts[0];
      const effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
      const items = await tx.unsafe(`${contentSelect} WHERE c.project_id=$1::ulid AND c.kind=$2 AND c.deleted_at IS NULL AND position(lower($3) in lower(c.title))>0
        ORDER BY ${sort === "name" ? "lower(c.title),c.id" : "c.updated_at DESC,c.id DESC"} LIMIT $4 OFFSET $5`, [projectId, kind, q, pageSize, (effectivePage - 1) * pageSize]);
      await assertCurrentSession(tx, auth);
      return { items: items.map((row: Record<string, unknown>) => contentSummary(row)), total, totalAll, page: effectivePage, pageSize };
    }));
  }
  if (request.method !== "POST") throw unavailableContent();
  requirePortalOrigin(request, origin);
  const result = await authenticatedMutation(db, auth, async tx => {
    // Read body under a per-actor/Project gate before the operation UUID is
    // known; exact status shares it across portal logins. No tenant locks yet.
    await requestGate(tx);
    await readProject(tx, auth, projectId);
    const body = await finishBody(request, 16384);
    exactFields(body, ["operationId", "kind", "title", "summary"]);
    const operationId = contentOperation(body.operationId), kind = contentKind(body.kind);
    const identity = contentIdentity(body);
    const proposalDigest = extensionDigest(JSON.stringify({ projectId, kind, ...identity }));
    await contentOperationLock(tx, auth.user_id, operationId, "create");
    await assertCurrentSession(tx, auth);
    const project = await projectAccess(tx, auth, projectId);
    const prior = await tx`SELECT project_id::text,content_id::text,proposal_digest FROM content_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
    if (prior[0]) {
      if (!prior[0].content_id) throw goneContentOperation();
      if (prior[0].project_id !== projectId || prior[0].proposal_digest !== proposalDigest) throw new ApiError(409, "This operation already has another proposal. Check its saved outcome.");
      const receipt = { content: await readContent(tx, prior[0].content_id), draft: await readDraft(tx, prior[0].content_id), recovered: true };
      await assertCurrentSession(tx, auth);
      return receipt;
    }
    const receipt = await createContent(tx, auth, project, buildBlankDraft(kind, identity.title, identity.summary), "blank");
    await tx`INSERT INTO content_create_operations(actor_id,operation_id,project_id,content_id,proposal_digest)
      VALUES (${auth.user_id},${operationId},${projectId},${receipt.content.id},${proposalDigest})`;
    await assertCurrentSession(tx, auth);
    return receipt;
  });
  return respond(result, "recovered" in result ? 200 : 201);
}
