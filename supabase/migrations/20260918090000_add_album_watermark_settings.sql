ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS watermark_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS watermark_text text NOT NULL DEFAULT 'Foto-Video Studio',
  ADD COLUMN IF NOT EXISTS watermark_opacity numeric NOT NULL DEFAULT 0.28,
  ADD COLUMN IF NOT EXISTS watermark_position text NOT NULL DEFAULT 'center';

ALTER TABLE public.albums
  ADD CONSTRAINT albums_watermark_opacity_range
  CHECK (watermark_opacity >= 0.05 AND watermark_opacity <= 0.8);

ALTER TABLE public.albums
  ADD CONSTRAINT albums_watermark_position_valid
  CHECK (watermark_position IN ('top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'));