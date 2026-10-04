CREATE TABLE demo_screen_replacement_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 project_id ulid REFERENCES projects(id), content_id ulid, generation integer, screen_id ulid,
 action text, before_digest text, after_digest text, proposal_digest text, revision integer,
 source_operation_id uuid, before_screen jsonb, after_screen jsonb, causal_anchor bigint,
 UNIQUE(actor_id,operation_id), FOREIGN KEY(content_id,project_id) REFERENCES contents(id,project_id),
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
 AND (before_screen-ARRAY['id','title','assetId','altText','width','height','fit','overlays'])='{}'::jsonb
 AND (after_screen-ARRAY['id','title','assetId','altText','width','height','fit','overlays'])='{}'::jsonb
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
 AND jsonb_typeof(before_screen->'overlays')='array' AND jsonb_typeof(after_screen->'overlays')='array'
 AND (after_screen->'overlays'=before_screen->'overlays' OR after_screen->'overlays'='[]'::jsonb))
 OR(action IN('undo','redo') AND source_operation_id IS NOT NULL
 AND before_screen IS NULL AND after_screen IS NULL AND causal_anchor IS NULL))))
);
CREATE INDEX demo_screen_replacement_latest ON demo_screen_replacement_operations(content_id,generation,screen_id,revision DESC);
