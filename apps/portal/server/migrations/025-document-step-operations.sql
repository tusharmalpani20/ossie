CREATE SEQUENCE document_step_causal_sequence AS bigint;
CREATE TABLE document_step_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0), step_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_step_causal_sequence'),
 UNIQUE(content_id,generation,step_id,actor_id)
);
CREATE INDEX document_step_foreign ON document_step_watermarks(content_id,generation,step_id,sequence);
CREATE TABLE document_step_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, step_id ulid,
 action text, placement jsonb, step_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_step jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND step_id IS NULL AND action IS NULL
 AND placement IS NULL AND step_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_step IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation>0 AND step_id IS NOT NULL
 AND action IN('create','remove','restore') AND placement IS NOT NULL AND step_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision>0
 AND ((action='create' AND source_operation_id IS NULL AND initial_step IS NOT NULL AND causal_anchor IS NOT NULL)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_step IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX document_step_latest ON document_step_operations(content_id,generation,step_id,revision DESC);
CREATE UNIQUE INDEX document_step_creation ON document_step_operations(content_id,generation,step_id) WHERE action='create';
