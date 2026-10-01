ALTER TABLE media_assets DROP CONSTRAINT media_assets_source_type_check;
ALTER TABLE media_assets ADD CHECK(source_type IN ('upload','capture'));
ALTER TABLE media_assets ADD COLUMN has_capture boolean NOT NULL DEFAULT false;
ALTER TABLE media_references DROP CONSTRAINT media_references_reference_kind_check;
ALTER TABLE media_references ADD CHECK(reference_kind IN ('draft','history','publication','capture'));

CREATE TABLE capture_sessions (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id),
 instance_id ulid NOT NULL REFERENCES deployment_identity(id), origin text NOT NULL,
 organization_id ulid NOT NULL REFERENCES organizations(id), project_id ulid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('document','demo')),
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','discarded','expired')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), confirmed_count integer NOT NULL DEFAULT 0 CHECK(confirmed_count>=0),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 recovery_deadline timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 days',
 cleanup_attempted_at timestamptz,
 UNIQUE(id,project_id), FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id)
);
CREATE INDEX capture_sessions_due ON capture_sessions(recovery_deadline,cleanup_attempted_at,id);
CREATE TABLE capture_actions (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), session_id ulid NOT NULL, project_id ulid NOT NULL,
 sequence integer NOT NULL CHECK(sequence>0), asset_id ulid,
 instruction text NOT NULL CHECK(length(instruction) BETWEEN 1 AND 1000), page_title text NOT NULL CHECK(length(page_title)<=255),
 source_url text CHECK(length(source_url)<=2048),
 viewport_width integer NOT NULL CHECK(viewport_width BETWEEN 1 AND 32768), viewport_height integer NOT NULL CHECK(viewport_height BETWEEN 1 AND 32768),
 click_x double precision NOT NULL CHECK(click_x BETWEEN 0 AND 1), click_y double precision NOT NULL CHECK(click_y BETWEEN 0 AND 1),
 target_tag text NOT NULL, target_role text, captured_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,project_id), UNIQUE(session_id,sequence),
 FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id),
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id)
);
CREATE INDEX capture_actions_asset ON capture_actions(asset_id);
CREATE TABLE capture_create_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id),operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id),session_id ulid,proposal_digest text,
 UNIQUE(actor_id,operation_id),FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id),
 CHECK((project_id IS NULL AND session_id IS NULL AND proposal_digest IS NULL) OR
 (project_id IS NOT NULL AND session_id IS NOT NULL AND proposal_digest IS NOT NULL))
);
CREATE TABLE capture_action_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),actor_id ulid NOT NULL REFERENCES users(id),operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id),session_id ulid,action_id ulid,proposal_digest text,
 UNIQUE(actor_id,operation_id),FOREIGN KEY(session_id,project_id) REFERENCES capture_sessions(id,project_id),
 FOREIGN KEY(action_id,project_id) REFERENCES capture_actions(id,project_id),
 CHECK((project_id IS NULL AND session_id IS NULL AND action_id IS NULL AND proposal_digest IS NULL) OR
 (project_id IS NOT NULL AND session_id IS NOT NULL AND action_id IS NOT NULL AND proposal_digest IS NOT NULL))
);
