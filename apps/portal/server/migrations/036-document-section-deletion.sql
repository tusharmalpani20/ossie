CREATE SEQUENCE document_section_causal_sequence AS bigint;
CREATE TABLE document_section_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0), section_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_section_causal_sequence'),
 UNIQUE(content_id,generation,section_id,actor_id)
);
CREATE INDEX document_section_foreign ON document_section_watermarks(content_id,generation,section_id,sequence);
ALTER TABLE document_section_operations ADD COLUMN protocol text DEFAULT 'legacy', ADD COLUMN section_digest text,
 ADD COLUMN source_operation_id uuid, ADD COLUMN initial_section jsonb, ADD COLUMN causal_anchor bigint;
UPDATE document_section_operations SET protocol=NULL WHERE content_id IS NULL;
ALTER TABLE document_section_operations DROP CONSTRAINT document_section_operations_check;
ALTER TABLE document_section_operations ADD CONSTRAINT document_section_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND section_id IS NULL AND action IS NULL
  AND placement IS NULL AND title_digest IS NULL AND section_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND protocol IS NULL AND source_operation_id IS NULL AND initial_section IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0
  AND section_id IS NOT NULL AND action IS NOT NULL AND placement IS NOT NULL
  AND proposal_digest IS NOT NULL AND revision IS NOT NULL AND revision>0 AND protocol IS NOT NULL
  AND ((protocol='legacy' AND action IN('create','remove','restore') AND title_digest IS NOT NULL AND title_digest ~ '^[0-9a-f]{64}$'
    AND section_digest IS NULL AND source_operation_id IS NULL AND initial_section IS NULL AND causal_anchor IS NULL)
   OR (protocol='modern' AND title_digest IS NULL AND section_digest IS NOT NULL AND section_digest ~ '^[0-9a-f]{64}$' AND proposal_digest ~ '^[0-9a-f]{64}$'
    AND ((action IN('create','delete') AND source_operation_id IS NULL AND initial_section IS NOT NULL AND causal_anchor IS NOT NULL)
     OR (action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_section IS NULL AND causal_anchor IS NULL)))))
);
-- Parent lifecycle effects are searched from immutable child source revisions.
CREATE INDEX document_section_effects ON document_section_operations(content_id,generation,revision);
