ALTER TABLE projects ADD COLUMN deleted_at timestamptz;
ALTER TABLE projects ADD COLUMN recovery_deadline timestamptz;
ALTER TABLE projects ADD CONSTRAINT projects_deletion_state CHECK (
 (deleted_at IS NULL AND recovery_deadline IS NULL) OR
 (deleted_at IS NOT NULL AND recovery_deadline IS NOT NULL AND recovery_deadline>deleted_at)
);
CREATE INDEX projects_recovery_deadline ON projects(recovery_deadline,id) WHERE deleted_at IS NOT NULL;
-- Preserve actor operation identity after purge without retaining Project data.
ALTER TABLE project_create_operations ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE project_create_operations ALTER COLUMN proposal DROP NOT NULL;
ALTER TABLE project_create_operations ADD CONSTRAINT project_operation_state CHECK (
 (project_id IS NULL AND proposal IS NULL) OR (project_id IS NOT NULL AND proposal IS NOT NULL)
);
