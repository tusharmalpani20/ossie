CREATE TABLE media_redaction_operations (
  actor_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  project_id ulid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_asset_id ulid NOT NULL,
  asset_id ulid REFERENCES media_assets(id) ON DELETE SET NULL,
  proposal_digest text NOT NULL CHECK (proposal_digest ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (actor_id, operation_id)
);

CREATE INDEX media_redaction_operations_project ON media_redaction_operations(project_id);
CREATE INDEX media_redaction_operations_asset ON media_redaction_operations(asset_id);
