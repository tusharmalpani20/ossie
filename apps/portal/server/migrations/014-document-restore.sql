CREATE TABLE document_restore_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid,
 source_history_id ulid REFERENCES content_history(id), history_id ulid REFERENCES content_history(id),
 proposal_digest text, previous_generation integer, previous_revision integer, generation integer, revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND source_history_id IS NULL AND history_id IS NULL AND proposal_digest IS NULL
   AND previous_generation IS NULL AND previous_revision IS NULL AND generation IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND source_history_id IS NOT NULL AND history_id IS NOT NULL AND proposal_digest IS NOT NULL
   AND previous_generation IS NOT NULL AND previous_revision IS NOT NULL AND generation IS NOT NULL AND revision IS NOT NULL
   AND previous_generation>0 AND previous_revision>0 AND generation=previous_generation+1 AND revision=previous_revision+1))
);
