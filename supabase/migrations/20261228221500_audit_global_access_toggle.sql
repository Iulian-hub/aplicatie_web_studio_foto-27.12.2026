CREATE OR REPLACE FUNCTION public.set_album_access_terms_enabled(
  p_scope text,
  p_album_id uuid,
  p_enabled boolean,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_album record;
  v_count integer := 0;
  v_event text := CASE WHEN p_enabled THEN 'feature_enabled' ELSE 'feature_disabled' END;
BEGIN
  IF p_scope NOT IN ('global','album') OR p_actor_user_id IS NULL OR length(trim(coalesce(p_reason,''))) < 3 THEN
    RAISE EXCEPTION 'Valid scope, administrator and reason are required';
  END IF;

  IF p_scope = 'global' THEN
    IF p_enabled AND NOT EXISTS (
      SELECT 1 FROM public.album_access_terms_settings
      WHERE id = true AND current_general_version_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Publish or reactivate general terms before enabling them';
    END IF;
    INSERT INTO public.album_access_terms_settings(id,enabled,updated_by,updated_at)
    VALUES(true,p_enabled,p_actor_user_id,clock_timestamp())
    ON CONFLICT(id) DO UPDATE SET
      enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at;

    FOR v_album IN SELECT id FROM public.albums LOOP
      PERFORM public.append_album_access_history(
        v_album.id,v_event,NULL,NULL,NULL,NULL,p_actor_user_id,trim(p_reason),
        jsonb_build_object('scope','global','enabled',p_enabled)
      );
      v_count := v_count + 1;
    END LOOP;
  ELSE
    IF p_album_id IS NULL THEN RAISE EXCEPTION 'Album is required'; END IF;
    IF p_enabled AND NOT EXISTS (
      SELECT 1 FROM public.album_access_terms_album_settings
      WHERE album_id = p_album_id AND current_version_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Publish or reactivate album terms before enabling them';
    END IF;
    INSERT INTO public.album_access_terms_album_settings(album_id,enabled,updated_by,updated_at)
    VALUES(p_album_id,p_enabled,p_actor_user_id,clock_timestamp())
    ON CONFLICT(album_id) DO UPDATE SET
      enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at;

    PERFORM public.append_album_access_history(
      p_album_id,v_event,NULL,NULL,NULL,NULL,p_actor_user_id,trim(p_reason),
      jsonb_build_object('scope','album','enabled',p_enabled)
    );
    v_count := 1;
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.set_album_access_terms_enabled(text,uuid,boolean,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_album_access_terms_enabled(text,uuid,boolean,uuid,text) TO service_role;
