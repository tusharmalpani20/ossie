import { mcpConnectionResource } from "./access-credentials";

const metadataPath = /^\/\.well-known\/oauth-protected-resource\/mcp\/connections\/([0-7][0-9A-HJKMNP-TV-Z]{25})$/;
const issuerMetadataPath = "/.well-known/oauth-authorization-server/mcp/oauth";

export function mcpDiscovery(request: Request, configuredOrigin: string): Response | null {
  const { pathname } = new URL(request.url);
  if (pathname === "/mcp" || pathname === "/mcp/") {
    const setup = new URL("/account/agent-connections", configuredOrigin).href;
    const headers = { "Cache-Control": "no-store" };
    if (request.method === "GET" && request.headers.get("accept")?.includes("text/html")) {
      return new Response(null, { status: 303, headers: { ...headers, Location: setup } });
    }
    return Response.json({ error: "Copy your connection-specific MCP URL from Agent Connections.", setup },
      { status: 404, headers });
  }
  const resourceMatch = metadataPath.exec(pathname);
  if (!resourceMatch && pathname !== issuerMetadataPath) return null;
  const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
  const issuer = new URL("/mcp/oauth", configuredOrigin).href;
  if (resourceMatch) {
    // Discovery is intentionally generic. It does not look up any connection
    // or reveal whether the locator exists, belongs to a user, or was revoked.
    return Response.json({
      resource: mcpConnectionResource(configuredOrigin, resourceMatch[1]),
      authorization_servers: [issuer],
      bearer_methods_supported: ["header"],
      scopes_supported: ["mcp", "offline_access"],
    }, { headers });
  }
  return Response.json({
    issuer, authorization_endpoint: `${issuer}/oauth2/authorize`,
    token_endpoint: `${issuer}/oauth2/token`, registration_endpoint: `${issuer}/oauth2/register`,
    revocation_endpoint: `${issuer}/oauth2/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
    scopes_supported: ["mcp", "offline_access"],
    client_id_metadata_document_supported: true,
  }, { headers });
}

export function mcpBearerChallenge(configuredOrigin: string, connectionId: string) {
  const resource = new URL(mcpConnectionResource(configuredOrigin, connectionId));
  const metadata = new URL(`/.well-known/oauth-protected-resource${resource.pathname}`, configuredOrigin);
  return new Response(null, {
    status: 401,
    headers: { "Cache-Control": "no-store", "WWW-Authenticate": `Bearer resource_metadata="${metadata.href}", scope="mcp"` },
  });
}
