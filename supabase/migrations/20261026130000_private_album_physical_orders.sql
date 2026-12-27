-- Attach physical album order inquiries to the exact private client/event/album.
-- Existing public catalog inquiries remain valid because these columns are nullable.
ALTER TABLE public.album_product_inquiries
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS album_id uuid REFERENCES public.albums(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_title text,
  ADD COLUMN IF NOT EXISTS album_title text,
  ADD COLUMN IF NOT EXISTS selected_media_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE INDEX IF NOT EXISTS album_product_inquiries_album_idx
  ON public.album_product_inquiries(album_id, created_at DESC)
  WHERE album_id IS NOT NULL;

-- The table remains inaccessible directly to anon/authenticated users; only the
-- server-side service-role function can insert validated private-gallery requests.
REVOKE ALL ON public.album_product_inquiries FROM anon, authenticated;
GRANT ALL ON public.album_product_inquiries TO service_role;
