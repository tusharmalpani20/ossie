-- Original deletions retain the authoritative fixed GIF snapshot just like creation.
ALTER TABLE document_gif_operations DROP CONSTRAINT document_gif_operations_check;
ALTER TABLE document_gif_operations ADD CONSTRAINT document_gif_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND gif_id IS NULL AND action IS NULL
  AND placement IS NULL AND gif_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_gif IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND gif_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','delete','remove','restore')
  AND placement IS NOT NULL AND gif_digest IS NOT NULL AND gif_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete') AND source_operation_id IS NULL AND initial_gif IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_gif IS NULL)))
);
