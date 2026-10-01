CREATE TABLE media_assets (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL REFERENCES projects(id),
 creator_id ulid NOT NULL REFERENCES users(id), filename text NOT NULL, title text NOT NULL,
 alt_text text NOT NULL DEFAULT '', mime_type text NOT NULL CHECK(mime_type IN ('image/png','image/jpeg','image/webp','image/gif')),
 width integer NOT NULL CHECK(width>0), height integer NOT NULL CHECK(height>0), byte_size bigint NOT NULL CHECK(byte_size>0),
 source_type text NOT NULL DEFAULT 'upload' CHECK(source_type='upload'), sha256 text NOT NULL,
 original_key text NOT NULL UNIQUE, thumbnail_key text NOT NULL UNIQUE,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(project_id,sha256), UNIQUE(id,project_id),
 CHECK(original_key ~ '^[0-9a-f]{48}$' AND thumbnail_key ~ '^[0-9a-f]{48}$' AND original_key<>thumbnail_key)
);
CREATE INDEX media_assets_collection ON media_assets(project_id,created_at,id);
CREATE TABLE media_upload_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id text NOT NULL,
 project_id ulid REFERENCES projects(id), asset_id ulid,
 sha256 text, filename text, duplicate boolean, UNIQUE(actor_id,operation_id),
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id),
 CHECK((project_id IS NULL AND asset_id IS NULL AND sha256 IS NULL AND filename IS NULL AND duplicate IS NULL) OR
   (project_id IS NOT NULL AND asset_id IS NOT NULL AND sha256 IS NOT NULL AND filename IS NOT NULL AND duplicate IS NOT NULL))
);
CREATE INDEX media_upload_operations_asset ON media_upload_operations(asset_id);
-- Only future authorized server Draft/history/Publication writers maintain this ledger.
CREATE TABLE media_references (
 asset_id ulid NOT NULL, project_id ulid NOT NULL REFERENCES projects(id),
 reference_kind text NOT NULL CHECK(reference_kind IN ('draft','history','publication')), reference_id ulid NOT NULL,
 PRIMARY KEY(asset_id,reference_kind,reference_id),
 FOREIGN KEY(asset_id,project_id) REFERENCES media_assets(id,project_id)
);
CREATE TABLE media_file_cleanup (
 storage_key text PRIMARY KEY CHECK(storage_key ~ '^[0-9a-f]{48}$'),
 created_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0,
 last_attempt_at timestamptz
);
