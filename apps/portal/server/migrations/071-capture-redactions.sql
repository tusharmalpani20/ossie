CREATE TABLE capture_redaction_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), session_id ulid, action_id ulid, source_asset_id ulid, asset_id ulid,
 proposal_digest text, width integer, height integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,operation_id),
 FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id),
 FOREIGN KEY(action_id,project_id) REFERENCES capture_actions(id,project_id),
 FOREIGN KEY(source_asset_id,project_id) REFERENCES media_assets(id,project_id),
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id),
 CHECK((project_id IS NULL AND session_id IS NULL AND action_id IS NULL AND source_asset_id IS NULL AND asset_id IS NULL
   AND proposal_digest IS NULL AND width IS NULL AND height IS NULL) OR
 (project_id IS NOT NULL AND session_id IS NOT NULL AND action_id IS NOT NULL AND source_asset_id IS NOT NULL AND asset_id IS NOT NULL
   AND source_asset_id<>asset_id AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND width IS NOT NULL AND width BETWEEN 1 AND 32768 AND height IS NOT NULL AND height BETWEEN 1 AND 32768))
);
CREATE INDEX capture_redaction_operations_session ON capture_redaction_operations(session_id);
CREATE INDEX capture_redaction_operations_assets ON capture_redaction_operations(project_id,asset_id,source_asset_id);

-- Private receipts are scrubbed at expiry. Keep only capture-owned derivative
-- asset identities until bounded cleanup has considered every eligible image.
CREATE TABLE capture_derivative_assets (
 session_id ulid NOT NULL, project_id ulid NOT NULL, asset_id ulid NOT NULL,
 PRIMARY KEY(session_id,asset_id),
 FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id) ON DELETE CASCADE,
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id) ON DELETE CASCADE
);
