CREATE TABLE IF NOT EXISTS public.studio_branding (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  studio_name text NOT NULL DEFAULT 'Foto-Video Studio',
  logo_path text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.studio_branding (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.studio_branding TO anon, authenticated;
GRANT ALL ON public.studio_branding TO service_role;
ALTER TABLE public.studio_branding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read studio branding" ON public.studio_branding;
CREATE POLICY "public read studio branding" ON public.studio_branding FOR SELECT USING (true);

DROP POLICY IF EXISTS "admins read studio branding files" ON storage.objects;
CREATE POLICY "admins read studio branding files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "admins upload studio branding files" ON storage.objects;
CREATE POLICY "admins upload studio branding files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "admins update studio branding files" ON storage.objects;
CREATE POLICY "admins update studio branding files" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'))
WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "admins delete studio branding files" ON storage.objects;
CREATE POLICY "admins delete studio branding files" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));