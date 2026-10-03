-- Original deletion retains the exact full Step and its immutable post-persist anchor.
ALTER TABLE document_step_operations DROP CONSTRAINT document_step_operations_check;
ALTER TABLE document_step_operations ADD CONSTRAINT document_step_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND step_id IS NULL AND action IS NULL
  AND placement IS NULL AND step_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_step IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND step_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','delete','remove','restore')
  AND placement IS NOT NULL AND step_digest IS NOT NULL AND step_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete') AND source_operation_id IS NULL AND initial_step IS NOT NULL AND causal_anchor IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_step IS NULL AND causal_anchor IS NULL)))
);
