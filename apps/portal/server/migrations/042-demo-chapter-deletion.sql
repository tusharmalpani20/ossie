ALTER TABLE demo_chapter_operations DROP CONSTRAINT demo_chapter_operations_check;
ALTER TABLE demo_chapter_operations ADD CONSTRAINT demo_chapter_operations_check
CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND chapter_id IS NULL AND action IS NULL
 AND placement IS NULL AND chapter_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_chapter IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND chapter_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','delete','remove','restore') AND placement IS NOT NULL
 AND chapter_digest IS NOT NULL AND chapter_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action IN('create','delete') AND source_operation_id IS NULL AND initial_chapter IS NOT NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_chapter IS NULL AND causal_anchor IS NULL))));
