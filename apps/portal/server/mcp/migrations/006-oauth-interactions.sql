CREATE TABLE mcp_oauth_interactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id ulid NOT NULL,
 connection_id ulid NOT NULL,
 portal_session_id ulid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
 client_id text NOT NULL REFERENCES mcp_oauth_clients("clientId") ON DELETE CASCADE,
 policy_version integer NOT NULL CHECK (policy_version > 0),
 resource text NOT NULL CHECK (length(resource) BETWEEN 1 AND 2048),
 signed_query text NOT NULL CHECK (octet_length(signed_query) BETWEEN 1 AND 8192),
 query_digest text NOT NULL UNIQUE CHECK (query_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',
 consumed_at timestamptz,
 FOREIGN KEY (connection_id,owner_id) REFERENCES mcp_connections(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mcp_oauth_interactions_expiry_idx ON mcp_oauth_interactions(expires_at);
