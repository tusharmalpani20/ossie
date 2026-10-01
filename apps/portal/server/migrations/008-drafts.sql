CREATE TABLE contents (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), organization_id ulid NOT NULL REFERENCES organizations(id), project_id ulid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('document','demo')), title text NOT NULL CHECK(length(title) BETWEEN 1 AND 255),
 summary text NOT NULL DEFAULT '' CHECK(length(summary)<=2000), creator_id ulid NOT NULL REFERENCES users(id), editor_id ulid NOT NULL REFERENCES users(id),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), generation integer NOT NULL DEFAULT 1 CHECK(generation>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,project_id), FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id)
);
CREATE INDEX contents_collection ON contents(project_id,kind,updated_at,id);
CREATE TABLE content_drafts (
 content_id ulid PRIMARY KEY, project_id ulid NOT NULL, schema_version integer NOT NULL CHECK(schema_version=1),
 generation integer NOT NULL CHECK(generation>0), revision integer NOT NULL CHECK(revision>0),
 encoded_state bytea NOT NULL CHECK(octet_length(encoded_state) BETWEEN 1 AND 2097152),
 projection jsonb NOT NULL CHECK(octet_length(projection::text)<=2097152),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id)
);
CREATE TABLE content_history (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), content_id ulid NOT NULL, project_id ulid NOT NULL,
 actor_id ulid NOT NULL REFERENCES users(id), audit_event_id ulid NOT NULL UNIQUE REFERENCES audit_events(id),
 schema_version integer NOT NULL CHECK(schema_version=1), generation integer NOT NULL CHECK(generation>0), revision integer NOT NULL CHECK(revision>0),
 encoded_state bytea NOT NULL CHECK(octet_length(encoded_state) BETWEEN 1 AND 2097152),
 projection jsonb NOT NULL CHECK(octet_length(projection::text)<=2097152), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id), UNIQUE(content_id,generation,revision)
);
CREATE TABLE content_create_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, proposal_digest text,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND proposal_digest IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND proposal_digest IS NOT NULL))
);
CREATE TABLE capture_finish_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id), session_id ulid, content_id ulid, proposal_digest text,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND session_id IS NULL AND content_id IS NULL AND proposal_digest IS NULL) OR
 (project_id IS NOT NULL AND session_id IS NOT NULL AND content_id IS NOT NULL AND proposal_digest IS NOT NULL))
);
ALTER TABLE capture_sessions DROP CONSTRAINT capture_sessions_state_check;
ALTER TABLE capture_sessions ADD CHECK(state IN ('active','paused','discarded','expired','finished'));
ALTER TABLE capture_sessions ADD COLUMN finished_content_id ulid;
ALTER TABLE capture_sessions ADD COLUMN finished_at timestamptz;
ALTER TABLE capture_sessions ADD FOREIGN KEY(finished_content_id,project_id) REFERENCES contents(id,project_id);
ALTER TABLE capture_sessions ADD CHECK((state='finished' AND finished_content_id IS NOT NULL AND finished_at IS NOT NULL) OR
 (state<>'finished' AND finished_content_id IS NULL AND finished_at IS NULL));
