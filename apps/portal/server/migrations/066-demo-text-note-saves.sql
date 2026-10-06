CREATE SEQUENCE demo_text_note_save_causal_sequence;
CREATE TABLE demo_text_note_save_watermarks (
 content_id ulid NOT NULL REFERENCES contents(id), generation integer NOT NULL CHECK(generation>0),
 note_id ulid NOT NULL, actor_id ulid NOT NULL REFERENCES users(id),
 sequence bigint NOT NULL DEFAULT nextval('demo_text_note_save_causal_sequence'),
 PRIMARY KEY(content_id,generation,note_id,actor_id)
);
CREATE TABLE demo_text_note_save_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, note_id ulid,
 action text, before_bundle jsonb, after_bundle jsonb, proposal_digest text, revision integer,
 source_operation_id uuid, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND note_id IS NULL AND action IS NULL
 AND before_bundle IS NULL AND after_bundle IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND note_id IS NOT NULL
 AND action IS NOT NULL AND action IN('change','undo','redo') AND before_bundle IS NOT NULL AND after_bundle IS NOT NULL
 AND before_bundle<>after_bundle AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
 AND revision IS NOT NULL AND revision>0
 AND ((action='change' AND source_operation_id IS NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_text_note_save_latest ON demo_text_note_save_operations(content_id,generation,note_id,revision DESC);
