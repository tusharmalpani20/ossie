import { expect, test } from "bun:test";
import { mcpBearerChallenge, mcpDiscovery } from "./discovery";

test("discovery and bearer challenges identify only the canonical resource and issuer", async () => {
  const origin = "https://ossie.example";
  const id = "01M00000000000000000000000";
  const metadata = `/.well-known/oauth-protected-resource/mcp/connections/${id}`;
  const response = mcpDiscovery(new Request(`http://127.0.0.1:4000${metadata}`, {
    headers: { "X-Forwarded-Host": "different.example" },
  }), origin)!;
  expect(await response.json()).toEqual({
    resource: `${origin}/mcp/connections/${id}`, authorization_servers: [`${origin}/mcp/oauth`],
    bearer_methods_supported: ["header"], scopes_supported: ["mcp", "offline_access"],
  });
  expect(mcpBearerChallenge(origin, id).headers.get("WWW-Authenticate")).toBe(
    `Bearer resource_metadata="${origin}${metadata}", scope="mcp"`,
  );
  const issuer = mcpDiscovery(new Request(origin + "/.well-known/oauth-authorization-server/mcp/oauth"), origin)!;
  expect(await issuer.json()).toMatchObject({
    issuer: origin + "/mcp/oauth", code_challenge_methods_supported: ["S256"],
    grant_types_supported: ["authorization_code", "refresh_token"],
  });
  const base = mcpDiscovery(new Request(origin + "/mcp"), origin)!;
  expect(base.status).toBe(404);
  expect(await base.json()).toMatchObject({ setup: origin + "/account/agent-connections" });
  const browser = mcpDiscovery(new Request(origin + "/mcp", { headers: { accept: "text/html" } }), origin)!;
  expect(browser.status).toBe(303);
  expect(browser.headers.get("location")).toBe(origin + "/account/agent-connections");
});
