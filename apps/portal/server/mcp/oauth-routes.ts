import type { SQL } from "bun";
import type { Pool } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { cimd } from "@better-auth/cimd";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import { z } from "zod";
import { ApiError, jsonBody } from "../core";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { fetchCimdMetadata } from "./cimd-transport";
import { redeemApprovedOAuthCode, refreshApprovedOAuthGrant } from "./oauth-authority";
import { mcpOAuthOptions } from "./oauth-config";
import { linkOAuthClientResource, projectOAuthIdentity } from "./oauth-identities";
import { confirmOAuthInteraction, openOAuthInteraction, readOAuthInteraction } from "./oauth-interactions";
import { revokeMcpOAuthToken } from "./oauth-revocation";

const prefix = "/mcp/oauth/oauth2/";
const ownerConsent = /^\/api\/account\/agent-connections\/consent\/([0-9a-f-]{36})$/i;
const resourcePath = /^\/mcp\/connections\/([0-7][0-9A-HJKMNP-TV-Z]{25})$/;
const approvalInput = z.strictObject({ accept: z.boolean() });
const invalid = () => new ApiError(400, "Check the OAuth request.");
type Projected = NonNullable<Awaited<ReturnType<typeof projectOAuthIdentity>>>;

function connectionFromResource(origin: string, resource: string | null) {
  if (!resource) throw invalid();
  let url: URL;
  try { url = new URL(resource); } catch { throw invalid(); }
  const match = resourcePath.exec(url.pathname);
  if (!match || mcpConnectionResource(origin, match[1]) !== resource) throw invalid();
  return match[1];
}

async function boundedBody(request: Request) {
  if (Number(request.headers.get("content-length")) > 16_384) throw new ApiError(413, "The submitted data is too large.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const stream = request.body?.getReader();
  if (!stream) throw invalid();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  const cancel = () => { void stream.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await stream.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        cancel();
        throw new ApiError(413, "The submitted data is too large.");
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    stream.releaseLock();
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

function clientIdFromRequest(headers: Headers, body: URLSearchParams) {
  if (body.getAll("client_id").length > 1) throw invalid();
  const credential = headers.get("authorization");
  if (!credential) return body.get("client_id");
  const match = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(credential);
  if (!match || body.has("client_id")) throw invalid();
  try {
    const [id, rest] = Buffer.from(match[1], "base64").toString().split(":");
    if (rest === undefined) throw invalid();
    return decodeURIComponent(id.replaceAll("+", " "));
  } catch { throw invalid(); }
}

function safeOAuthError(error: unknown) {
  if (!(error instanceof ApiError) || error.status >= 500) throw error;
  const code = error.status === 401 ? "invalid_client" : "invalid_request";
  return Response.json({ error: code }, { status: error.status, headers: { "Cache-Control": "no-store" } });
}

async function normalizeRevocation(response: Response) {
  if (response.status !== 400) return response;
  const body = await response.clone().json().catch(() => null) as { error?: string; error_description?: string } | null;
  // The provider has validated the client by the time it reports these token
  // outcomes. RFC 7009 uses success for unknown or previously revoked tokens.
  if (body?.error === "invalid_request" && ["token not found", "Invalid access token", "refresh token revoked"].includes(body.error_description ?? "")) {
    return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
  return response;
}

export function createMcpOAuthRoutes(
  db: SQL, providerDb: Pool, origin: string, secret: string,
  fetchClientMetadataResource: ClientMetadataResourceFetch = fetchCimdMetadata,
) {
  const identity = new AsyncLocalStorage<Projected>();
  const registrationInterval = 60_000;
  let registrationWindow = 0;
  let registrationAttempts = 0;
  let registering = 0;
  let authorizing = 0;
  const options = mcpOAuthOptions(providerDb, origin, secret);
  const auth = betterAuth({
    ...options,
    plugins: [...options.plugins ?? [], cimd({
      fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28",
      metadataFetchPolicy: {
        minimumFetchInterval: 1, maximumConcurrentFetches: 16, maximumConcurrentFetchesPerOrigin: 4,
        maximumFetchesPerMinute: 120, maximumFetchesPerOriginPerMinute: 30,
      },
      async onClientCreated({ client }) {
        const projected = identity.getStore();
        if (projected) await linkOAuthClientResource(db, client.clientId, projected.resource);
      },
    })],
    hooks: {
      before: createAuthMiddleware(async ctx => {
        if (ctx.path !== "/oauth2/authorize" && ctx.path !== "/oauth2/consent") return;
        const projected = identity.getStore();
        if (!projected) return;
        return { context: { context: { session: { user: projected.user, session: projected.session } } } };
      }),
    },
  });

  async function register(request: Request, url: URL) {
    const now = Date.now();
    if (now >= registrationWindow) {
      registrationWindow = now + registrationInterval;
      registrationAttempts = 0;
    }
    if (registering >= 8 || registrationAttempts >= 60) {
      return Response.json({ error: "temporarily_unavailable" }, {
        status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(Math.max(1, Math.ceil((registrationWindow - now) / 1000))) },
      });
    }
    registrationAttempts++;
    registering++;
    try {
      const contentType = request.headers.get("content-type");
      if (contentType?.split(";")[0] !== "application/json") throw invalid();
      const headers = new Headers({ "Content-Type": contentType });
      const authHeader = request.headers.get("authorization");
      if (authHeader) headers.set("Authorization", authHeader);
      return await auth.handler(new Request(url, { method: "POST", headers, body: await boundedBody(request) }));
    } finally {
      registering--;
    }
  }

  async function authorize(request: Request, url: URL) {
    if (url.searchParams.getAll("resource").length !== 1 || url.search.length > 8192) throw invalid();
    const connectionId = connectionFromResource(origin, url.searchParams.get("resource"));
    const [clientId, extraClient] = url.searchParams.getAll("client_id");
    if (!clientId || clientId.length > 255 || extraClient !== undefined ||
      url.searchParams.get("code_challenge_method") !== "S256" || !url.searchParams.get("code_challenge")) throw invalid();
    function signIn(switchAccount = false) {
      const signIn = new URL("/account/agent-connections/sign-in", origin);
      signIn.searchParams.set("resume", url.pathname + url.search);
      if (switchAccount) signIn.searchParams.set("switch", "1");
      return Response.redirect(signIn, 303);
    }
    const actor = await readPortalSession(db, request);
    if (!actor) return signIn();
    const projected = await projectOAuthIdentity(db, request, origin, connectionId, clientId).catch(error => {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    });
    if (!projected) return signIn(true);
    // Never use provider-wide remembered consent as approval for a connection.
    url.searchParams.set("prompt", "consent");
    const response = await identity.run(projected, () => auth.handler(new Request(url, { headers: request.headers })));
    const location = response.headers.get("location");
    if (!location || !response.status.toString().startsWith("3")) return response;
    const next = new URL(location, origin);
    if (next.origin !== origin || next.pathname !== "/account/agent-connections/consent") return response;
    const interaction = await openOAuthInteraction(db, actor, origin, secret, connectionId, next.searchParams.toString(), projected);
    const consent = new URL(next.pathname, origin);
    consent.searchParams.set("interaction", interaction);
    return Response.redirect(consent, 303);
  }

  async function portalConsent(request: Request, interactionId: string) {
    if (!z.uuid().safeParse(interactionId).success) throw invalid();
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to continue.");
    const details = await readOAuthInteraction(db, actor, interactionId);
    const headers = { "Cache-Control": "no-store" };
    if (request.method === "GET") return Response.json(details, { headers });
    if (request.method !== "POST") throw new ApiError(405, "This request method is unavailable.");
    if (details.status !== "ready") throw new ApiError(404, "This OAuth approval is unavailable.");
    const parsed = approvalInput.safeParse(await jsonBody(request, origin));
    if (!parsed.success) throw invalid();
    const projected = await projectOAuthIdentity(db, request, origin, details.connection.id);
    if (!projected) throw invalid();
    const redirect = await confirmOAuthInteraction(db, actor, origin, interactionId, parsed.data.accept,
      async (oauth_query, accept) => {
        const approved = await identity.run(projected, () => auth.handler(new Request(
          new URL(prefix + "consent", origin), {
            method: "POST", headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ oauth_query, accept }),
          },
        )));
        if (!approved.ok) throw invalid();
        const result = await approved.json() as { url?: unknown };
        if (typeof result.url !== "string") throw invalid();
        return result.url;
      });
    return Response.json({ redirect }, { headers });
  }

  return async (request: Request): Promise<Response | null> => {
    const incoming = new URL(request.url);
    const ownConsent = ownerConsent.exec(incoming.pathname);
    if (!incoming.pathname.startsWith(prefix) && !ownConsent) return null;
    if (ownConsent) return portalConsent(request, ownConsent[1]);
    const url = new URL(incoming.pathname + incoming.search, origin);
    const endpoint = url.pathname.slice(prefix.length);
    try {
      if (endpoint === "authorize" && request.method === "GET") {
        if (authorizing >= 64) return Response.json({ error: "temporarily_unavailable" },
          { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "1" } });
        authorizing++;
        try { return await authorize(request, url); }
        finally { authorizing--; }
      }
      if (request.method !== "POST" || !["register", "token", "revoke"].includes(endpoint)) {
        return Response.json({ error: "invalid_request" }, { status: 404 });
      }
      if (endpoint === "register") return await register(request, url);
      const text = await boundedBody(request);
      const forwardedHeaders = new Headers();
      for (const name of ["content-type", "authorization"] as const) {
        const value = request.headers.get(name);
        if (value) forwardedHeaders.set(name, value);
      }
      const prepared = new Request(url, { method: "POST", headers: forwardedHeaders, body: text });
      if (forwardedHeaders.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") throw invalid();
      const form = new URLSearchParams(text);
      const clientId = clientIdFromRequest(request.headers, form);
      if (endpoint === "revoke") {
        const token = form.get("token")?.replace(/^Bearer +/i, "");
        if (!clientId || !token || token.length > 2048 || form.getAll("token").length !== 1 ||
          form.getAll("token_type_hint").length > 1) throw invalid();
        return await revokeMcpOAuthToken(db, token, clientId, form.get("token_type_hint"), async recognized => {
          if (recognized) return normalizeRevocation(await auth.handler(prepared));
          form.set("token", crypto.randomUUID());
          const unknown = new Request(url, { method: "POST", headers: forwardedHeaders, body: form.toString() });
          return normalizeRevocation(await auth.handler(unknown));
        });
      }
      for (const key of ["grant_type", "code", "refresh_token", "resource"]) {
        if (form.getAll(key).length > 1) throw invalid();
      }
      const resource = form.get("resource");
      if (!clientId || !resource) throw invalid();
      connectionFromResource(origin, resource);
      const redeem = async () => {
        const response = await auth.handler(prepared);
        if (!response.ok) return { response };
        const data = await response.clone().json() as { access_token?: unknown };
        return { response, accessToken: typeof data.access_token === "string" ? data.access_token : undefined };
      };
      const code = form.get("code");
      const refreshToken = form.get("refresh_token");
      if (form.get("grant_type") === "authorization_code" && code) {
        return await redeemApprovedOAuthCode(db, { code, resource, clientId }, redeem);
      }
      if (form.get("grant_type") === "refresh_token" && refreshToken) {
        return await refreshApprovedOAuthGrant(db, { refreshToken, resource, clientId }, redeem);
      }
      throw invalid();
    } catch (error) {
      return safeOAuthError(error);
    }
  };
}
