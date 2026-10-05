-- NULL is legacy new Content only when its immutable destination_type says new.
ALTER TABLE capture_sessions ADD COLUMN destination_type text NOT NULL DEFAULT 'new'
 CHECK(destination_type IN ('new','existing'));
ALTER TABLE capture_sessions ADD COLUMN frozen_destination jsonb;
ALTER TABLE capture_sessions ADD CONSTRAINT capture_sessions_destination_shape CHECK(COALESCE(
 (destination_type='new' AND frozen_destination IS NULL) OR
 (destination_type='existing' AND (
  (state='expired' AND frozen_destination IS NULL) OR (
   jsonb_typeof(frozen_destination)='object' AND octet_length(frozen_destination::text)<=2048
   AND frozen_destination ?& ARRAY['type','kind','contentId','expectedGeneration','expectedRevision','placement']
   AND frozen_destination - ARRAY['type','kind','contentId','expectedGeneration','expectedRevision','placement']='{}'::jsonb
   AND frozen_destination->>'type'='existing' AND frozen_destination->>'kind'=kind
   AND jsonb_typeof(frozen_destination->'contentId')='string'
   AND frozen_destination->>'contentId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
   AND (state<>'finished' OR frozen_destination->>'contentId'=finished_content_id::text)
   AND CASE WHEN jsonb_typeof(frozen_destination->'expectedGeneration')='number' THEN
    (frozen_destination->>'expectedGeneration')::numeric BETWEEN 1 AND 1000000000
    AND (frozen_destination->>'expectedGeneration')::numeric=trunc((frozen_destination->>'expectedGeneration')::numeric) ELSE false END
   AND CASE WHEN jsonb_typeof(frozen_destination->'expectedRevision')='number' THEN
    (frozen_destination->>'expectedRevision')::numeric BETWEEN 1 AND 1000000000
    AND (frozen_destination->>'expectedRevision')::numeric=trunc((frozen_destination->>'expectedRevision')::numeric) ELSE false END
   AND jsonb_typeof(frozen_destination->'placement')='object'
   AND CASE WHEN kind='document' THEN
    (frozen_destination->'placement') ?& ARRAY['sectionId','previousBlockId','nextBlockId']
    AND (frozen_destination->'placement') - ARRAY['sectionId','previousBlockId','nextBlockId']='{}'::jsonb
    AND jsonb_typeof(frozen_destination->'placement'->'sectionId')='string'
    AND frozen_destination->'placement'->>'sectionId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND ((frozen_destination->'placement'->'previousBlockId')='null'::jsonb OR
     (jsonb_typeof(frozen_destination->'placement'->'previousBlockId')='string' AND frozen_destination->'placement'->>'previousBlockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'))
    AND ((frozen_destination->'placement'->'nextBlockId')='null'::jsonb OR
     (jsonb_typeof(frozen_destination->'placement'->'nextBlockId')='string' AND frozen_destination->'placement'->>'nextBlockId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'))
    AND (frozen_destination->'placement'->>'previousBlockId' IS NULL OR frozen_destination->'placement'->>'nextBlockId' IS NULL
     OR frozen_destination->'placement'->>'previousBlockId'<>frozen_destination->'placement'->>'nextBlockId')
   ELSE
    (frozen_destination->'placement') ?& ARRAY['chapterId','previousScreenId','nextScreenId']
    AND (frozen_destination->'placement') - ARRAY['chapterId','previousScreenId','nextScreenId']='{}'::jsonb
    AND jsonb_typeof(frozen_destination->'placement'->'chapterId')='string'
    AND frozen_destination->'placement'->>'chapterId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
    AND ((frozen_destination->'placement'->'previousScreenId')='null'::jsonb OR
     (jsonb_typeof(frozen_destination->'placement'->'previousScreenId')='string' AND frozen_destination->'placement'->>'previousScreenId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'))
    AND ((frozen_destination->'placement'->'nextScreenId')='null'::jsonb OR
     (jsonb_typeof(frozen_destination->'placement'->'nextScreenId')='string' AND frozen_destination->'placement'->>'nextScreenId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'))
    AND (frozen_destination->'placement'->>'previousScreenId' IS NULL OR frozen_destination->'placement'->>'nextScreenId' IS NULL
     OR frozen_destination->'placement'->>'previousScreenId'<>frozen_destination->'placement'->>'nextScreenId')
   END
  )
 )),false));

CREATE FUNCTION preserve_capture_destination() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.destination_type IS DISTINCT FROM OLD.destination_type THEN
  RAISE EXCEPTION 'Capture destination cannot change' USING ERRCODE='23514';
 END IF;
 IF NEW.frozen_destination IS DISTINCT FROM OLD.frozen_destination THEN
  -- The existing worker may erase an unfinished target only after the original deadline.
  IF NOT (OLD.destination_type='existing' AND OLD.state<>'finished' AND NEW.state='expired'
   AND OLD.recovery_deadline<=clock_timestamp() AND OLD.frozen_destination IS NOT NULL AND NEW.frozen_destination IS NULL) THEN
   RAISE EXCEPTION 'Capture destination cannot change' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER capture_destination_immutable BEFORE UPDATE ON capture_sessions
 FOR EACH ROW EXECUTE FUNCTION preserve_capture_destination();
