ALTER TABLE demo_screen_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE demo_screen_operations DROP CONSTRAINT demo_screen_operations_check;
ALTER TABLE demo_screen_operations ADD CONSTRAINT demo_screen_operations_check
CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND screen_id IS NULL AND action IS NULL
 AND placement IS NULL AND screen_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND initial_screen IS NULL AND causal_anchor IS NULL AND duplicate_source IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND screen_id IS NOT NULL
 AND action IS NOT NULL AND action IN('create','duplicate','delete','remove','restore') AND placement IS NOT NULL
 AND screen_digest IS NOT NULL AND screen_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action IN('create','delete','duplicate') AND source_operation_id IS NULL AND initial_screen IS NOT NULL AND causal_anchor IS NOT NULL AND causal_anchor>0)
 OR(action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_screen IS NULL AND causal_anchor IS NULL))
 AND ((action<>'duplicate' AND duplicate_source IS NULL) OR
 (action='duplicate' AND duplicate_source IS NOT NULL AND jsonb_typeof(duplicate_source)='object'
 AND duplicate_source ?& ARRAY['screenId','screenDigest','guideIds']
 AND (duplicate_source - ARRAY['screenId','screenDigest','guideIds'])='{}'::jsonb
 AND jsonb_typeof(duplicate_source->'screenId')='string'
 AND jsonb_typeof(duplicate_source->'screenDigest')='string'
 AND duplicate_source->>'screenId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
 AND duplicate_source->>'screenId'<>screen_id::text
 AND duplicate_source->>'screenDigest' ~ '^[0-9a-f]{64}$'
 AND jsonb_typeof(duplicate_source->'guideIds')='array'
 AND jsonb_array_length(duplicate_source->'guideIds')<=200
 AND NOT jsonb_path_exists(duplicate_source,'$.guideIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))')))));
DROP INDEX demo_screen_creation;
CREATE UNIQUE INDEX demo_screen_creation ON demo_screen_operations(content_id,generation,screen_id) WHERE action IN('create','duplicate');
