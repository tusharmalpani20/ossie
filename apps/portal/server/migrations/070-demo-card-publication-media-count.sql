-- Authored Welcome/Finish Screens need no original image. Keep the existing
-- screenshot-plus-cover upper bound while allowing a card-only Publication.
-- No immutable snapshot or media claim is rewritten.
ALTER TABLE demo_publications
 DROP CONSTRAINT demo_publications_media_count_check;
ALTER TABLE demo_publications
 ADD CONSTRAINT demo_publications_media_count_check
 CHECK (media_count >= 0 AND media_count <= screen_count + 1);
