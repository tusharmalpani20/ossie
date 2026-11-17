import { createHash } from "node:crypto";
import type { BetterAuthOptions } from "better-auth";
import { oauthProvider } from "@better-auth/oauth-provider";
import type { Pool } from "pg";

export const oauthTables = {
  user: "mcp_oauth_users",
  session: "mcp_oauth_sessions",
  account: "mcp_oauth_accounts",
  verification: "mcp_oauth_verifications",
  oauthClient: "mcp_oauth_clients",
  oauthConsent: "mcp_oauth_consents",
  oauthAccessToken: "mcp_oauth_access_tokens",
  oauthRefreshToken: "mcp_oauth_refresh_tokens",
  oauthResource: "mcp_oauth_resources",
  oauthClientResource: "mcp_oauth_client_resources",
} as const;

export const oauthCredentialDigest = (credential: string) => createHash("sha256").update(credential).digest("hex");

const model = (key: keyof typeof oauthTables) => ({ modelName: oauthTables[key] });

/** The provider stores delegated OAuth state separately from Ossie login. */
export function mcpOAuthOptions(
  database: Pool,
  origin: string,
  secret: string,
  resources: string[],
): BetterAuthOptions {
  return {
    database, baseURL: origin, basePath: "/mcp/oauth", secret,
    user: model("user"), session: { ...model("session"), disableSessionRefresh: true },
    account: model("account"), verification: model("verification"),
    emailAndPassword: { enabled: false },
    plugins: [oauthProvider({
      loginPage: "/signin", consentPage: "/account/agent-connections/consent",
      disableJwtPlugin: true, storeTokens: { hash: oauthCredentialDigest }, scopes: ["mcp", "offline_access"],
      grantTypes: ["authorization_code", "refresh_token"],
      accessTokenExpiresIn: 15 * 60, refreshTokenExpiresIn: 30 * 86_400, codeExpiresIn: 5 * 60,
      allowDynamicClientRegistration: true, allowUnauthenticatedClientRegistration: true,
      clientRegistrationAllowedScopes: ["mcp", "offline_access"],
      clientRegistrationDefaultResources: resources, clientRegistrationAllowedResources: resources,
      resources,
      schema: {
        oauthClient: model("oauthClient"), oauthConsent: model("oauthConsent"),
        oauthAccessToken: model("oauthAccessToken"), oauthRefreshToken: model("oauthRefreshToken"),
        oauthResource: model("oauthResource"), oauthClientResource: model("oauthClientResource"),
      },
    })],
  };
}
