-- Atomic publication, withdrawal and reactivation. The version snapshot,
-- active pointer and corresponding audit event commit or roll back together.

CREATE OR REPLACE FUNCTION public.publish_album_access_terms_version(
  p_version_id uuid,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_version public.album_access_terms_versions%ROWTYPE;
BEGIN
  IF p_actor_user_id IS NULL OR length(trim(coalesce(p_reason,''))) < 3 THEN
    RAISE EXCEPTION 'Administrator and publication reason are required';
  END IF;

  SELECT * INTO v_version
  FROM public.album_access_terms_versions
  WHERE id = p_version_id
  FOR UPDATE;

  IF NOT FOUND OR v_version.status <> 'draft' THEN
    RAISE EXCEPTION 'Only an existing draft can be published';
  END IF;

  UPDATE public.album_access_terms_versions
  SET status = 'published',
      reason = trim(p_reason),
      published_by = p_actor_user_id,
      published_at = clock_timestamp()
  WHERE id = p_version_id;

  IF v_version.scope = 'general' THEN
    INSERT INTO public.album_access_terms_settings(id, enabled, current_general_version_id, updated_by, updated_at)
    VALUES (true, true, p_version_id, p_actor_user_id, clock_timestamp())
    ON CONFLICT (id) DO UPDATE SET
      enabled = true,
      current_general_version_id = EXCLUDED.current_general_version_id,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at;
  ELSE
    INSERT INTO public.album_access_terms_album_settings(album_id, enabled, current_version_id, updated_by, updated_at)
    VALUES (v_version.album_id, true, p_version_id, p_actor_user_id, clock_timestamp())
    ON CONFLICT (album_id) DO UPDATE SET
      enabled = true,
      current_version_id = EXCLUDED.current_version_id,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at;
  END IF;

  PERFORM public.append_album_access_history(
    coalesce(v_version.album_id, '00000000-0000-0000-0000-000000000000'::uuid),
    'terms_published', NULL, NULL,
    CASE WHEN v_version.scope = 'general' THEN v_version.id ELSE NULL END,
    CASE WHEN v_version.scope = 'album' THEN v_version.id ELSE NULL END,
    p_actor_user_id, trim(p_reason),
    jsonb_build_object('scope', v_version.scope, 'version_id', v_version.id, 'version_number', v_version.version_number)
  );
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_album_access_terms(
  p_scope text,
  p_album_id uuid,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_scope NOT IN ('general','album') OR p_actor_user_id IS NULL OR length(trim(coalesce(p_reason,''))) < 3 THEN
    RAISE EXCEPTION 'Valid scope, administrator and reason are required';
  END IF;

  IF p_scope = 'general' THEN
    UPDATE public.album_access_terms_settings
    SET enabled = false, current_general_version_id = NULL, updated_by = p_actor_user_id, updated_at = clock_timestamp()
    WHERE id = true;
    PERFORM public.append_album_access_history(
      '00000000-0000-0000-0000-000000000000'::uuid, 'terms_withdrawn',
      NULL, NULL, NULL, NULL, p_actor_user_id, trim(p_reason),
      jsonb_build_object('scope','general')
    );
  ELSE
    IF p_album_id IS NULL THEN RAISE EXCEPTION 'Album is required'; END IF;
    UPDATE public.album_access_terms_album_settings
    SET enabled = false, current_version_id = NULL, updated_by = p_actor_user_id, updated_at = clock_timestamp()
    WHERE album_id = p_album_id;
    PERFORM public.append_album_access_history(
      p_album_id, 'terms_withdrawn', NULL, NULL, NULL, NULL,
      p_actor_user_id, trim(p_reason), jsonb_build_object('scope','album')
    );
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.reactivate_album_access_terms_version(
  p_version_id uuid,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS TABLE(version_id uuid, version_number integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_source public.album_access_terms_versions%ROWTYPE;
  v_next integer;
  v_new_id uuid;
BEGIN
  IF p_actor_user_id IS NULL OR length(trim(coalesce(p_reason,''))) < 3 THEN
    RAISE EXCEPTION 'Administrator and reactivation reason are required';
  END IF;

  SELECT * INTO v_source
  FROM public.album_access_terms_versions
  WHERE id = p_version_id AND status = 'published'
  FOR SHARE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Published source version not found'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_source.scope || ':' || coalesce(v_source.album_id::text,''), 0));

  SELECT coalesce(max(version_number),0) + 1 INTO v_next
  FROM public.album_access_terms_versions
  WHERE scope = v_source.scope
    AND ((v_source.scope = 'general' AND album_id IS NULL) OR album_id = v_source.album_id);

  INSERT INTO public.album_access_terms_versions(
    scope, album_id, version_number, body, status, reason, content_sha256,
    created_by, created_at, published_by, published_at
  )
  VALUES (
    v_source.scope, v_source.album_id, v_next, v_source.body, 'published',
    trim(p_reason), v_source.content_sha256,
    p_actor_user_id, clock_timestamp(), p_actor_user_id, clock_timestamp()
  )
  RETURNING id INTO v_new_id;

  IF v_source.scope = 'general' THEN
    INSERT INTO public.album_access_terms_settings(id,enabled,current_general_version_id,updated_by,updated_at)
    VALUES (true,true,v_new_id,p_actor_user_id,clock_timestamp())
    ON CONFLICT (id) DO UPDATE SET
      enabled=true,current_general_version_id=EXCLUDED.current_general_version_id,
      updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at;
  ELSE
    INSERT INTO public.album_access_terms_album_settings(album_id,enabled,current_version_id,updated_by,updated_at)
    VALUES (v_source.album_id,true,v_new_id,p_actor_user_id,clock_timestamp())
    ON CONFLICT (album_id) DO UPDATE SET
      enabled=true,current_version_id=EXCLUDED.current_version_id,
      updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at;
  END IF;

  PERFORM public.append_album_access_history(
    coalesce(v_source.album_id,'00000000-0000-0000-0000-000000000000'::uuid),
    'terms_reactivated', NULL, NULL,
    CASE WHEN v_source.scope='general' THEN v_new_id ELSE NULL END,
    CASE WHEN v_source.scope='album' THEN v_new_id ELSE NULL END,
    p_actor_user_id, trim(p_reason),
    jsonb_build_object('scope',v_source.scope,'source_version_id',v_source.id,'new_version_id',v_new_id,'version_number',v_next)
  );

  RETURN QUERY SELECT v_new_id, v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_album_access_terms_version(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_album_access_terms(text,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reactivate_album_access_terms_version(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_album_access_terms_version(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_album_access_terms(text,uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reactivate_album_access_terms_version(uuid,uuid,text) TO service_role;
