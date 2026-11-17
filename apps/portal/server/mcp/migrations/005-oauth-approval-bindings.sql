CREATE TABLE mcp_oauth_code_approvals (
 code_digest text PRIMARY KEY CHECK (code_digest ~ '^[0-9a-f]{64}$'),
 connection_id ulid NOT NULL,
 owner_id ulid NOT NULL,
 portal_session_id ulid REFERENCES sessions(id) ON DELETE SET NULL,
 provider_subject_id text NOT NULL REFERENCES mcp_oauth_users(id) ON DELETE CASCADE,
 client_id text NOT NULL REFERENCES mcp_oauth_clients("clientId") ON DELETE CASCADE,
 resource text NOT NULL CHECK (length(resource) BETWEEN 1 AND 2048),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 policy_version integer NOT NULL CHECK (policy_version > 0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',
 consumed_at timestamptz,
 FOREIGN KEY (connection_id,owner_id) REFERENCES mcp_connections(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mcp_oauth_code_approvals_expiry_idx ON mcp_oauth_code_approvals(expires_at);
ALTER TABLE mcp_access_credentials ADD COLUMN oauth_provider_token_id text UNIQUE
 REFERENCES mcp_oauth_access_tokens(id) ON DELETE CASCADE;
