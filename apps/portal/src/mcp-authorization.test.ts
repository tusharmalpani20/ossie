import { expect, test } from "bun:test";
import { mcpAuthorizationResume, mcpConsentInteraction, mcpConsentRedirect, mcpConsentPath, mcpSignInPath } from "./mcp-authorization";

test("MCP sign-in resumes the exact local OAuth request and rejects unsafe or ambiguous targets", () => {
  const origin = "https://ossie.example";
  const params = new URLSearchParams({ client_id: "client", redirect_uri: "https://client.example/callback",
    resource: origin + "/mcp/connections/example", code_challenge: "pkce", code_challenge_method: "S256", response_type: "code" });
  const request = "/mcp/oauth/oauth2/authorize?" + params;
  const entry = (resume: string) => mcpSignInPath + "?resume=" + encodeURIComponent(resume);
  expect(mcpAuthorizationResume(entry(request), origin)).toBe(origin + request);
  for (const target of [origin + request, "//foreign.example" + request, "/mcp/oauth/oauth2/token", request + "#fragment",
    request + "&client_id=second", request.replace("S256", "plain"), request.replace("response_type=code", "response_type=token")]) {
    expect(mcpAuthorizationResume(entry(target), origin)).toBeUndefined();
  }
  expect(mcpAuthorizationResume(entry(request) + "&resume=duplicate", origin)).toBeUndefined();
  const id = crypto.randomUUID();
  expect(mcpConsentInteraction(mcpConsentPath + "?interaction=" + id, origin)).toBe(id);
  expect(mcpConsentInteraction(mcpConsentPath + "?interaction=" + id + "&interaction=" + id, origin)).toBeUndefined();
});

test("MCP consent browser redirects require the displayed recipient and the selected outcome", () => {
  const client = { name: "Test assistant", redirectHost: "client.example", redirectScheme: "https" };
  const base = "https://client.example/callback";
  expect(mcpConsentRedirect(base + "?code=once", client, true)).toBe(base + "?code=once");
  expect(mcpConsentRedirect(base + "?error=access_denied", client, false)).toBe(base + "?error=access_denied");
  for (const target of [base, base + "?code=one&code=two", base + "?error=access_denied", base + "?code=once#fragment",
    "https://foreign.example?code=once", "https://user@client.example?code=once", "//client.example?code=once"]) {
    expect(mcpConsentRedirect(target, client, true)).toBeUndefined();
  }
  expect(mcpConsentRedirect("javascript:alert(1)?code=once", { ...client, redirectHost: null, redirectScheme: "javascript" }, true)).toBeUndefined();
});
