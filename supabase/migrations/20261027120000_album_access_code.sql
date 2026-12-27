ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS access_code_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS access_code_hash text;

COMMENT ON COLUMN public.albums.access_code_enabled IS
  'When true, require a separate access code before serving private album content.';
COMMENT ON COLUMN public.albums.access_code_hash IS
  'PBKDF2 hash of the album access code. Never expose this value to clients.';
