CREATE TABLE document_divider_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, divider_id ulid,
 action text, placement jsonb, divider_digest text, proposal_digest text, revision integer,
 source_operation_id uuid,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND divider_id IS NULL AND action IS NULL
 AND placement IS NULL AND divider_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND divider_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','remove','restore') AND placement IS NOT NULL AND divider_digest IS NOT NULL AND divider_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='create' AND source_operation_id IS NULL)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL))))
);
CREATE INDEX document_divider_latest ON document_divider_operations(content_id,generation,divider_id,revision DESC);
CREATE UNIQUE INDEX document_divider_creation ON document_divider_operations(content_id,generation,divider_id) WHERE action='create';
