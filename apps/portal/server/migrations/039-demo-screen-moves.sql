CREATE TABLE demo_screen_move_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, screen_id ulid,
 action text, from_placement jsonb, to_placement jsonb, screen_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, initial_screen jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND screen_id IS NULL AND action IS NULL
 AND from_placement IS NULL AND to_placement IS NULL AND screen_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_screen IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND screen_id IS NOT NULL
 AND action IS NOT NULL AND action IN('move','undo','redo') AND from_placement IS NOT NULL AND to_placement IS NOT NULL
 AND screen_digest IS NOT NULL AND screen_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='move' AND source_operation_id IS NULL AND initial_screen IS NOT NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL AND initial_screen IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_screen_move_latest ON demo_screen_move_operations(content_id,generation,screen_id,revision DESC);
