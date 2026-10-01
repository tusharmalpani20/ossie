CREATE TABLE projects (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), organization_id ulid NOT NULL REFERENCES organizations(id),
 owner_id ulid NOT NULL, name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
 slug text NOT NULL, description text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id,slug), UNIQUE(id,organization_id),
 FOREIGN KEY (organization_id,owner_id) REFERENCES organization_memberships(organization_id,user_id)
);
CREATE UNIQUE INDEX projects_name_unique ON projects(organization_id,lower(name));
CREATE TABLE project_memberships (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), project_id ulid NOT NULL, organization_id ulid NOT NULL,
 user_id ulid NOT NULL, role text NOT NULL CHECK(role IN ('owner','member')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(project_id,user_id),
 FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id),
 FOREIGN KEY(organization_id,user_id) REFERENCES organization_memberships(organization_id,user_id)
);
CREATE UNIQUE INDEX project_one_owner ON project_memberships(project_id) WHERE role='owner';
-- Deferred checks permit atomic creation/transfer while enforcing the authoritative owner at commit.
CREATE FUNCTION check_project_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE project_key ulid; expected ulid; actual ulid;
BEGIN
 IF TG_TABLE_NAME='projects' THEN project_key=COALESCE(NEW.id,OLD.id);
 ELSE project_key=COALESCE(NEW.project_id,OLD.project_id); END IF;
 SELECT owner_id INTO expected FROM projects WHERE id=project_key;
 IF expected IS NULL THEN RETURN NULL; END IF;
 SELECT user_id INTO actual FROM project_memberships WHERE project_id=project_key AND role='owner';
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Project must have exactly one matching owner' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER projects_owner_check AFTER INSERT OR UPDATE ON projects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_project_owner();
CREATE CONSTRAINT TRIGGER memberships_owner_check AFTER INSERT OR UPDATE OR DELETE ON project_memberships DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_project_owner();
CREATE TABLE project_create_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id text NOT NULL,
 project_id ulid NOT NULL REFERENCES projects(id), proposal jsonb NOT NULL, UNIQUE(actor_id,operation_id)
);
CREATE INDEX project_memberships_user ON project_memberships(user_id,project_id);
ALTER TABLE audit_events ADD COLUMN project_id ulid REFERENCES projects(id);

-- Earlier Bun JSONB parameter binding encoded serialized summaries as JSON strings.
UPDATE audit_events SET summary=(summary#>>'{}')::jsonb WHERE jsonb_typeof(summary)='string';
