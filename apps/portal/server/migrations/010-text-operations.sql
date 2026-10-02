CREATE TABLE document_text_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, block_id ulid,
 action text, placement jsonb, body_digest text, proposal_digest text, revision integer,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND block_id IS NULL AND action IS NULL
   AND placement IS NULL AND body_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND block_id IS NOT NULL
   AND action IS NOT NULL AND action IN ('create','remove','restore') AND placement IS NOT NULL
   AND body_digest IS NOT NULL AND body_digest ~ '^[0-9a-f]{64}$' AND proposal_digest IS NOT NULL AND revision IS NOT NULL AND revision>0))
);
CREATE INDEX document_text_latest ON document_text_operations(content_id,generation,block_id,revision DESC);
CREATE UNIQUE INDEX document_text_creation ON document_text_operations(content_id,generation,block_id) WHERE action='create';
