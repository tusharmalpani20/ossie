CREATE TABLE mcp_artifact_cleanup (
 file_key text PRIMARY KEY CHECK (file_key ~ '^[0-9a-f]{64}$'),
 allocated_bytes bigint NOT NULL CHECK (allocated_bytes>0),
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE mcp_private_artifacts (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),
 owner_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,
 connection_id ulid NOT NULL,
 authorization_id ulid NOT NULL,
 authorization_kind text NOT NULL CHECK (authorization_kind IN ('oauth','pat')),
 content_id ulid,
 project_id ulid,
 source jsonb NOT NULL CHECK (jsonb_typeof(source)='object' AND source->>'kind' IN ('draft','publication')),
 format text NOT NULL CHECK (format IN ('pdf','html','markdown')),
 state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','running','ready','expired','failed')),
 file_key text NOT NULL UNIQUE CHECK (file_key ~ '^[0-9a-f]{64}$'),
 allocated_bytes bigint NOT NULL CHECK (allocated_bytes>0),
 byte_size bigint CHECK (byte_size>0 AND byte_size<=allocated_bytes),
 checksum text CHECK (checksum ~ '^[0-9a-f]{64}$'),
 filename text CHECK (length(filename) BETWEEN 1 AND 99 AND filename ~ '^[a-z0-9-]+\.(pdf|zip)$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_id uuid,
 lease_expires_at timestamptz,
 finalized_at timestamptz,
 expires_at timestamptz,
 FOREIGN KEY (owner_id,operation_id) REFERENCES mcp_operation_ledger(actor_id,operation_id) ON DELETE CASCADE,
 FOREIGN KEY (authorization_id,connection_id,owner_id,authorization_kind)
   REFERENCES mcp_authorizations(id,connection_id,owner_id,kind) ON DELETE CASCADE,
 FOREIGN KEY (content_id,project_id) REFERENCES contents(id,project_id) ON DELETE SET NULL,
 UNIQUE (owner_id,operation_id),
 CHECK ((content_id IS NULL)=(project_id IS NULL)),
 CHECK (filename IS NULL OR ((format='pdf')=(right(filename,4)='.pdf'))),
 CHECK ((state='running' AND lease_id IS NOT NULL AND lease_expires_at IS NOT NULL)
   OR (state<>'running' AND lease_id IS NULL AND lease_expires_at IS NULL)),
 CHECK ((state='ready' AND byte_size IS NOT NULL AND checksum IS NOT NULL AND filename IS NOT NULL
   AND finalized_at IS NOT NULL AND expires_at=finalized_at+interval '24 hours')
   OR (state<>'ready' AND byte_size IS NULL AND checksum IS NULL AND filename IS NULL
   AND finalized_at IS NULL AND expires_at IS NULL))
);
CREATE INDEX mcp_artifact_work_idx ON mcp_private_artifacts(state,created_at) WHERE state IN ('reserved','running');
CREATE INDEX mcp_artifact_ready_expiry_idx ON mcp_private_artifacts(expires_at) WHERE state='ready';
CREATE INDEX mcp_artifact_content_idx ON mcp_private_artifacts(content_id,project_id);

-- Retain the file cleanup identity even if account or authorization deletion
-- cascades through every private metadata row before a worker can unlink it.
CREATE FUNCTION mcp_queue_artifact_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO mcp_artifact_cleanup(file_key,allocated_bytes)
   VALUES (OLD.file_key,OLD.allocated_bytes) ON CONFLICT(file_key) DO NOTHING;
 RETURN OLD;
END $$;
CREATE TRIGGER mcp_private_artifact_deleted AFTER DELETE ON mcp_private_artifacts
 FOR EACH ROW WHEN (OLD.state IN ('reserved','running','ready')) EXECUTE FUNCTION mcp_queue_artifact_cleanup();
