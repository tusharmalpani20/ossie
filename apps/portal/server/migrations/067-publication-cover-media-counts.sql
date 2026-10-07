-- A distinct cover may add one immutable original beyond block/Screen images.
-- Existing rows satisfy these broader bounds; no snapshot or media claim is changed.
ALTER TABLE document_publications
 DROP CONSTRAINT document_publications_media_count_check,
 ADD CONSTRAINT document_publications_media_count_check
 CHECK (media_count >= 0 AND media_count <= block_count + 1);
ALTER TABLE demo_publications
 DROP CONSTRAINT demo_publications_media_count_check,
 ADD CONSTRAINT demo_publications_media_count_check
 CHECK (media_count > 0 AND media_count <= screen_count + 1);
