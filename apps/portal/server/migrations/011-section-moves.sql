CREATE TABLE document_section_move_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, section_id ulid,
 proposal_digest text, before_placement jsonb, after_placement jsonb, revision integer,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND section_id IS NULL AND proposal_digest IS NULL
   AND before_placement IS NULL AND after_placement IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND section_id IS NOT NULL AND proposal_digest IS NOT NULL
   AND before_placement IS NOT NULL AND after_placement IS NOT NULL AND revision IS NOT NULL AND revision>0))
);
CREATE INDEX document_section_move_latest ON document_section_move_operations(content_id,generation,section_id,revision DESC);
