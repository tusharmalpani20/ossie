-- Anonymous visit digests are Link-scoped and cannot be reused across Publications.
-- No raw visit key, user, cookie, user agent, IP or referrer is retained.
ALTER TABLE document_links ADD CONSTRAINT document_links_analytics_scope UNIQUE(id,publication_id,content_id,project_id);
CREATE TABLE document_link_visits (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL,
 link_id ulid NOT NULL, publication_id ulid NOT NULL,
 visit_digest text NOT NULL CHECK(visit_digest ~ '^[0-9a-f]{64}$'),
 opened_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 CHECK(expires_at=opened_at+interval '30 minutes'),
 UNIQUE(link_id,visit_digest), UNIQUE(id,link_id,publication_id,content_id,project_id),
 FOREIGN KEY(link_id,publication_id,content_id,project_id) REFERENCES document_links(id,publication_id,content_id,project_id)
);
CREATE INDEX document_link_visits_cohort ON document_link_visits(project_id,link_id,opened_at,id);
CREATE TABLE document_link_events (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL,
 link_id ulid NOT NULL, publication_id ulid NOT NULL, visit_id ulid NOT NULL,
 kind text NOT NULL CHECK(kind IN('reached','completed')), step_id ulid NOT NULL,
 position integer NOT NULL CHECK(position BETWEEN 1 AND 200),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(visit_id,link_id,publication_id,content_id,project_id)
   REFERENCES document_link_visits(id,link_id,publication_id,content_id,project_id),
 UNIQUE(visit_id,kind,step_id)
);
CREATE UNIQUE INDEX document_link_events_completion ON document_link_events(visit_id) WHERE kind='completed';
CREATE INDEX document_link_events_progress ON document_link_events(project_id,link_id,visit_id,kind,position);
