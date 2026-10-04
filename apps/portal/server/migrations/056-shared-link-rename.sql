-- Keep creation and sealed outcomes historical; the pointer verifies the latest mutable label/status.
ALTER TABLE document_links ADD COLUMN state_audit_id ulid REFERENCES audit_events(id);
ALTER TABLE demo_links ADD COLUMN state_audit_id ulid REFERENCES audit_events(id);
UPDATE document_links l SET state_audit_id=CASE WHEN revoked_at IS NULL THEN create_audit_id ELSE
 (SELECT a.id FROM audit_events a WHERE a.target_id=l.id AND a.project_id=l.project_id AND a.operation='content.document.link_revoked') END;
UPDATE demo_links l SET state_audit_id=CASE WHEN revoked_at IS NULL THEN create_audit_id ELSE
 (SELECT a.id FROM audit_events a WHERE a.target_id=l.id AND a.project_id=l.project_id AND a.operation='content.demo.link_revoked') END;
-- Missing or ambiguous revocation history must fail migration rather than invent an Audit.
ALTER TABLE document_links ALTER COLUMN state_audit_id SET NOT NULL;
ALTER TABLE demo_links ALTER COLUMN state_audit_id SET NOT NULL;
DO $$ DECLARE entry record; BEGIN
 FOR entry IN SELECT conrelid::regclass AS relation,conname FROM pg_constraint
   WHERE conrelid IN ('document_links'::regclass,'demo_links'::regclass) AND contype='c'
     AND position('revision = 1' in pg_get_constraintdef(oid))>0 AND position('revoked_at' in pg_get_constraintdef(oid))>0
 LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',entry.relation,entry.conname); END LOOP;
 FOR entry IN SELECT conrelid::regclass AS relation,conname FROM pg_constraint
   WHERE conrelid IN ('document_link_operations'::regclass,'demo_link_operations'::regclass) AND contype='c'
     AND position('action' in pg_get_constraintdef(oid))>0
 LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',entry.relation,entry.conname); END LOOP;
END $$;
ALTER TABLE document_links ADD CONSTRAINT document_links_revision_state CHECK(revision BETWEEN 1 AND 1000000000 AND (revoked_at IS NULL OR revision>=2));
ALTER TABLE demo_links ADD CONSTRAINT demo_links_revision_state CHECK(revision BETWEEN 1 AND 1000000000 AND (revoked_at IS NULL OR revision>=2));
ALTER TABLE document_link_operations ADD CONSTRAINT document_link_operations_complete CHECK(
 (project_id IS NULL AND content_id IS NULL AND link_id IS NULL AND action IS NULL AND proposal_digest IS NULL
  AND receipt_text IS NULL AND receipt_digest IS NULL AND audit_event_id IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND link_id IS NOT NULL AND action IS NOT NULL AND action IN('create','revoke','rename')
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND receipt_text IS NOT NULL AND octet_length(receipt_text) BETWEEN 1 AND 16384
  AND receipt_digest IS NOT NULL AND receipt_digest ~ '^[0-9a-f]{64}$' AND audit_event_id IS NOT NULL));
ALTER TABLE demo_link_operations ADD CONSTRAINT demo_link_operations_complete CHECK(
 (project_id IS NULL AND content_id IS NULL AND link_id IS NULL AND action IS NULL AND proposal_digest IS NULL
  AND receipt_text IS NULL AND receipt_digest IS NULL AND audit_event_id IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND link_id IS NOT NULL AND action IS NOT NULL AND action IN('create','revoke','rename')
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND receipt_text IS NOT NULL AND octet_length(receipt_text) BETWEEN 1 AND 16384
  AND receipt_digest IS NOT NULL AND receipt_digest ~ '^[0-9a-f]{64}$' AND audit_event_id IS NOT NULL));
