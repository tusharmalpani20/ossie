import type { SQL, TransactionSQL } from "bun";
import { createAuthorizedMcpRouter, type RegisterMcpResources, type ToolBinding } from "@ossie/mcp/server";
import { toolPolicies, type ToolId } from "@ossie/mcp/policy";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { mcpBearerChallenge } from "./discovery";

const resourcePath = /^\/mcp\/connections\/([0-7][0-9A-HJKMNP-TV-Z]{25})$/;
const outputChunkSize = 64 * 1024;
const maxConcurrent = 64;
const maxPerAccount = 8;
const deadlineMs = 60_000;
const privateHeaders = { "Cache-Control": "no-store" };

async function listVisibleTools(tx: TransactionSQL, authority: LockedMcpAuthority) {
  const policy = effectiveMcpPolicy(authority);
  const candidates = policy.tools.filter(id => {
    const rule = toolPolicies[id];
    return rule.require.every(capability => policy.capabilities.includes(capability)) &&
      (!("anySource" in rule) || rule.anySource.some(capability => policy.capabilities.includes(capability)));
  });
  if (!candidates.some(id => "managesProject" in toolPolicies[id])) return new Set<ToolId>(candidates);
  const selected = policy.projects.mode === "selected" ? JSON.stringify(policy.projects.projectIds) : null;
  const [entry] = await tx`SELECT EXISTS (
    SELECT 1 FROM projects p
    JOIN organization_memberships om ON om.organization_id=p.organization_id AND om.user_id=${authority.userId}
    LEFT JOIN project_memberships pm ON pm.project_id=p.id AND pm.user_id=${authority.userId}
    WHERE p.organization_id=${policy.organizationId} AND p.deleted_at IS NULL
      AND (om.role='admin' OR (p.owner_id=${authority.userId} AND pm.user_id IS NOT NULL))
      AND (${selected}::text IS NULL OR p.id::text IN (SELECT jsonb_array_elements_text(${selected}::text::jsonb)))
  ) AS permitted`;
  return new Set<ToolId>(candidates.filter(id => entry.permitted || !("managesProject" in toolPolicies[id])));
}

type OutputGuard = (tx: TransactionSQL, authority: LockedMcpAuthority) => Promise<void>;
export type McpResourceRequest = Parameters<typeof withMcpAuthority>[1] & {
  guardOutput(guard: OutputGuard): void;
  hasOtherAdmissions(): boolean;
};

function withRequestDeadline(request: Request, signal: AbortSignal) {
  if (!request.body) return { request: new Request(request, { signal }), cancel: () => {} };
  const reader = request.body.getReader();
  const cancel = () => {
    signal.removeEventListener("abort", cancel);
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel,
  }, { highWaterMark: 0 });
  const init = { signal, body, duplex: "half" as const };
  return { request: new Request(request, init), cancel };
}

export function createMcpResourceTransport(
  db: SQL, forOrigin: string, bindings: readonly ToolBinding<McpResourceRequest>[],
  registerResources?: RegisterMcpResources<McpResourceRequest>,
) {
  const canonical = new URL(forOrigin);
  const { origin } = canonical;
  const sdk = createAuthorizedMcpRouter(bindings, registerResources);
  const admissions = new Map<string, number>();
  const shutdown = new AbortController();
  let requests = 0;

  return {
    async fetch(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      if (!url.pathname.startsWith("/mcp/connections/")) return null;
      const connectionId = resourcePath.exec(url.pathname)?.[1];
      // The deployment proxy preserves Host on its HTTP hop. Only configured
      // origins determine resource audiences and redirects.
      const requestHost = new URL(`${canonical.protocol}//${url.host}`).host;
      if (!connectionId || url.search || requestHost !== canonical.host) return new Response(null, { status: 404, headers: privateHeaders });
      const source = request.headers.get("origin");
      if (source !== null && source !== origin) return new Response(null, { status: 403, headers: privateHeaders });
      if (shutdown.signal.aborted || requests >= maxConcurrent) return new Response(null, { status: 503, headers: privateHeaders });

      requests++;
      let ownerId: string | undefined;
      let releaseWithResponse = false;
      let released = false;
      let removeAbortListener: (() => void) | undefined;
      const release = () => {
        if (released) return;
        released = true;
        removeAbortListener?.();
        requests--;
        if (ownerId === undefined) return;
        const remaining = (admissions.get(ownerId) ?? 1) - 1;
        if (remaining) admissions.set(ownerId, remaining);
        else admissions.delete(ownerId);
      };
      const guards: OutputGuard[] = [];
      const principal: McpResourceRequest = {
        origin, connectionId, authorization: request.headers.get("authorization"),
        guardOutput: guard => { guards.push(guard); },
        hasOtherAdmissions: () => ownerId !== undefined && (admissions.get(ownerId) ?? 0) > 1,
      };
      try {
        const { userId, policy, lineage, visibleTools } = await withMcpAuthority(db, principal, async (tx, authority) => ({
          userId: authority.userId, policy: effectiveMcpPolicy(authority), lineage: authority.lineage,
          visibleTools: await listVisibleTools(tx, authority),
        }));
        const active = admissions.get(userId) ?? 0;
        if (active >= maxPerAccount) return new Response(null, { status: 429, headers: privateHeaders });
        ownerId = userId;
        admissions.set(ownerId, active + 1);
        const signal = AbortSignal.any([request.signal, shutdown.signal, AbortSignal.timeout(deadlineMs)]);
        const input = withRequestDeadline(request, signal);
        let response: Response;
        try {
          response = await sdk.fetch(input.request, {
            principal, visibleTools,
            authInfo: { token: "verified", clientId: lineage.kind === "oauth" ? lineage.clientId : lineage.credentialId, scopes: ["mcp"] },
          });
        } finally {
          input.cancel();
        }
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", privateHeaders["Cache-Control"]);
        if (!response.body) return new Response(null, { status: response.status, headers });
        headers.delete("Content-Length");

        const reader = response.body.getReader();
        let pending = new Uint8Array(0);
        const stop = (reason: unknown) => {
          release();
          void reader.cancel(reason).catch(() => {});
        };
        const snapshot = JSON.stringify(policy);
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const abort = () => {
              controller.error(signal.reason);
              stop(signal.reason);
            };
            if (signal.aborted) abort();
            else {
              signal.addEventListener("abort", abort, { once: true });
              removeAbortListener = () => signal.removeEventListener("abort", abort);
            }
          },
          async pull(controller) {
            try {
              if (!pending.byteLength) {
                const next = await reader.read();
                if (next.done) {
                  if (!signal.aborted) controller.close();
                  release();
                  return;
                }
                pending = next.value;
              }
              await withMcpAuthority(db, principal, async (tx, authority) => {
                if (JSON.stringify(effectiveMcpPolicy(authority)) !== snapshot) throw new ApiError(403, "This request is unavailable.");
                for (const guard of guards) await guard(tx, authority);
                await authority.assertCurrent(tx);
                signal.throwIfAborted();
                // The authority and tenant locks remain held during enqueue.
                controller.enqueue(pending.subarray(0, outputChunkSize));
                pending = pending.subarray(outputChunkSize);
              });
            } catch {
              if (!signal.aborted) controller.error(new Error("This MCP response is unavailable."));
              stop("MCP response unavailable");
            }
          },
          cancel: stop,
        }, { highWaterMark: 0 });
        releaseWithResponse = true;
        return new Response(stream, { status: response.status, headers });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return mcpBearerChallenge(origin, connectionId);
        return new Response(null, { status: 503, headers: privateHeaders });
      } finally {
        if (!releaseWithResponse) release();
      }
    },
    close() {
      shutdown.abort();
      return sdk.close();
    },
  };
}
