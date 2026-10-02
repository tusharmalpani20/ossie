ALTER TABLE document_annotation_operations
 ADD COLUMN before_baseline jsonb,
 ADD COLUMN after_baseline jsonb,
 ADD COLUMN causal_anchor bigint,
 ADD CONSTRAINT annotation_history_eligibility CHECK (
 (before_baseline IS NULL AND after_baseline IS NULL AND causal_anchor IS NULL) OR
 (content_id IS NOT NULL AND changed IS TRUE AND before_baseline IS NOT NULL AND after_baseline IS NOT NULL
  AND jsonb_typeof(before_baseline)='object' AND jsonb_typeof(after_baseline)='object' AND causal_anchor IS NOT NULL AND causal_anchor>0));
CREATE SEQUENCE document_screenshot_causal_sequence AS bigint;
CREATE TABLE document_screenshot_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0),step_id ulid NOT NULL,actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_screenshot_causal_sequence') CHECK(sequence>0),
 UNIQUE(content_id,generation,step_id,actor_id)
);
CREATE INDEX document_screenshot_watermarks_scope ON document_screenshot_watermarks(content_id,generation,step_id,sequence);
CREATE TABLE document_annotation_history_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, step_id ulid, asset_id ulid, source_operation_id uuid,
 action text, proposal_digest text,state_digest text,generation integer,revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,operation_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND step_id IS NULL AND asset_id IS NULL AND source_operation_id IS NULL
  AND action IS NULL AND proposal_digest IS NULL AND state_digest IS NULL AND generation IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND step_id IS NOT NULL AND asset_id IS NOT NULL AND source_operation_id IS NOT NULL
  AND action IS NOT NULL AND action IN('undo','redo') AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND state_digest IS NOT NULL AND state_digest ~ '^[0-9a-f]{64}$' AND generation IS NOT NULL AND generation>0 AND revision IS NOT NULL AND revision>0))
);
CREATE INDEX document_annotation_history_latest ON document_annotation_history_operations(content_id,generation,step_id,revision DESC);

-- Latest semantic guards are Step-scoped; no-op annotation receipts are excluded.
CREATE INDEX document_annotation_latest_effective ON document_annotation_operations(content_id,generation,step_id,revision DESC) WHERE changed IS TRUE;
CREATE INDEX document_redaction_latest_step ON document_redaction_operations(content_id,generation,step_id,revision DESC);
CREATE INDEX document_replacement_latest_step ON document_replacement_operations(content_id,generation,step_id,revision DESC);
CREATE INDEX document_removal_latest_step ON document_removal_operations(content_id,generation,step_id,revision DESC);
CREATE INDEX document_attachment_latest_step ON document_attachment_operations(content_id,generation,step_id,revision DESC);
