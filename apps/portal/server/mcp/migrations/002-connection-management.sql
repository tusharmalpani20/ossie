CREATE TABLE mcp_connection_operations (
 owner_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,
 proposal_digest text CHECK (proposal_digest ~ '^[0-9a-f]{64}$'),
 receipt jsonb CHECK (jsonb_typeof(receipt) = 'object'),
 completed_at timestamptz,
 PRIMARY KEY (owner_id, operation_id),
 CHECK ((proposal_digest IS NULL AND receipt IS NULL AND completed_at IS NULL)
   OR (proposal_digest IS NOT NULL AND receipt IS NOT NULL AND completed_at IS NOT NULL))
);
CREATE INDEX mcp_connection_operations_retention_idx
 ON mcp_connection_operations(completed_at) WHERE completed_at IS NOT NULL;
