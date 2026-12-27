ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS physical_album_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.albums.physical_album_enabled IS
  'When true, show the physical album preview/order feature in this private album gallery.';

