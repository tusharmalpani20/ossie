ALTER TABLE demo_screen_replacement_operations DROP CONSTRAINT demo_screen_replacement_operations_check;
ALTER TABLE demo_screen_replacement_operations ADD CONSTRAINT demo_screen_replacement_operations_check
CHECK((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND screen_id IS NULL AND action IS NULL
 AND before_digest IS NULL AND after_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND before_screen IS NULL AND after_screen IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND screen_id IS NOT NULL
 AND action IS NOT NULL AND action IN('replace','undo','redo')
 AND before_digest IS NOT NULL AND before_digest ~ '^[0-9a-f]{64}$'
 AND after_digest IS NOT NULL AND after_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='replace' AND source_operation_id IS NULL AND before_screen IS NOT NULL AND after_screen IS NOT NULL
 AND causal_anchor IS NOT NULL AND causal_anchor>0
 AND jsonb_typeof(before_screen)='object' AND jsonb_typeof(after_screen)='object'
 AND before_screen ?& ARRAY['id','title','assetId','altText','width','height','fit','overlays']
 AND after_screen ?& ARRAY['id','title','assetId','altText','width','height','fit','overlays']
 AND (before_screen-ARRAY['id','title','assetId','altText','width','height','fit','overlays','crop'])='{}'::jsonb
 AND (after_screen-ARRAY['id','title','assetId','altText','width','height','fit','overlays','crop'])='{}'::jsonb
 AND jsonb_typeof(before_screen->'id')='string' AND jsonb_typeof(after_screen->'id')='string'
 AND before_screen->>'id'=screen_id::text AND after_screen->>'id'=screen_id::text
 AND jsonb_typeof(before_screen->'assetId')='string' AND jsonb_typeof(after_screen->'assetId')='string'
 AND before_screen->>'assetId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
 AND after_screen->>'assetId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
 AND before_screen->>'assetId'<>after_screen->>'assetId'
 AND jsonb_typeof(before_screen->'title')='string' AND before_screen->'title'=after_screen->'title'
 AND jsonb_typeof(before_screen->'altText')='string' AND jsonb_typeof(after_screen->'altText')='string'
 AND jsonb_typeof(before_screen->'width')='number' AND jsonb_typeof(before_screen->'height')='number'
 AND jsonb_typeof(after_screen->'width')='number' AND jsonb_typeof(after_screen->'height')='number'
 AND (before_screen->>'width')::numeric BETWEEN 1 AND 32768
 AND (before_screen->>'height')::numeric BETWEEN 1 AND 32768
 AND (after_screen->>'width')::numeric BETWEEN 1 AND 32768
 AND (after_screen->>'height')::numeric BETWEEN 1 AND 32768
 AND trunc((before_screen->>'width')::numeric)=(before_screen->>'width')::numeric
 AND trunc((before_screen->>'height')::numeric)=(before_screen->>'height')::numeric
 AND trunc((after_screen->>'width')::numeric)=(after_screen->>'width')::numeric
 AND trunc((after_screen->>'height')::numeric)=(after_screen->>'height')::numeric
 AND jsonb_typeof(before_screen->'fit')='string' AND jsonb_typeof(after_screen->'fit')='string'
 AND before_screen->>'fit'='contain' AND after_screen->>'fit'='contain'

 -- Replacement changes the image, never presentation geometry. Absence stays absent.
 AND (before_screen ? 'crop')=(after_screen ? 'crop')
 AND (NOT (before_screen ? 'crop') OR (
   before_screen->'crop'=after_screen->'crop'
   AND jsonb_typeof(before_screen->'crop')='object'
   AND (before_screen->'crop') ?& ARRAY['x','y','width','height']
   AND ((before_screen->'crop')-ARRAY['x','y','width','height'])='{}'::jsonb
   AND jsonb_typeof(before_screen->'crop'->'x')='number'
   AND jsonb_typeof(before_screen->'crop'->'y')='number'
   AND jsonb_typeof(before_screen->'crop'->'width')='number'
   AND jsonb_typeof(before_screen->'crop'->'height')='number'
   AND (before_screen->'crop'->>'x')::double precision>=0
   AND (before_screen->'crop'->>'x')::double precision<1
   AND (before_screen->'crop'->>'y')::double precision>=0
   AND (before_screen->'crop'->>'y')::double precision<1
   AND (before_screen->'crop'->>'width')::double precision>0
   AND (before_screen->'crop'->>'height')::double precision>0
   -- IEEE-754 sums match the existing shared source-rectangle validation.
   AND (before_screen->'crop'->>'x')::double precision+(before_screen->'crop'->>'width')::double precision<=1
   AND (before_screen->'crop'->>'y')::double precision+(before_screen->'crop'->>'height')::double precision<=1))
 AND jsonb_typeof(before_screen->'overlays')='array' AND jsonb_typeof(after_screen->'overlays')='array'
 AND (after_screen->'overlays'=before_screen->'overlays' OR after_screen->'overlays'='[]'::jsonb))
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL
 AND before_screen IS NULL AND after_screen IS NULL AND causal_anchor IS NULL))));
