import { lockAccountPassword } from "./account-password";
import { stepScreenshotCaptureRoutes } from './step-screenshot-capture-routes';
import {recentContentRoutes} from './recent-contents';
import { captureFinishReviewRoutes, readCaptureFinishReview } from './capture-finish-review';
import { captureFinishRoutes, type CaptureFinishService } from "./capture-finish";
import { capturePreviewRoutes } from "./capture-preview";
import { captureRedactionRoutes } from './capture-redactions';
import { captureDestinationCollectionRoutes } from "./capture-destinations";
import { captureDestinationReviewRoutes, readCaptureReviewSource } from "./capture-destination-review";
import { captureDestinationChoiceRoutes } from "./capture-destination-choices";
import { contentRoutes } from "./contents";
import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, audit, authenticatedMutation, requiredId, type Session } from "./core";
import { projectRoutes } from "./projects";
import { extensionAuthorizationRoutes } from "./extension-authorizations";
import { captureRoutes } from "./capture-sessions";
import type { MediaStorage } from "./media-storage";
import { EXTENSION_SESSION_DAYS, candidateLock, equalProof, extensionBody, extensionChallenge, extensionDigest, extensionHeaders, extensionOrigin, randomProof } from "./extension-protocol";

type ExtensionSession = Session & { expiresAt: string | Date };
const unavailableCode = () => new ApiError(410, "This sign-in code is unavailable. Approve a new code in the original instance.");
function bearer(request: Request) {
  const credential = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") || "")?.[1];
  if (!randomProof(credential)) throw new ApiError(401, "Sign in to this instance from the extension.");
  return credential;
}
async function sessionByDigest(tx: TransactionSQL, credentialDigest: string, origin: string): Promise<ExtensionSession> {
  const rows = await tx`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,s.expires_at AS "expiresAt",u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id JOIN extension_authorizations a ON a.id=s.extension_authorization_id
    JOIN deployment_identity d ON d.id=a.instance_id WHERE s.credential_digest=${credentialDigest} AND s.kind='extension'
    AND a.origin=${origin} AND a.consumed_at IS NOT NULL AND s.expires_at>clock_timestamp() FOR UPDATE OF s`;
  if (!rows[0]) throw new ApiError(401, "Sign in to this instance from the extension.");
  await assertCurrentSession(tx, rows[0]);
  return rows[0];
}
function sessionReceipt(auth: ExtensionSession) {
  return { session: { id: auth.id, expiresAt: auth.expiresAt }, user: { id: auth.user_id, name: auth.name, email: auth.email } };
}
async function exchange(db: SQL, request: Request, instanceId: string, origin: string) {
  const body = await extensionBody(request);
  if (!randomProof(body.code) || !randomProof(body.codeVerifier) || !randomProof(body.credential) || typeof body.instanceId !== "string") throw new ApiError(422, "Enter a valid one-time code from this instance.");
  const codeDigest = extensionDigest(body.code);
  const challenge = extensionChallenge(body.codeVerifier);
  const credentialDigest = extensionDigest(body.credential);
  const actors = await db`SELECT actor_id::text FROM extension_authorizations WHERE code_digest=${codeDigest}`;
  if (!actors[0]) throw unavailableCode();
  return await db.begin(async tx => {
    // Password changes fence both new exchanges and exact recovery. Re-read the
    // grant under its own lock after waiting; the lookup only selects the actor.
    await lockAccountPassword(tx, actors[0].actor_id);
    // Unknown activation GET uses this same candidate lock before lookup.
    // Grant→session below has no inverse: sign-out deletes only the child session.
    await candidateLock(tx, credentialDigest);
    const grants = await tx`SELECT id::text,actor_id::text,instance_id::text,origin,code_challenge,credential_digest,consumed_at,revoked_at,
      expires_at>clock_timestamp() AS fresh FROM extension_authorizations WHERE code_digest=${codeDigest} FOR UPDATE`;
    const grant = grants[0];
    if (!grant || body.instanceId !== instanceId || grant.instance_id !== instanceId || grant.origin !== origin || grant.revoked_at ||
      !equalProof(grant.code_challenge, challenge) || !equalProof(grant.credential_digest, credentialDigest)) throw unavailableCode();
    if (grant.consumed_at) {
      try { return { ...sessionReceipt(await sessionByDigest(tx, credentialDigest, origin)), recovered: true }; }
      catch (error) { if (error instanceof ApiError && error.status === 401) throw unavailableCode(); throw error; }
    }
    if (!grant.fresh) throw unavailableCode();
    // Candidate credentials are independent cryptographic random bytes generated
    // by the trusted extension before approval; only their bound digest is stored.
    const collision = await tx`SELECT id FROM sessions WHERE credential_digest=${credentialDigest}`;
    if (collision[0]) throw unavailableCode();
    const rows = await tx`INSERT INTO sessions(user_id,credential_digest,kind,extension_authorization_id,expires_at)
      VALUES (${grant.actor_id},${credentialDigest},'extension',${grant.id},clock_timestamp()+${EXTENSION_SESSION_DAYS}*interval '1 day') RETURNING id::text`;
    const consumed = await tx`UPDATE extension_authorizations SET consumed_at=clock_timestamp()
      WHERE id=${grant.id} AND expires_at>clock_timestamp() AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id`;
    if (!consumed[0]) throw unavailableCode();
    await audit(tx, grant.actor_id, null, grant.id, "extension.authorization.consumed");
    await audit(tx, grant.actor_id, null, rows[0].id, "extension.session.created");
    return sessionReceipt(await sessionByDigest(tx, credentialDigest, origin));
  });
}
async function organizations(db: SQL, auth: ExtensionSession, url: URL) {
  const q = (url.searchParams.get("q") || "").trim();
  const page = Number(url.searchParams.get("page") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid Organization pagination.");
  return await authenticatedMutation(db, auth, async tx => {
    // Count, page clamp and items share one statement snapshot of current memberships.
    const rows = await tx`WITH authorized AS (
      SELECT o.id::text,o.name,o.slug,m.role,o.internal_theme AS "internalTheme",o.internal_font_pair AS "internalFontPair" FROM organizations o
      JOIN organization_memberships m ON m.organization_id=o.id AND m.user_id=${auth.user_id}
    ), matched AS (SELECT * FROM authorized WHERE position(lower(${q}) in lower(name))>0 OR position(lower(${q}) in lower(slug))>0),
    totals AS (SELECT (SELECT count(*)::int FROM authorized) AS "totalAll",count(*)::int AS total FROM matched),
    pagination AS (SELECT *,least(${page},greatest(1,ceil(total::numeric/${pageSize})::int)) AS page FROM totals)
    SELECT total,"totalAll",page,${pageSize}::int AS "pageSize",
      (SELECT coalesce(json_agg(items),'[]'::json) FROM (SELECT * FROM matched ORDER BY lower(name),id LIMIT ${pageSize} OFFSET ((SELECT page FROM pagination)-1)*${pageSize}) items) AS items
    FROM pagination`;
    await assertCurrentSession(tx, auth);
    return rows[0];
  });
}
export async function extensionRoutes(db: SQL, storage: MediaStorage, request: Request, portalAuth: Session | null, configuredOrigin?: string, finishService?: Partial<CaptureFinishService> | null): Promise<Response | null> {
  const url = new URL(request.url);
  const discovery = url.pathname === "/.well-known/ossie";
  if (!discovery && !url.pathname.startsWith("/api/extension/")) return null;
  const headers = extensionHeaders(request);
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers });
  try {
    const origin = extensionOrigin(request, configuredOrigin);
    const identity = (await db`SELECT id::text FROM deployment_identity WHERE singleton=true`)[0].id;
    if (discovery) {
      if (request.method !== "GET") throw new ApiError(404, "This endpoint is unavailable.");
      headers.set("Access-Control-Allow-Origin", "*");
      return respond({ instance: { id: identity, origin, name: "Ossie" }, protocol: { major: 1 }, capabilities: { extensionSignIn: true, capture: true } });
    }
    if (/^\/api\/extension\/authorizations(?:\/|$)/.test(url.pathname)) return await extensionAuthorizationRoutes(db, request, portalAuth, identity, origin);
    const source = request.headers.get("origin");
    if (source && !headers.has("Access-Control-Allow-Origin")) throw new ApiError(403, "Submit extension requests from the extension.");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (url.pathname === "/api/extension/session/exchange" && request.method === "POST") {
      const result = await exchange(db, request, identity, origin);
      return respond(result, "recovered" in result ? 200 : 201);
    }
    const credentialDigest = extensionDigest(bearer(request));
    if (url.pathname === "/api/extension/session" && request.method === "GET" || url.pathname === "/api/extension/session/signout" && request.method === "POST") {
      if (request.method === "POST") await extensionBody(request);
      return respond(await db.begin(async tx => {
        await candidateLock(tx, credentialDigest);
        const auth = await sessionByDigest(tx, credentialDigest, origin);
        if (request.method === "GET") return sessionReceipt(auth);
        await tx`DELETE FROM sessions WHERE id=${auth.id}`;
        await audit(tx, auth.user_id, null, auth.id, "extension.session.revoked");
        return { signedOut: true };
      }));
    }
    const auth = await db.begin(tx => sessionByDigest(tx, credentialDigest, origin));
    const stepScreenshot = await stepScreenshotCaptureRoutes(db, storage, request, auth, identity, origin);
    if (stepScreenshot) { for (const [key, value] of headers) stepScreenshot.headers.set(key, value); return stepScreenshot; }
    const redaction = await captureRedactionRoutes(db, storage, request, auth, identity, origin);
    if (redaction) { for (const [key, value] of headers) redaction.headers.set(key, value); return redaction; }
    const preview = await capturePreviewRoutes(db, storage, request, auth, identity, origin);
    if (preview) {
      for (const [key, value] of headers) preview.headers.set(key, value);
      if (headers.has('Access-Control-Allow-Origin')) preview.headers.set('Access-Control-Expose-Headers', 'X-Ossie-Source-Width, X-Ossie-Source-Height');
      return preview;
    }
    const recents = await recentContentRoutes(db, request, auth);
    if (recents) { for (const [key, value] of headers) recents.headers.set(key, value); return recents; }
    const finish = await captureFinishRoutes(db, storage, request, auth, identity, origin, finishService);
    if (finish) { for (const [key, value] of headers) finish.headers.set(key, value); return finish; }
    const finishReview = await captureFinishReviewRoutes(request, auth, (actor, sessionId, signal) => readCaptureFinishReview(db, actor, sessionId, identity, origin, signal));
    if (finishReview) { for (const [key, value] of headers) finishReview.headers.set(key, value); return finishReview; }
    const capture = await captureRoutes(db, storage, request, auth, identity, origin, finishService);
    if (capture) { for (const [key, value] of headers) capture.headers.set(key, value); return capture; }
    const destinations = await captureDestinationCollectionRoutes(request, auth, (target, actor) => contentRoutes(db, target, actor, origin));
    if (destinations) { for (const [key, value] of headers) destinations.headers.set(key, value); return destinations; }
    const destinationReview = await captureDestinationReviewRoutes(request, auth,
      (actor, projectId, destination, signal) => readCaptureReviewSource(db, actor, projectId, destination, signal));
    if (destinationReview) { for (const [key, value] of headers) destinationReview.headers.set(key, value); return destinationReview; }
    const choices = await captureDestinationChoiceRoutes(request, auth,
      (actor, projectId, target, signal) => readCaptureReviewSource(db, actor, projectId, target, signal));
    if (choices) { for (const [key, value] of headers) choices.headers.set(key, value); return choices; }
    if (url.pathname === "/api/extension/organizations" && request.method === "GET") return respond(await organizations(db, auth, url));
    const organization = /^\/api\/extension\/organizations\/([^/]+)$/.exec(url.pathname);
    if (organization && request.method === "GET") {
      const id = requiredId(organization[1]!);
      return respond(await authenticatedMutation(db, auth, async tx => {
        await tx`SELECT id FROM organizations WHERE id=${id} FOR UPDATE`;
        const rows = await tx`SELECT o.id::text,o.name,o.slug,m.role,o.internal_theme AS "internalTheme",o.internal_font_pair AS "internalFontPair" FROM organizations o
          JOIN organization_memberships m ON m.organization_id=o.id AND m.user_id=${auth.user_id} WHERE o.id=${id} FOR UPDATE OF m`;
        await assertCurrentSession(tx, auth);
        if (!rows[0]) throw new ApiError(404, "This Organization is unavailable.");
        return { organization: rows[0] };
      }));
    }
    if (request.method === "GET" && (/^\/api\/extension\/organizations\/[^/]+\/projects$/.test(url.pathname) || /^\/api\/extension\/projects\/[^/]+$/.test(url.pathname))) {
      // Only these GET routes are delegated. Extension credentials never enter
      // arbitrary portal administration, creation or settings handlers.
      if (url.searchParams.has("status") && url.searchParams.get("status") !== "active") throw new ApiError(422, "Choose active capture destinations.");
      const target = new URL(url); target.pathname = target.pathname.replace("/api/extension/", "/api/");
      const response = await projectRoutes(db, new Request(target, { method: "GET" }), auth, origin);
      if (response) { for (const [key, value] of headers) response.headers.set(key, value); return response; }
    }
    throw new ApiError(404, "This extension endpoint is unavailable.");
  } catch (error) {
    if (error instanceof ApiError) return respond({ error: error.message, ...(error.fields ? { fields: error.fields } : {}), ...error.data }, error.status);
    return respond({ error: "Ossie could not complete this request. Try again." }, 503);
  }
}
