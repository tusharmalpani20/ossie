CREATE TABLE document_annotation_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, step_id ulid, asset_id ulid,
 proposal_digest text, state_digest text, generation integer, revision integer, changed boolean,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,operation_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND step_id IS NULL AND asset_id IS NULL AND proposal_digest IS NULL
   AND state_digest IS NULL AND generation IS NULL AND revision IS NULL AND changed IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND step_id IS NOT NULL AND asset_id IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND proposal_digest IS NOT NULL AND state_digest IS NOT NULL AND generation IS NOT NULL AND revision IS NOT NULL
   AND state_digest ~ '^[0-9a-f]{64}$' AND generation>0 AND revision>0 AND changed IS NOT NULL))
);
