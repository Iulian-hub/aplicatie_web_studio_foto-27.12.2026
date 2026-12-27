ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS watermark_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS watermark_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS watermark_opacity numeric NOT NULL DEFAULT 0.3,
  ADD COLUMN IF NOT EXISTS watermark_position text NOT NULL DEFAULT 'center';