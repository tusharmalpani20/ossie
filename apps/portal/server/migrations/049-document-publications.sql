CREATE TABLE document_publications (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL,
 source_history_id ulid NOT NULL REFERENCES content_history(id),
 source_generation integer NOT NULL CHECK(source_generation>0), source_revision integer NOT NULL CHECK(source_revision>0),
 draft_digest text NOT NULL CHECK(draft_digest ~ '^[0-9a-f]{64}$'),
 canonical_text text NOT NULL CHECK(octet_length(canonical_text) BETWEEN 1 AND 1048576),
 publisher_id ulid NOT NULL REFERENCES users(id), publisher_name text NOT NULL CHECK(length(publisher_name) BETWEEN 1 AND 255),
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(), audit_event_id ulid NOT NULL UNIQUE REFERENCES audit_events(id),
 section_count integer NOT NULL CHECK(section_count>0), block_count integer NOT NULL CHECK(block_count>0),
 step_count integer NOT NULL CHECK(step_count>=0 AND step_count<=block_count),
 media_count integer NOT NULL CHECK(media_count>=0 AND media_count<=block_count),
 UNIQUE(id,content_id,project_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((jsonb_typeof(canonical_text::jsonb)='object'
   AND canonical_text::jsonb->>'kind'='document' AND canonical_text::jsonb->'schemaVersion'='1'::jsonb) IS TRUE)
);
CREATE INDEX document_publications_content_saved_order ON document_publications(content_id,published_at DESC,id DESC);

CREATE TABLE document_publication_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, publication_id ulid, proposal_digest text,
 UNIQUE(actor_id,operation_id),
 FOREIGN KEY(publication_id,content_id,project_id) REFERENCES document_publications(id,content_id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND publication_id IS NULL AND proposal_digest IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND publication_id IS NOT NULL
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'))
);
