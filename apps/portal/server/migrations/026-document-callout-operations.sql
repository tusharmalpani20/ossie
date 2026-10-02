CREATE SEQUENCE document_callout_causal_sequence AS bigint;
CREATE TABLE document_callout_watermarks (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL REFERENCES contents(id),
 generation integer NOT NULL CHECK(generation>0), block_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('document_callout_causal_sequence'),
 UNIQUE(content_id,generation,block_id,actor_id)
);
CREATE INDEX document_callout_foreign ON document_callout_watermarks(content_id,generation,block_id,sequence);
CREATE TABLE document_callout_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, block_id ulid,
 callout_type text, action text, placement jsonb, block_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_block jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND block_id IS NULL AND action IS NULL
 AND callout_type IS NULL AND placement IS NULL AND block_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_block IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND block_id IS NOT NULL
 AND callout_type IS NOT NULL AND callout_type IN('tip','alert') AND action IS NOT NULL AND action IN('create','remove','restore')
 AND placement IS NOT NULL AND block_digest IS NOT NULL AND block_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='create' AND source_operation_id IS NULL AND initial_block IS NOT NULL AND causal_anchor IS NOT NULL)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_block IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX document_callout_latest ON document_callout_operations(content_id,generation,block_id,revision DESC);
CREATE UNIQUE INDEX document_callout_creation ON document_callout_operations(content_id,generation,block_id) WHERE action='create';
