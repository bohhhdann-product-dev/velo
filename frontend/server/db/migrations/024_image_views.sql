-- Immutable display copy; provider originals stay available for downloads and
-- model references. Older assets continue to display their original.
ALTER TABLE assets ADD COLUMN view_key text UNIQUE;
