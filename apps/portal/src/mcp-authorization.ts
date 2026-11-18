import { z } from "zod";
import { connectionPolicy } from "@ossie/mcp/contracts";

export const mcpSignInPath = "/account/agent-connections/sign-in";
export const mcpConsentPath = "/account/agent-connections/consent";
const authorizationEndpoint = "/mcp/oauth/oauth2/authorize";
const requiredOAuthParams = ["client_id", "resource", "redirect_uri", "code_challenge", "code_challenge_method", "response_type"];

function routeUrl(route: string, origin: string) {
  try {
    const url = new URL(route, origin);
    if (url.origin === origin && !url.hash) return url;
  } catch { /* Invalid route. */ }
}

/** Resume only the same-origin authorization request created by the portal. */
export function mcpAuthorizationResume(route: string, origin: string) {
  const entry = routeUrl(route, origin);
  if (entry?.pathname !== mcpSignInPath) return;
  const [value, duplicate] = entry.searchParams.getAll("resume");
  if (!value || duplicate !== undefined || value.length > 8192 + authorizationEndpoint.length ||
      !value.startsWith(authorizationEndpoint + "?") || /[#\u0000-\u0020\u007f]/u.test(value)) return;
  const destination = routeUrl(value, origin);
  if (destination?.pathname !== authorizationEndpoint ||
      !requiredOAuthParams.every(key => destination.searchParams.getAll(key).length === 1 && destination.searchParams.get(key)) ||
      destination.searchParams.get("code_challenge_method") !== "S256" ||
      destination.searchParams.get("response_type") !== "code") return;
  return destination.href;
}

export function mcpConsentInteraction(route: string, origin: string) {
  const url = routeUrl(route, origin);
  if (url?.pathname !== mcpConsentPath) return;
  const [value, duplicate] = url.searchParams.getAll("interaction");
  if (duplicate === undefined && z.uuid().safeParse(value).success) return value;
}

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const label = z.string().min(1).max(255);
export const mcpConsentDetails = z.object({
  status: z.literal("ready"),
  id: z.uuid(),
  resource: z.string().max(2048),
  client: z.object({
    name: z.string().max(255).nullable(),
    redirectHost: z.string().max(255).nullable(),
    redirectScheme: z.string().regex(/^[a-z][a-z0-9+.-]*$/).max(255),
  }),
  organization: z.object({ id, name: label, role: z.enum(["admin", "member"]) }),
  projects: z.array(z.object({ id, name: label })).max(1000),
  connection: z.object({ id, name: label, policy: connectionPolicy }),
});
export type McpConsentDetails = z.infer<typeof mcpConsentDetails>;
export const mcpConsentResponse = z.discriminatedUnion("status", [mcpConsentDetails, z.object({ status: z.literal("answered") })]);

const unsafeSchemes = ["about:", "blob:", "data:", "file:", "ftp:", "javascript:", "mailto:", "tel:", "vbscript:", "ws:", "wss:"];

/** The server verifies the registered URI, state and exact callback path. */
export function mcpConsentRedirect(raw: unknown, client: McpConsentDetails["client"], accept: boolean) {
  if (typeof raw !== "string" || raw.length > 8192) return;
  try {
    const url = new URL(raw);
    if (url.protocol !== client.redirectScheme + ":" || url.host !== (client.redirectHost || "") ||
        unsafeSchemes.includes(url.protocol) || url.username || url.password || url.hash) return;
    if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return;
    const outcome = accept ? "code" : "error";
    if (!url.searchParams.get(outcome) || url.searchParams.getAll(outcome).length !== 1 ||
        url.searchParams.has(accept ? "error" : "code")) return;
    return url.href;
  } catch { /* Invalid callback. */ }
}
