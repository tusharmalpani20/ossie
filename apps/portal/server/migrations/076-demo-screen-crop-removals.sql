-- Crop receipts retain full originals while confirmed cut-off overlays become hidden.
-- Keep order and payloads exact: a changed array must remove every affected item,
-- and only affected items, using the same source-relative IEEE-754 geometry.
CREATE FUNCTION demo_screen_crop_overlays_valid(before_screen jsonb, after_screen jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  overlay jsonb;
  bounds jsonb;
  crop jsonb;
  x double precision;
  y double precision;
  right_edge double precision;
  bottom_edge double precision;
  affected boolean;
  retained jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(before_screen->'overlays') IS DISTINCT FROM 'array'
    OR jsonb_typeof(after_screen->'overlays') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF before_screen->'overlays'=after_screen->'overlays' THEN RETURN true; END IF;
  crop := after_screen->'crop';
  IF jsonb_typeof(crop) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  x := (crop->>'x')::double precision;
  y := (crop->>'y')::double precision;
  right_edge := x+(crop->>'width')::double precision;
  bottom_edge := y+(crop->>'height')::double precision;
  FOR overlay IN SELECT value FROM jsonb_array_elements(before_screen->'overlays') LOOP
    IF overlay->>'type'='guide' THEN
      bounds := overlay->'point';
      affected := (bounds->>'x')::double precision<x OR (bounds->>'y')::double precision<y
        OR (bounds->>'x')::double precision>right_edge OR (bounds->>'y')::double precision>bottom_edge;
    ELSIF overlay->>'type' IN ('highlight','text','cta') THEN
      bounds := overlay->'rect';
      affected := (bounds->>'x')::double precision<x OR (bounds->>'y')::double precision<y
        OR (bounds->>'x')::double precision+(bounds->>'width')::double precision>right_edge
        OR (bounds->>'y')::double precision+(bounds->>'height')::double precision>bottom_edge;
    ELSE RETURN false;
    END IF;
    IF affected IS NULL THEN RETURN false; END IF;
    IF NOT affected THEN retained := retained || jsonb_build_array(overlay); END IF;
  END LOOP;
  RETURN retained=after_screen->'overlays';
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN false;
END;
$$;

ALTER TABLE demo_screen_crop_operations DROP CONSTRAINT demo_screen_crop_payload_check;
ALTER TABLE demo_screen_crop_operations ADD CONSTRAINT demo_screen_crop_payload_check
CHECK(((project_id IS NULL AND content_id IS NULL AND generation IS NULL AND screen_id IS NULL AND action IS NULL
 AND before_digest IS NULL AND after_digest IS NULL AND proposal_digest IS NULL AND revision IS NULL
 AND source_operation_id IS NULL AND before_screen IS NULL AND after_screen IS NULL AND causal_anchor IS NULL) OR
 (project_id IS NOT NULL AND content_id IS NOT NULL AND generation IS NOT NULL AND generation>0 AND screen_id IS NOT NULL
 AND action IS NOT NULL AND action IN('save','undo','redo')
 AND before_digest IS NOT NULL AND before_digest ~ '^[0-9a-f]{64}$'
 AND after_digest IS NOT NULL AND after_digest ~ '^[0-9a-f]{64}$'
 AND proposal_digest IS NOT NULL AND proposal_digest ~ '^[0-9a-f]{64}$' AND revision IS NOT NULL AND revision>0
 AND ((action='save' AND source_operation_id IS NULL AND before_screen IS NOT NULL AND after_screen IS NOT NULL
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
 AND (before_screen-ARRAY['crop','overlays'])=(after_screen-ARRAY['crop','overlays'])
 AND ((before_screen ? 'crop')<>(after_screen ? 'crop') OR before_screen->'crop' IS DISTINCT FROM after_screen->'crop')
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

 -- Preserve literal optional source geometry; either side may omit it.
 AND (NOT (before_screen ? 'crop') OR (
   jsonb_typeof(before_screen->'crop')='object'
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

 AND (NOT (after_screen ? 'crop') OR (
   jsonb_typeof(after_screen->'crop')='object'
   AND (after_screen->'crop') ?& ARRAY['x','y','width','height']
   AND ((after_screen->'crop')-ARRAY['x','y','width','height'])='{}'::jsonb
   AND jsonb_typeof(after_screen->'crop'->'x')='number'
   AND jsonb_typeof(after_screen->'crop'->'y')='number'
   AND jsonb_typeof(after_screen->'crop'->'width')='number'
   AND jsonb_typeof(after_screen->'crop'->'height')='number'
   AND (after_screen->'crop'->>'x')::double precision>=0
   AND (after_screen->'crop'->>'x')::double precision<1
   AND (after_screen->'crop'->>'y')::double precision>=0
   AND (after_screen->'crop'->>'y')::double precision<1
   AND (after_screen->'crop'->>'width')::double precision>0
   AND (after_screen->'crop'->>'height')::double precision>0
   -- IEEE-754 sums match the existing shared source-rectangle validation.
   AND (after_screen->'crop'->>'x')::double precision+(after_screen->'crop'->>'width')::double precision<=1
   AND (after_screen->'crop'->>'y')::double precision+(after_screen->'crop'->>'height')::double precision<=1))

 AND jsonb_typeof(before_screen->'overlays')='array' AND jsonb_typeof(after_screen->'overlays')='array'
 AND demo_screen_crop_overlays_valid(before_screen,after_screen))
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL
 AND before_screen IS NULL AND after_screen IS NULL AND causal_anchor IS NULL)))) IS TRUE);
