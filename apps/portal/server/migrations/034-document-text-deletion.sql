CREATE SEQUENCE document_text_causal_sequence AS bigint;
CREATE TABLE document_text_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0), block_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_text_causal_sequence'),
 UNIQUE(content_id,generation,block_id,actor_id)
);
CREATE INDEX document_text_foreign ON document_text_watermarks(content_id,generation,block_id,sequence);
ALTER TABLE document_text_operations ADD COLUMN protocol text DEFAULT 'legacy',
 ADD COLUMN source_operation_id uuid, ADD COLUMN initial_body jsonb, ADD COLUMN causal_anchor bigint;
-- Historical receipts remain legacy; no initial body or causal anchor is invented.
UPDATE document_text_operations SET protocol=NULL WHERE content_id IS NULL;
ALTER TABLE document_text_operations DROP CONSTRAINT document_text_operations_check;
ALTER TABLE document_text_operations ADD CONSTRAINT document_text_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND block_id IS NULL AND action IS NULL
  AND placement IS NULL AND body_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND protocol IS NULL AND source_operation_id IS NULL AND initial_body IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0
  AND block_id IS NOT NULL AND action IS NOT NULL AND placement IS NOT NULL
  AND body_digest IS NOT NULL AND body_digest ~ '^[0-9a-f]{64}$' AND proposal_digest IS NOT NULL
  AND revision IS NOT NULL AND revision>0 AND protocol IS NOT NULL
  AND ((protocol='legacy' AND action IN('create','remove','restore') AND source_operation_id IS NULL AND initial_body IS NULL AND causal_anchor IS NULL)
   OR (protocol='modern' AND proposal_digest ~ '^[0-9a-f]{64}$'
    AND ((action IN('create','delete') AND source_operation_id IS NULL AND initial_body IS NOT NULL AND causal_anchor IS NOT NULL)
     OR (action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_body IS NULL AND causal_anchor IS NULL)))))
);
