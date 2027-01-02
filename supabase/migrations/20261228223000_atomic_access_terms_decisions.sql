CREATE OR REPLACE FUNCTION public.record_album_access_decision(
  p_album_id uuid,
  p_client_id uuid,
  p_session_token_hash text,
  p_decision text,
  p_general_version_id uuid,
  p_album_version_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_general_id uuid;
  v_album_id uuid;
  v_session_id uuid := NULL;
BEGIN
  IF p_decision NOT IN ('accepted','refused') THEN
    RAISE EXCEPTION 'Invalid access decision';
  END IF;
  IF p_session_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid visitor session token hash';
  END IF;

  SELECT CASE WHEN enabled THEN current_general_version_id ELSE NULL END
    INTO v_general_id
  FROM public.album_access_terms_settings WHERE id = true;
  SELECT CASE WHEN enabled THEN current_version_id ELSE NULL END
    INTO v_album_id
  FROM public.album_access_terms_album_settings WHERE album_id = p_album_id;

  IF p_general_version_id IS DISTINCT FROM v_general_id
    OR p_album_version_id IS DISTINCT FROM v_album_id
    OR (v_general_id IS NULL AND v_album_id IS NULL) THEN
    RAISE EXCEPTION 'Access terms changed or are not enabled';
  END IF;

  IF p_decision = 'accepted' THEN
    INSERT INTO public.album_access_sessions(
      album_id,client_id,session_token_hash,general_version_id,album_version_id,accepted_at
    )
    VALUES(
      p_album_id,p_client_id,p_session_token_hash,v_general_id,v_album_id,clock_timestamp()
    )
    RETURNING id INTO v_session_id;
  END IF;

  PERFORM public.append_album_access_history(
    p_album_id,p_decision,p_client_id,v_session_id,v_general_id,v_album_id,
    NULL,'',jsonb_build_object('source','public_gallery')
  );

  RETURN v_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_album_access_decision(uuid,uuid,text,text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_album_access_decision(uuid,uuid,text,text,uuid,uuid) TO service_role;
