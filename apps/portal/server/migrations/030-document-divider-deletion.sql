-- Extend the existing lifecycle without relaxing live fields or purge tombstones.
ALTER TABLE document_divider_operations
 DROP CONSTRAINT document_divider_operations_check;
ALTER TABLE document_divider_operations ADD CONSTRAINT document_divider_operations_check CHECK (
 (project_id IS NULL AND content_id IS NULL AND generation IS NULL AND divider_id IS NULL AND action IS NULL
  AND placement IS NULL AND divider_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND divider_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','delete','remove','restore')
  AND placement IS NOT NULL AND divider_digest IS NOT NULL AND divider_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete') AND source_operation_id IS NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL)))
);
