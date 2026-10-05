-- Keep lifecycle fencing independent of authoring generation/revision and native state.
ALTER TABLE contents ADD COLUMN lifecycle_revision integer NOT NULL DEFAULT 1,
 ADD COLUMN recovery_deadline timestamptz,
 ADD COLUMN lifecycle_audit_id ulid REFERENCES audit_events(id),
 ADD CONSTRAINT contents_lifecycle_revision CHECK(lifecycle_revision BETWEEN 1 AND 1000000000),
 ADD CONSTRAINT contents_lifecycle_state CHECK(
  -- Legacy direct deletion markers stay inaccessible, with no invented recovery right.
  (lifecycle_revision=1 AND recovery_deadline IS NULL AND lifecycle_audit_id IS NULL) OR
  (lifecycle_revision>=2 AND lifecycle_audit_id IS NOT NULL AND (
   (deleted_at IS NULL AND recovery_deadline IS NULL) OR
   (deleted_at IS NOT NULL AND recovery_deadline IS NOT NULL
    AND deleted_at=date_trunc('milliseconds',deleted_at)
    AND recovery_deadline=deleted_at+interval '720 hours'))));

CREATE TABLE content_lifecycle_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid, content_id ulid, kind text, action text, proposal_digest text,
 receipt_text text, receipt_digest text, audit_event_id ulid UNIQUE REFERENCES audit_events(id),
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND content_id IS NULL AND kind IS NULL AND action IS NULL AND proposal_digest IS NULL
   AND receipt_text IS NULL AND receipt_digest IS NULL AND audit_event_id IS NULL) OR
  (project_id IS NOT NULL AND content_id IS NOT NULL AND kind IS NOT NULL AND kind IN('document','demo')
   AND action IS NOT NULL AND action IN('delete','restore')
   AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND receipt_text IS NOT NULL AND octet_length(receipt_text) BETWEEN 1 AND 16384
   AND receipt_digest IS NOT NULL AND receipt_digest ~ '^[0-9a-f]{64}$' AND audit_event_id IS NOT NULL))
);
CREATE INDEX content_lifecycle_operations_scope ON content_lifecycle_operations(project_id,content_id);
