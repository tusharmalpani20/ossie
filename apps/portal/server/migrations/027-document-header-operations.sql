CREATE SEQUENCE document_header_causal_sequence AS bigint;
CREATE TABLE document_header_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0), header_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_header_causal_sequence'),
 UNIQUE(content_id,generation,header_id,actor_id)
);
CREATE INDEX document_header_foreign ON document_header_watermarks(content_id,generation,header_id,sequence);
CREATE TABLE document_header_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, header_id ulid,
 action text, placement jsonb, header_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_header jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND header_id IS NULL AND action IS NULL
 AND placement IS NULL AND header_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_header IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND header_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','remove','restore') AND placement IS NOT NULL AND header_digest IS NOT NULL AND header_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='create' AND source_operation_id IS NULL AND initial_header IS NOT NULL AND causal_anchor IS NOT NULL)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_header IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX document_header_latest ON document_header_operations(content_id,generation,header_id,revision DESC);
CREATE UNIQUE INDEX document_header_creation ON document_header_operations(content_id,generation,header_id) WHERE action='create';
