ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS selection_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS selection_limit integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'albums_selection_limit_valid'
  ) THEN
    ALTER TABLE public.albums
      ADD CONSTRAINT albums_selection_limit_valid
      CHECK (selection_limit IS NULL OR selection_limit > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS favorites_client_media_idx
  ON public.favorites (client_id, media_id);