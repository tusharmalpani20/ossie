CREATE SEQUENCE demo_chapter_causal_sequence;
CREATE TABLE demo_chapter_watermarks (
 content_id ulid NOT NULL REFERENCES contents(id), generation integer NOT NULL CHECK(generation>0),
 chapter_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('demo_chapter_causal_sequence'),
 PRIMARY KEY(content_id,generation,chapter_id,actor_id)
);
CREATE TABLE demo_chapter_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, chapter_id ulid,
 action text, placement jsonb, chapter_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_chapter jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND chapter_id IS NULL AND action IS NULL
 AND placement IS NULL AND chapter_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_chapter IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND chapter_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','remove','restore') AND placement IS NOT NULL
 AND chapter_digest IS NOT NULL AND chapter_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='create' AND source_operation_id IS NULL AND initial_chapter IS NOT NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_chapter IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_chapter_latest ON demo_chapter_operations(content_id,generation,chapter_id,revision DESC);
CREATE UNIQUE INDEX demo_chapter_creation ON demo_chapter_operations(content_id,generation,chapter_id) WHERE action='create';
