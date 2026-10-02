ALTER TABLE media_assets DROP CONSTRAINT media_assets_source_type_check;
ALTER TABLE media_assets ADD CHECK(source_type IN ('upload','capture','derivative'));
ALTER TABLE media_assets DROP CONSTRAINT media_assets_project_id_sha256_key;
CREATE UNIQUE INDEX media_assets_original_sha ON media_assets(project_id,sha256) WHERE source_type IN ('upload','capture');
ALTER TABLE media_assets ADD COLUMN source_asset_id ulid;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_source_asset FOREIGN KEY(source_asset_id,project_id)
 REFERENCES media_assets(id,project_id) ON DELETE SET NULL (source_asset_id);
ALTER TABLE media_assets ADD CHECK(source_asset_id IS NULL OR (source_type='derivative' AND source_asset_id<>id));
CREATE INDEX media_assets_source ON media_assets(source_asset_id);
CREATE TABLE document_redaction_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, step_id ulid, source_asset_id ulid, asset_id ulid,
 proposal_digest text, state_digest text, generation integer, revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,operation_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND step_id IS NULL AND source_asset_id IS NULL AND asset_id IS NULL
   AND proposal_digest IS NULL AND state_digest IS NULL AND generation IS NULL AND revision IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND step_id IS NOT NULL AND source_asset_id IS NOT NULL AND asset_id IS NOT NULL
   AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND state_digest IS NOT NULL AND state_digest ~ '^[0-9a-f]{64}$'
   AND generation IS NOT NULL AND generation>0 AND revision IS NOT NULL AND revision>0))
);
