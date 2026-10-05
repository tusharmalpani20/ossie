-- Initial Duplicate receipts reuse the modern lifecycle, snapshots and causal anchors.
-- Existing rows stay byte-for-byte unchanged; legacy Text actions are not extended.
-- Duplicate provenance is private and is removed with the existing purge tombstone.

ALTER TABLE document_step_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_step_operations DROP CONSTRAINT document_step_operations_check;
ALTER TABLE document_step_operations ADD CONSTRAINT document_step_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND step_id IS NULL AND action IS NULL
  AND placement IS NULL AND step_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_step IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND step_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','duplicate','delete','remove','restore')
  AND placement IS NOT NULL AND step_digest IS NOT NULL AND step_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete','duplicate') AND source_operation_id IS NULL AND initial_step IS NOT NULL AND causal_anchor IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_step IS NULL AND causal_anchor IS NULL))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> step_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') <= 200 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_step_creation;
CREATE UNIQUE INDEX document_step_creation ON document_step_operations(content_id,generation,step_id) WHERE action IN ('create','duplicate');

ALTER TABLE document_text_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_text_operations DROP CONSTRAINT document_text_operations_check;
ALTER TABLE document_text_operations ADD CONSTRAINT document_text_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND block_id IS NULL AND action IS NULL
  AND placement IS NULL AND body_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND protocol IS NULL AND source_operation_id IS NULL AND initial_body IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0
  AND block_id IS NOT NULL AND action IS NOT NULL AND placement IS NOT NULL
  AND body_digest IS NOT NULL AND body_digest ~ '^[0-9a-f]{64}$' AND proposal_digest IS NOT NULL
  AND revision IS NOT NULL AND revision>0 AND protocol IS NOT NULL
  AND ((protocol='legacy' AND action IN('create','remove','restore') AND source_operation_id IS NULL AND initial_body IS NULL AND causal_anchor IS NULL)
   OR (protocol='modern' AND proposal_digest ~ '^[0-9a-f]{64}$'
    AND ((action IN('create','delete','duplicate') AND source_operation_id IS NULL AND initial_body IS NOT NULL AND causal_anchor IS NOT NULL)
     OR (action IN('remove','restore') AND source_operation_id IS NOT NULL AND initial_body IS NULL AND causal_anchor IS NULL))))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> block_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') = 0 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_text_creation;
CREATE UNIQUE INDEX document_text_creation ON document_text_operations(content_id,generation,block_id) WHERE action IN ('create','duplicate');

ALTER TABLE document_callout_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_callout_operations DROP CONSTRAINT document_callout_operations_check;
ALTER TABLE document_callout_operations ADD CONSTRAINT document_callout_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND block_id IS NULL AND action IS NULL
  AND callout_type IS NULL AND placement IS NULL AND block_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_block IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND block_id IS NOT NULL AND callout_type IS NOT NULL AND callout_type IN ('tip','alert') AND action IS NOT NULL AND action IN ('create','duplicate','delete','remove','restore')
  AND placement IS NOT NULL AND block_digest IS NOT NULL AND block_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete','duplicate') AND source_operation_id IS NULL AND initial_block IS NOT NULL AND causal_anchor IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_block IS NULL AND causal_anchor IS NULL))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> block_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') = 0 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_callout_creation;
CREATE UNIQUE INDEX document_callout_creation ON document_callout_operations(content_id,generation,block_id) WHERE action IN ('create','duplicate');

ALTER TABLE document_header_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_header_operations DROP CONSTRAINT document_header_operations_check;
ALTER TABLE document_header_operations ADD CONSTRAINT document_header_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND header_id IS NULL AND action IS NULL
  AND placement IS NULL AND header_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_header IS NULL AND causal_anchor IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND header_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','duplicate','delete','remove','restore')
  AND placement IS NOT NULL AND header_digest IS NOT NULL AND header_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete','duplicate') AND source_operation_id IS NULL AND initial_header IS NOT NULL AND causal_anchor IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_header IS NULL AND causal_anchor IS NULL))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> header_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') = 0 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_header_creation;
CREATE UNIQUE INDEX document_header_creation ON document_header_operations(content_id,generation,header_id) WHERE action IN ('create','duplicate');

ALTER TABLE document_divider_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_divider_operations DROP CONSTRAINT document_divider_operations_check;
ALTER TABLE document_divider_operations ADD CONSTRAINT document_divider_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND divider_id IS NULL AND action IS NULL
  AND placement IS NULL AND divider_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND divider_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','duplicate','delete','remove','restore')
  AND placement IS NOT NULL AND divider_digest IS NOT NULL AND divider_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete','duplicate') AND source_operation_id IS NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> divider_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') = 0 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_divider_creation;
CREATE UNIQUE INDEX document_divider_creation ON document_divider_operations(content_id,generation,divider_id) WHERE action IN ('create','duplicate');

ALTER TABLE document_gif_operations ADD COLUMN duplicate_source jsonb;
ALTER TABLE document_gif_operations DROP CONSTRAINT document_gif_operations_check;
ALTER TABLE document_gif_operations ADD CONSTRAINT document_gif_operations_check CHECK (COALESCE(
 ((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND gif_id IS NULL AND action IS NULL
  AND placement IS NULL AND gif_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
  AND source_operation_id IS NULL AND initial_gif IS NULL)
 OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation > 0
  AND gif_id IS NOT NULL AND action IS NOT NULL AND action IN ('create','duplicate','delete','remove','restore')
  AND placement IS NOT NULL AND gif_digest IS NOT NULL AND gif_digest ~ '^[0-9a-f]{64}$'
  AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$'
  AND revision IS NOT NULL AND revision > 0
  AND ((action IN ('create','delete','duplicate') AND source_operation_id IS NULL AND initial_gif IS NOT NULL)
       OR (action IN ('remove','restore') AND source_operation_id IS NOT NULL AND initial_gif IS NULL))))
 AND (((action IS NULL OR action <> 'duplicate') AND duplicate_source IS NULL)
   OR (action = 'duplicate' AND duplicate_source IS NOT NULL
    AND jsonb_typeof(duplicate_source) = 'object'
    AND duplicate_source ?& ARRAY['blockId','blockDigest','annotationIds']
    AND (duplicate_source - ARRAY['blockId','blockDigest','annotationIds']) = '{}'::jsonb
    AND jsonb_typeof(duplicate_source->'blockId') = 'string'
    AND duplicate_source->>'blockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND duplicate_source->>'blockId' <> gif_id::text
    AND jsonb_typeof(duplicate_source->'blockDigest') = 'string'
    AND duplicate_source->>'blockDigest' ~ '^[0-9a-f]{64}$'
    AND CASE WHEN jsonb_typeof(duplicate_source->'annotationIds') = 'array'
      THEN jsonb_array_length(duplicate_source->'annotationIds') = 0 ELSE false END
    AND NOT jsonb_path_exists(duplicate_source,
      '$.annotationIds[*] ? (@.type() != "string" || !(@ like_regex "^[0-7][0-9A-HJKMNP-TV-Z]{25}$"))'))), false
));
DROP INDEX document_gif_creation;
CREATE UNIQUE INDEX document_gif_creation ON document_gif_operations(content_id,generation,gif_id) WHERE action IN ('create','duplicate');
