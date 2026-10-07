CREATE TABLE capture_batch_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer,
 action text, source_operation_id text, expected_operation_id text, proposal_digest text, revision integer,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK(operation_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CHECK(COALESCE((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND action IS NULL
   AND source_operation_id IS NULL AND expected_operation_id IS NULL AND proposal_digest IS NULL AND revision IS NULL)
 OR (project_id IS NOT NULL AND content_id IS NOT NULL AND generation>0 AND revision>0
   AND action IN('remove','restore') AND source_operation_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   AND expected_operation_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   AND proposal_digest ~ '^[0-9a-f]{64}$'),false))
);
CREATE INDEX capture_batch_latest ON capture_batch_operations(actor_id,content_id,generation,source_operation_id,revision DESC);
