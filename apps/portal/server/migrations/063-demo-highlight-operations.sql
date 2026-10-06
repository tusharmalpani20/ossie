CREATE SEQUENCE demo_highlight_causal_sequence;
CREATE TABLE demo_highlight_watermarks (
 content_id ulid NOT NULL REFERENCES contents(id), generation integer NOT NULL CHECK(generation>0),
 highlight_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('demo_highlight_causal_sequence'),
 PRIMARY KEY(content_id,generation,highlight_id,actor_id)
);
CREATE TABLE demo_highlight_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, highlight_id ulid,
 action text, placement jsonb, highlight_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_highlight jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND highlight_id IS NULL AND action IS NULL
 AND placement IS NULL AND highlight_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_highlight IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND highlight_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','delete','remove','restore') AND placement IS NOT NULL
 AND highlight_digest IS NOT NULL AND highlight_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action IN('create','delete') AND source_operation_id IS NULL AND initial_highlight IS NOT NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_highlight IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_highlight_latest ON demo_highlight_operations(content_id,generation,highlight_id,revision DESC);
CREATE UNIQUE INDEX demo_highlight_creation ON demo_highlight_operations(content_id,generation,highlight_id) WHERE action='create';
