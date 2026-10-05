-- Copies have independent creation receipts; source state/history is never transplanted.
CREATE TABLE content_duplicate_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid, source_content_id ulid, content_id ulid, kind text,
 source_generation integer, source_revision integer, source_digest text, source_title text, title text,
 proposal_digest text, history_id ulid UNIQUE REFERENCES content_history(id),
 audit_event_id ulid UNIQUE REFERENCES audit_events(id), receipt_text text, receipt_digest text,
 UNIQUE(actor_id,operation_id),
 FOREIGN KEY(source_content_id,project_id) REFERENCES contents(id,project_id),
 FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
 CHECK((project_id IS NULL AND source_content_id IS NULL AND content_id IS NULL AND kind IS NULL
   AND source_generation IS NULL AND source_revision IS NULL AND source_digest IS NULL AND source_title IS NULL
   AND title IS NULL AND proposal_digest IS NULL AND history_id IS NULL AND audit_event_id IS NULL
   AND receipt_text IS NULL AND receipt_digest IS NULL) OR
  (project_id IS NOT NULL AND source_content_id IS NOT NULL AND content_id IS NOT NULL AND source_content_id<>content_id
   AND kind IS NOT NULL AND kind IN('document','demo')
   AND source_generation IS NOT NULL AND source_generation>0 AND source_revision IS NOT NULL AND source_revision>0
   AND source_digest IS NOT NULL AND source_digest ~ '^[0-9a-f]{64}$'
   AND source_title IS NOT NULL AND length(source_title) BETWEEN 1 AND 255
   AND title IS NOT NULL AND length(title) BETWEEN 1 AND 255
   AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
   AND history_id IS NOT NULL AND audit_event_id IS NOT NULL
   AND receipt_text IS NOT NULL AND octet_length(receipt_text) BETWEEN 1 AND 16384
   AND jsonb_typeof(receipt_text::jsonb)='object'
   AND receipt_digest IS NOT NULL AND receipt_digest ~ '^[0-9a-f]{64}$'))
);
CREATE INDEX content_duplicate_operations_scope ON content_duplicate_operations(project_id,content_id);
