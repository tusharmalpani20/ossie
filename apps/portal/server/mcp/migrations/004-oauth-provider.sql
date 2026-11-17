-- Schema compiled from Better Auth / OAuth Provider 1.7.25, with Ossie ownership constraints appended.
create table "mcp_oauth_users" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "mcp_oauth_sessions" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "mcp_oauth_users" ("id") on delete cascade);

create table "mcp_oauth_accounts" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "mcp_oauth_users" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table "mcp_oauth_verifications" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "mcp_oauth_clients" ("id" text not null primary key, "clientId" text not null unique, "clientSecret" text, "clientDiscoveryId" text, "disabled" boolean, "skipConsent" boolean, "enableEndSession" boolean, "subjectType" text, "scopes" jsonb, "clientCredentialsScopes" jsonb, "userId" text references "mcp_oauth_users" ("id") on delete cascade, "createdAt" timestamptz, "updatedAt" timestamptz, "name" text, "uri" text, "icon" text, "contacts" jsonb, "tos" text, "policy" text, "softwareId" text, "softwareVersion" text, "softwareStatement" text, "redirectUris" jsonb not null, "postLogoutRedirectUris" jsonb, "backchannelLogoutUri" text, "backchannelLogoutSessionRequired" boolean, "tokenEndpointAuthMethod" text, "applicationType" text, "jwks" text, "jwksUri" text, "grantTypes" jsonb, "responseTypes" jsonb, "requirePKCE" boolean, "dpopBoundAccessTokens" boolean, "referenceId" text, "metadata" jsonb);

create table "mcp_oauth_resources" ("id" text not null primary key, "identifier" text not null unique, "name" text not null, "accessTokenTtl" integer, "refreshTokenTtl" integer, "signingAlgorithm" text, "signingKeyId" text, "allowedScopes" jsonb, "customClaims" jsonb, "dpopBoundAccessTokensRequired" boolean, "disabled" boolean, "createdAt" timestamptz, "updatedAt" timestamptz, "policyVersion" integer, "metadata" jsonb);

create table "mcp_oauth_client_resources" ("id" text not null primary key, "clientId" text not null references "mcp_oauth_clients" ("clientId") on delete cascade, "resourceId" text not null references "mcp_oauth_resources" ("identifier") on delete cascade, "metadata" jsonb, "createdAt" timestamptz);

create table "mcp_oauth_refresh_tokens" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "mcp_oauth_clients" ("clientId") on delete cascade, "sessionId" text references "mcp_oauth_sessions" ("id") on delete set null, "userId" text not null references "mcp_oauth_users" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "expiresAt" timestamptz not null, "createdAt" timestamptz not null, "revoked" timestamptz, "rotatedAt" timestamptz, "rotationReplayResponse" text, "rotationReplayExpiresAt" timestamptz, "authTime" timestamptz, "confirmation" jsonb, "scopes" jsonb not null);

create table "mcp_oauth_access_tokens" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "mcp_oauth_clients" ("clientId") on delete cascade, "sessionId" text references "mcp_oauth_sessions" ("id") on delete set null, "userId" text references "mcp_oauth_users" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "refreshId" text references "mcp_oauth_refresh_tokens" ("id") on delete cascade, "expiresAt" timestamptz not null, "createdAt" timestamptz not null, "revoked" timestamptz, "confirmation" jsonb, "scopes" jsonb not null);

create table "mcp_oauth_consents" ("id" text not null primary key, "clientId" text not null references "mcp_oauth_clients" ("clientId") on delete cascade, "userId" text references "mcp_oauth_users" ("id") on delete cascade, "referenceId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "scopes" jsonb not null, "createdAt" timestamptz not null, "updatedAt" timestamptz not null);

create table "oauthClientAssertion" ("id" text not null primary key, "expiresAt" timestamptz not null);

create index "mcp_oauth_sessions_userId_idx" on "mcp_oauth_sessions" ("userId");

create index "mcp_oauth_accounts_userId_idx" on "mcp_oauth_accounts" ("userId");

create index "mcp_oauth_verifications_identifier_idx" on "mcp_oauth_verifications" ("identifier");

create index "mcp_oauth_clients_userId_idx" on "mcp_oauth_clients" ("userId");

create index "mcp_oauth_client_resources_clientId_idx" on "mcp_oauth_client_resources" ("clientId");

create index "mcp_oauth_client_resources_resourceId_idx" on "mcp_oauth_client_resources" ("resourceId");

create index "mcp_oauth_refresh_tokens_clientId_idx" on "mcp_oauth_refresh_tokens" ("clientId");

create index "mcp_oauth_refresh_tokens_sessionId_idx" on "mcp_oauth_refresh_tokens" ("sessionId");

create index "mcp_oauth_refresh_tokens_userId_idx" on "mcp_oauth_refresh_tokens" ("userId");

create index "mcp_oauth_refresh_tokens_authorizationCodeId_idx" on "mcp_oauth_refresh_tokens" ("authorizationCodeId");

create index "mcp_oauth_access_tokens_clientId_idx" on "mcp_oauth_access_tokens" ("clientId");

create index "mcp_oauth_access_tokens_sessionId_idx" on "mcp_oauth_access_tokens" ("sessionId");

create index "mcp_oauth_access_tokens_userId_idx" on "mcp_oauth_access_tokens" ("userId");

create index "mcp_oauth_access_tokens_authorizationCodeId_idx" on "mcp_oauth_access_tokens" ("authorizationCodeId");

create index "mcp_oauth_access_tokens_refreshId_idx" on "mcp_oauth_access_tokens" ("refreshId");

create index "mcp_oauth_consents_clientId_idx" on "mcp_oauth_consents" ("clientId");

create index "mcp_oauth_consents_userId_idx" on "mcp_oauth_consents" ("userId");

create unique index "mcp_oauth_client_resources_clientId_resourceId_uidx" on "mcp_oauth_client_resources" ("clientId", "resourceId");

-- Provider subjects represent delegated access, not interactive login accounts.
CREATE TABLE mcp_oauth_subject_bindings (
 subject_id text PRIMARY KEY REFERENCES mcp_oauth_users(id) ON DELETE CASCADE,
 connection_id ulid NOT NULL,
 owner_id ulid NOT NULL,
 UNIQUE (connection_id,owner_id),
 FOREIGN KEY (connection_id,owner_id) REFERENCES mcp_connections(id,owner_id) ON DELETE CASCADE
);
CREATE TABLE mcp_oauth_portal_bindings (
 provider_session_id text PRIMARY KEY REFERENCES mcp_oauth_sessions(id) ON DELETE CASCADE,
 portal_session_id ulid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX mcp_oauth_portal_bindings_session_idx ON mcp_oauth_portal_bindings(portal_session_id);
