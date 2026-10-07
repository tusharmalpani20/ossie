-- A distinct cover may add one immutable original beyond block/Screen images.
-- Existing rows satisfy these broader bounds; no snapshot or media claim is changed.
-- PostgreSQL gives multi-column unnamed CHECKs table-level names. Resolve the
-- original media bound by its column dependency rather than guessing that name.
DO $$ DECLARE relation regclass; constraint_name text; BEGIN
 FOR relation IN SELECT unnest(ARRAY['document_publications'::regclass,'demo_publications'::regclass])
 LOOP
  SELECT c.conname INTO STRICT constraint_name FROM pg_constraint c
   JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='media_count'
   WHERE c.conrelid=relation AND c.contype='c' AND a.attnum=ANY(c.conkey);
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',relation,constraint_name);
 END LOOP;
END $$;
ALTER TABLE document_publications
 ADD CONSTRAINT document_publications_media_count_check
 CHECK (media_count >= 0 AND media_count <= block_count + 1);
ALTER TABLE demo_publications
 ADD CONSTRAINT demo_publications_media_count_check
 CHECK (media_count > 0 AND media_count <= screen_count + 1);
