-- Live visitor/session monitoring and optional concurrent-session cap.
-- The browser identifier is hashed before persistence; private-link tokens and IPs are never stored.
CREATE TABLE IF NOT EXISTS public.site_capacity_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_sessions integer NOT NULL DEFAULT 20 CHECK (max_sessions BETWEEN 1 AND 10000),
  scope text NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'galleries')),
  enforcement_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_capacity_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.site_active_sessions (
  visitor_hash text PRIMARY KEY CHECK (visitor_hash ~ '^[a-f0-9]{64}$'),
  page_path text NOT NULL DEFAULT '/',
  is_gallery boolean NOT NULL DEFAULT false,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_active_sessions_last_seen_idx
  ON public.site_active_sessions (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS site_active_sessions_gallery_last_seen_idx
  ON public.site_active_sessions (is_gallery, last_seen_at DESC);

ALTER TABLE public.site_capacity_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_active_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_capacity_settings FROM anon, authenticated;
REVOKE ALL ON public.site_active_sessions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_capacity_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_active_sessions TO authenticated;
GRANT ALL ON public.site_capacity_settings TO service_role;
GRANT ALL ON public.site_active_sessions TO service_role;

DROP POLICY IF EXISTS "admins manage site capacity settings" ON public.site_capacity_settings;
CREATE POLICY "admins manage site capacity settings" ON public.site_capacity_settings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "admins read active site sessions" ON public.site_active_sessions;
CREATE POLICY "admins read active site sessions" ON public.site_active_sessions
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.heartbeat_site_session(
  p_visitor_hash text,
  p_page_path text,
  p_is_gallery boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.site_capacity_settings%ROWTYPE;
  v_exists boolean;
  v_existing_gallery boolean := false;
  v_count integer;
  v_in_scope boolean;
  v_needs_admission boolean;
  v_accepted boolean := true;
BEGIN
  IF p_visitor_hash !~ '^[a-f0-9]{64}$'
    OR char_length(coalesce(p_page_path, '')) > 240
    OR p_page_path NOT LIKE '/%' THEN
    RAISE EXCEPTION 'Invalid session heartbeat' USING ERRCODE = '22023';
  END IF;

  -- Serialize admission decisions so simultaneous arrivals cannot overshoot the cap.
  PERFORM pg_advisory_xact_lock(hashtext('site-active-session-capacity'));

  SELECT * INTO v_settings FROM public.site_capacity_settings WHERE id = 1;
  IF NOT FOUND THEN
    INSERT INTO public.site_capacity_settings (id) VALUES (1)
    RETURNING * INTO v_settings;
  END IF;

  DELETE FROM public.site_active_sessions
  WHERE last_seen_at < now() - interval '2 minutes';

  SELECT is_gallery INTO v_existing_gallery
  FROM public.site_active_sessions WHERE visitor_hash = p_visitor_hash;
  v_exists := FOUND;

  v_in_scope := v_settings.scope = 'global' OR p_is_gallery;
  -- A browser already counted as a public-site visitor must still be admitted
  -- when it navigates into a gallery-only capped area.
  v_needs_admission := NOT v_exists
    OR (v_settings.scope = 'galleries' AND p_is_gallery AND NOT coalesce(v_existing_gallery, false));

  IF v_needs_admission AND v_settings.enforcement_enabled AND v_in_scope THEN
    SELECT count(*)::integer INTO v_count
    FROM public.site_active_sessions
    WHERE last_seen_at >= now() - interval '90 seconds'
      AND (v_settings.scope = 'global' OR is_gallery);

    IF v_count >= v_settings.max_sessions THEN
      v_accepted := false;
    END IF;
  END IF;

  IF v_accepted THEN
    INSERT INTO public.site_active_sessions (visitor_hash, page_path, is_gallery, last_seen_at)
    VALUES (p_visitor_hash, p_page_path, p_is_gallery, now())
    ON CONFLICT (visitor_hash) DO UPDATE
      SET page_path = EXCLUDED.page_path,
          is_gallery = EXCLUDED.is_gallery,
          last_seen_at = now();
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.site_active_sessions
  WHERE last_seen_at >= now() - interval '90 seconds'
    AND (v_settings.scope = 'global' OR is_gallery);

  RETURN jsonb_build_object(
    'accepted', v_accepted,
    'active_count', v_count,
    'max_sessions', v_settings.max_sessions,
    'scope', v_settings.scope,
    'enforcement_enabled', v_settings.enforcement_enabled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.heartbeat_site_session(text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.heartbeat_site_session(text, text, boolean) TO service_role;
