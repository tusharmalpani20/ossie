CREATE SEQUENCE demo_guide_destination_causal_sequence;
CREATE TABLE demo_guide_destination_watermarks (
 content_id ulid NOT NULL REFERENCES contents(id), generation integer NOT NULL CHECK(generation>0),
 guide_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('demo_guide_destination_causal_sequence'),
 PRIMARY KEY(content_id,generation,guide_id,actor_id)
);
CREATE TABLE demo_guide_destination_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, guide_id ulid,
 action text, before_destination jsonb, after_destination jsonb, proposal_digest text, revision integer,
 source_operation_id uuid, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND guide_id IS NULL AND action IS NULL
 AND before_destination IS NULL AND after_destination IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND guide_id IS NOT NULL
 AND action IS NOT NULL AND action IN('change','undo','redo') AND before_destination IS NOT NULL AND after_destination IS NOT NULL
 AND before_destination<>after_destination AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
 AND revision IS NOT NULL AND revision>0
 AND ((action='change' AND source_operation_id IS NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_guide_destination_latest ON demo_guide_destination_operations(content_id,generation,guide_id,revision DESC);
