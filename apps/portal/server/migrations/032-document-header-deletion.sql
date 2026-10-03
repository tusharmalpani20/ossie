-- Original deletion captures an exact current title and post-persistence anchor.
ALTER TABLE document_header_operations DROP CONSTRAINT document_header_operations_check;
ALTER TABLE document_header_operations ADD CONSTRAINT document_header_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND header_id IS NULL AND action IS NULL
  AND placement IS NULL AND header_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_header IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND header_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','delete','remove','restore')
  AND placement IS NOT NULL AND header_digest IS NOT NULL AND header_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete') AND source_operation_id IS NULL AND initial_header IS NOT NULL AND causal_anchor IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_header IS NULL AND causal_anchor IS NULL)))
);
