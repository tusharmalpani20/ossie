CREATE TABLE document_section_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, section_id ulid,
 action text, placement jsonb, title_digest text, proposal_digest text, revision integer,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND section_id IS NULL AND action IS NULL
   AND placement IS NULL AND title_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND section_id IS NOT NULL
   AND action IS NOT NULL AND action IN ('create','remove','restore') AND placement IS NOT NULL
   AND title_digest IS NOT NULL AND title_digest ~ '^[0-9a-f]{64}$' AND proposal_digest IS NOT NULL AND revision IS NOT NULL AND revision>0))
);
CREATE INDEX document_section_latest ON document_section_operations(content_id,generation,section_id,revision DESC);
CREATE UNIQUE INDEX document_section_creation ON document_section_operations(content_id,generation,section_id) WHERE action='create';
