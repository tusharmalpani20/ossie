CREATE TABLE step_screenshot_capture_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,operation_id),
 instance_id ulid REFERENCES deployment_identity(id), origin text, organization_id ulid, project_id ulid,
 content_id ulid, generation integer, step_id ulid, baseline_digest text, causal_sequence bigint,
 proposal_digest text, sha256 text, asset_id ulid, duplicate boolean,
 FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id),
 CHECK ((instance_id IS NULL AND origin IS NULL AND organization_id IS NULL AND project_id IS NULL
   AND content_id IS NULL AND generation IS NULL AND step_id IS NULL AND baseline_digest IS NULL
   AND causal_sequence IS NULL AND proposal_digest IS NULL AND sha256 IS NULL AND asset_id IS NULL AND duplicate IS NULL)
 OR (instance_id IS NOT NULL AND origin IS NOT NULL AND length(origin) BETWEEN 1 AND 2048
   AND organization_id IS NOT NULL AND project_id IS NOT NULL AND content_id IS NOT NULL
   AND generation IS NOT NULL AND generation BETWEEN 1 AND 1000000000 AND step_id IS NOT NULL
   AND baseline_digest IS NOT NULL AND baseline_digest ~ '^[0-9a-f]{64}$'
   AND causal_sequence IS NOT NULL AND causal_sequence>=0
   AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND sha256 IS NOT NULL AND sha256 ~ '^[0-9a-f]{64}$' AND asset_id IS NOT NULL AND duplicate IS NOT NULL))
);
CREATE INDEX step_screenshot_capture_operations_asset ON step_screenshot_capture_operations(asset_id);
CREATE INDEX step_screenshot_capture_operations_project ON step_screenshot_capture_operations(project_id);
