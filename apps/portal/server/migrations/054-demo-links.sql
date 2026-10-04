-- Demo Links share the permanent migration050 public path namespace.
CREATE TABLE demo_links (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL, publication_id ulid NOT NULL,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 255 AND length(btrim(name))>0), slug text NOT NULL,
 organization_slug text NOT NULL, project_slug text NOT NULL,
 created_by ulid NOT NULL REFERENCES users(id), creator_name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz, revoked_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 create_audit_id ulid NOT NULL UNIQUE REFERENCES audit_events(id),
 UNIQUE(project_id,slug), UNIQUE(organization_slug,project_slug,slug), UNIQUE(id,content_id,project_id),
 FOREIGN KEY(publication_id,content_id,project_id) REFERENCES demo_publications(id,content_id,project_id),
 FOREIGN KEY(organization_slug,project_slug,slug) REFERENCES public_document_paths(organization_slug,project_slug,link_slug),
 CHECK(expires_at IS NULL OR expires_at>=created_at), CHECK(revoked_at IS NULL OR revoked_at>=created_at),
 CHECK((revision=1 AND revoked_at IS NULL) OR (revision>=2 AND revoked_at IS NOT NULL))
);
CREATE INDEX demo_links_content_order ON demo_links(content_id,created_at DESC,id DESC);
CREATE TABLE demo_link_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid, content_id ulid, link_id ulid, action text, proposal_digest text,
 receipt_text text, receipt_digest text, audit_event_id ulid REFERENCES audit_events(id),
 UNIQUE(actor_id,operation_id),
 FOREIGN KEY(link_id,content_id,project_id) REFERENCES demo_links(id,content_id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND link_id IS NULL AND action IS NULL AND proposal_digest IS NULL
   AND receipt_text IS NULL AND receipt_digest IS NULL AND audit_event_id IS NULL) OR
  (project_id IS NOT NULL AND content_id IS NOT NULL AND link_id IS NOT NULL AND action IS NOT NULL AND action IN('create','revoke')
   AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND receipt_text IS NOT NULL AND octet_length(receipt_text) BETWEEN 1 AND 16384
   AND receipt_digest IS NOT NULL AND receipt_digest ~ '^[0-9a-f]{64}$' AND audit_event_id IS NOT NULL))
);
