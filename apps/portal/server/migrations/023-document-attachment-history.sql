ALTER TABLE document_attachment_operations
 ADD COLUMN before_state jsonb,
 ADD COLUMN after_state jsonb,
 ADD COLUMN causal_anchor bigint,
 ADD CONSTRAINT attachment_history_eligibility CHECK (
 (before_state IS NULL AND after_state IS NULL AND causal_anchor IS NULL) OR
 (content_id IS NOT NULL AND before_state IS NOT NULL AND after_state IS NOT NULL
  AND jsonb_typeof(before_state)='object' AND jsonb_typeof(after_state)='object' AND causal_anchor IS NOT NULL AND causal_anchor>0));
CREATE TABLE document_attachment_history_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),actor_id ulid NOT NULL REFERENCES users(id),operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id),content_id ulid,step_id ulid,source_asset_id ulid,asset_id ulid,source_operation_id uuid,
 action text,proposal_digest text,state_digest text,generation integer,revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(actor_id,operation_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND step_id IS NULL AND source_asset_id IS NULL AND asset_id IS NULL AND source_operation_id IS NULL
  AND action IS NULL AND proposal_digest IS NULL AND state_digest IS NULL AND generation IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND step_id IS NOT NULL AND source_operation_id IS NOT NULL
  AND action IS NOT NULL AND ((action='undo' AND source_asset_id IS NOT NULL AND asset_id IS NULL) OR (action='redo' AND source_asset_id IS NULL AND asset_id IS NOT NULL))
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND state_digest IS NOT NULL AND state_digest ~ '^[0-9a-f]{64}$' AND generation IS NOT NULL AND generation>0 AND revision IS NOT NULL AND revision>0))
);
CREATE INDEX document_attachment_history_latest ON document_attachment_history_operations(content_id,generation,step_id,revision DESC);
