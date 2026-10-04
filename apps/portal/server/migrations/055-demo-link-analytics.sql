-- Memory-only keys are retained solely as kind/Link-scoped digests for fixed visits.
ALTER TABLE demo_links ADD CONSTRAINT demo_links_analytics_scope UNIQUE(id,publication_id,content_id,project_id);
CREATE TABLE demo_link_visits (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL,
 link_id ulid NOT NULL, publication_id ulid NOT NULL,
 visit_digest text NOT NULL CHECK(visit_digest ~ '^[0-9a-f]{64}$'),
 opened_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 CHECK(expires_at=opened_at+interval '30 minutes'),
 UNIQUE(link_id,visit_digest), UNIQUE(id,link_id,publication_id,content_id,project_id),
 FOREIGN KEY(link_id,publication_id,content_id,project_id) REFERENCES demo_links(id,publication_id,content_id,project_id)
);
CREATE INDEX demo_link_visits_cohort ON demo_link_visits(project_id,link_id,opened_at,id);
CREATE TABLE demo_link_events (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, content_id ulid NOT NULL,
 link_id ulid NOT NULL, publication_id ulid NOT NULL, visit_id ulid NOT NULL,
 kind text NOT NULL CHECK(kind IN('reached','completed')), screen_id ulid NOT NULL, guide_id ulid,
 position integer NOT NULL CHECK(position BETWEEN 1 AND 200),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((kind='reached' AND guide_id IS NULL) OR (kind='completed' AND guide_id IS NOT NULL)),
 FOREIGN KEY(visit_id,link_id,publication_id,content_id,project_id)
   REFERENCES demo_link_visits(id,link_id,publication_id,content_id,project_id),
 UNIQUE(visit_id,kind,screen_id)
);
CREATE UNIQUE INDEX demo_link_events_completion ON demo_link_events(visit_id) WHERE kind='completed';
CREATE INDEX demo_link_events_progress ON demo_link_events(project_id,link_id,visit_id,kind,position);
