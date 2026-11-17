CREATE TABLE mcp_connections (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),
 owner_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 organization_id ulid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
 agent_label text NOT NULL CHECK (length(btrim(agent_label)) BETWEEN 1 AND 120),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 policy_version integer NOT NULL DEFAULT 1 CHECK (policy_version > 0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz,
 UNIQUE (id, owner_id)
);
CREATE INDEX mcp_connections_owner_idx ON mcp_connections(owner_id, created_at, id);

-- One row represents a delegated authorization independently of access-token
-- rotation. PATs have their own authorization and never need an OAuth grant.
CREATE TABLE mcp_authorizations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),
 connection_id ulid NOT NULL,
 owner_id ulid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('oauth', 'pat')),
 resource text NOT NULL CHECK (length(resource) BETWEEN 1 AND 2048),
 oauth_client_id text CHECK (length(oauth_client_id) BETWEEN 1 AND 2048),
 oauth_family_id text CHECK (length(oauth_family_id) BETWEEN 1 AND 2048),
 issued_policy jsonb NOT NULL CHECK (jsonb_typeof(issued_policy) = 'object'),
 remaining_policy jsonb NOT NULL CHECK (jsonb_typeof(remaining_policy) = 'object'),
 issued_policy_version integer NOT NULL CHECK (issued_policy_version > 0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 replaces_id ulid UNIQUE,
 UNIQUE (id, connection_id, owner_id, kind),
 FOREIGN KEY (connection_id, owner_id) REFERENCES mcp_connections(id, owner_id) ON DELETE CASCADE,
 FOREIGN KEY (replaces_id, connection_id, owner_id, kind)
   REFERENCES mcp_authorizations(id, connection_id, owner_id, kind),
 CHECK (replaces_id IS DISTINCT FROM id),
 CHECK (expires_at > created_at),
 CHECK ((kind = 'oauth' AND oauth_client_id IS NOT NULL AND oauth_family_id IS NOT NULL)
       OR (kind = 'pat' AND oauth_client_id IS NULL AND oauth_family_id IS NULL))
);
CREATE UNIQUE INDEX mcp_authorizations_oauth_family_idx ON mcp_authorizations(oauth_family_id)
 WHERE kind = 'oauth';
CREATE INDEX mcp_authorizations_connection_idx ON mcp_authorizations(connection_id, owner_id, kind, id);

-- Bearer access is indexed by digest only. Provider refresh/code data stays
-- separate; refresh tokens cannot enter the application credential lookup.
CREATE TABLE mcp_access_credentials (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),
 authorization_id ulid NOT NULL,
 connection_id ulid NOT NULL,
 owner_id ulid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('oauth', 'pat')),
 credential_digest text NOT NULL UNIQUE CHECK (credential_digest ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 FOREIGN KEY (authorization_id, connection_id, owner_id, kind)
   REFERENCES mcp_authorizations(id, connection_id, owner_id, kind) ON DELETE CASCADE,
 CHECK (expires_at > created_at)
);
CREATE UNIQUE INDEX mcp_access_credentials_pat_idx ON mcp_access_credentials(authorization_id)
 WHERE kind = 'pat';
CREATE INDEX mcp_access_credentials_authorization_idx ON mcp_access_credentials(authorization_id, id);
CREATE INDEX mcp_access_credentials_expiry_idx ON mcp_access_credentials(expires_at, id);
