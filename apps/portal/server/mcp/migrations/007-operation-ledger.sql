CREATE TABLE mcp_operation_ledger (
 actor_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,
 connection_id ulid,
 authorization_id ulid,
 authorization_kind text CHECK (authorization_kind IN ('oauth','pat')),
 tool text,
 proposal_digest text CHECK (proposal_digest ~ '^[0-9a-f]{64}$'),
 target jsonb CHECK (jsonb_typeof(target) = 'object'),
 resolved_context jsonb CHECK (jsonb_typeof(resolved_context) = 'object'),
 state text NOT NULL CHECK (state IN ('running','committed','failed','no-op','gone')),
 result jsonb CHECK (jsonb_typeof(result) = 'object'),
 completed_at timestamptz,
 PRIMARY KEY (actor_id,operation_id),
 FOREIGN KEY (authorization_id,connection_id,actor_id,authorization_kind)
   REFERENCES mcp_authorizations(id,connection_id,owner_id,kind),
 CHECK (
   (state = 'gone' AND connection_id IS NULL AND authorization_id IS NULL AND authorization_kind IS NULL
      AND tool IS NULL AND proposal_digest IS NULL AND target IS NULL AND result IS NULL
      AND completed_at IS NULL AND resolved_context IS NULL)
   OR (state <> 'gone' AND connection_id IS NOT NULL AND authorization_id IS NOT NULL
      AND authorization_kind IS NOT NULL AND tool IS NOT NULL AND proposal_digest IS NOT NULL
      AND target IS NOT NULL AND ((state = 'running' AND completed_at IS NULL AND result IS NULL)
        OR (state <> 'running' AND completed_at IS NOT NULL AND result IS NOT NULL)))
 )
);
CREATE INDEX mcp_operation_ledger_retention_idx ON mcp_operation_ledger(completed_at) WHERE completed_at IS NOT NULL;
