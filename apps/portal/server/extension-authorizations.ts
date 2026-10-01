import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, audit, authenticatedMutation, jsonBody, value, type Session } from "./core";
import { EXTENSION_CODE_SECONDS, equalProof, extensionDigest, extensionOperationPattern, randomProof } from "./extension-protocol";

async function operationLock(tx: TransactionSQL, actorId: string, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-approval:${actorId}:${operationId}`},0))`;
}
async function receipt(tx: TransactionSQL, id: string) {
  const rows = await tx`SELECT id::text,operation_id AS "operationId",expires_at AS "expiresAt",code_digest AS "codeDigest",
    code_challenge AS "codeChallenge",credential_digest AS "credentialDigest",
    CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN consumed_at IS NOT NULL THEN 'consumed'
      WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE 'ready' END AS status
    FROM extension_authorizations WHERE id=${id}`;
  return rows[0];
}
export async function extensionAuthorizationRoutes(db: SQL, request: Request, auth: Session | null, instanceId: string, origin: string): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const route = /^\/api\/extension\/authorizations(?:\/([^/]+)(?:\/(revoke))?)?$/.exec(path);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to the portal to approve extension access.");
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (!route[1] && request.method === "POST") {
    const body = await jsonBody(request, origin);
    const operationId = value(body, "operationId");
    const code = value(body, "code");
    const codeChallenge = value(body, "codeChallenge");
    const credentialDigest = value(body, "credentialDigest");
    if (!extensionOperationPattern.test(operationId) || !randomProof(code) || !randomProof(codeChallenge) || !/^[0-9a-f]{64}$/.test(credentialDigest) || body.instanceId !== instanceId) throw new ApiError(422, "Verify this instance and start a valid extension approval.");
    const codeDigest = extensionDigest(code);
    const result = await authenticatedMutation(db, auth, async tx => {
      await operationLock(tx, auth.user_id, operationId);
      await assertCurrentSession(tx, auth);
      const prior = await tx`SELECT id::text,instance_id::text,origin,code_digest,code_challenge,credential_digest FROM extension_authorizations WHERE actor_id=${auth.user_id} AND operation_id=${operationId} FOR UPDATE`;
      await assertCurrentSession(tx, auth);
      if (prior[0]) {
        if (prior[0].instance_id !== instanceId || prior[0].origin !== origin || !equalProof(prior[0].code_digest, codeDigest) || !equalProof(prior[0].code_challenge, codeChallenge) || !equalProof(prior[0].credential_digest, credentialDigest)) throw new ApiError(409, "This approval operation already has another proposal. Check its status.");
        return { authorization: await receipt(tx, prior[0].id), recovered: true };
      }
      const rows = await tx`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest,expires_at)
        VALUES (${auth.user_id},${operationId},${instanceId},${origin},${codeDigest},${codeChallenge},${credentialDigest},clock_timestamp()+${EXTENSION_CODE_SECONDS}*interval '1 second') RETURNING id::text`;
      await audit(tx, auth.user_id, null, rows[0].id, "extension.authorization.created");
      return { authorization: await receipt(tx, rows[0].id) };
    });
    return respond(result, "recovered" in result ? 200 : 201);
  }
  const operationId = route[1];
  if (!operationId || !extensionOperationPattern.test(operationId) || !(request.method === "GET" && !route[2] || request.method === "POST" && route[2] === "revoke")) throw new ApiError(404, "This approval is unavailable.");
  if (request.method === "POST") await jsonBody(request, origin);
  return respond(await authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth.user_id, operationId);
    await assertCurrentSession(tx, auth);
    const rows = await tx`SELECT id::text,consumed_at,revoked_at FROM extension_authorizations WHERE actor_id=${auth.user_id} AND operation_id=${operationId} FOR UPDATE`;
    await assertCurrentSession(tx, auth);
    if (!rows[0]) {
      if (request.method === "GET") return { authorization: null };
      throw new ApiError(404, "This approval is unavailable.");
    }
    if (request.method === "POST") {
      if (rows[0].consumed_at) throw new ApiError(409, "This approval already created an extension session. Sign out from the extension to revoke it.", undefined, { authorization: await receipt(tx, rows[0].id) });
      if (!rows[0].revoked_at) {
        await tx`UPDATE extension_authorizations SET revoked_at=clock_timestamp() WHERE id=${rows[0].id}`;
        await audit(tx, auth.user_id, null, rows[0].id, "extension.authorization.revoked");
      }
    }
    return { authorization: await receipt(tx, rows[0].id) };
  }));
}
