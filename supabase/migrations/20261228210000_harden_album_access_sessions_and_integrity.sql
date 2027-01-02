-- Harden persistent visitor sessions and the append-only integrity chain.
-- Revocation is the only permitted session mutation; "delete" in the admin UI
-- must therefore be implemented as revocation, never as a physical DELETE.

CREATE OR REPLACE FUNCTION public.album_access_session_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Album access sessions cannot be deleted; revoke them instead';
  END IF;

  IF OLD.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'A revoked album access session is immutable';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.album_id IS DISTINCT FROM OLD.album_id
    OR NEW.client_id IS DISTINCT FROM OLD.client_id
    OR NEW.session_token_hash IS DISTINCT FROM OLD.session_token_hash
    OR NEW.general_version_id IS DISTINCT FROM OLD.general_version_id
    OR NEW.album_version_id IS DISTINCT FROM OLD.album_version_id
    OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at THEN
    RAISE EXCEPTION 'Album access session identity and acceptance are immutable';
  END IF;

  IF NEW.revoked_at IS NULL
    OR NEW.revoked_by IS NULL
    OR length(trim(coalesce(NEW.revocation_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'A session can only be changed by a complete revocation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS album_access_session_guard ON public.album_access_sessions;
CREATE TRIGGER album_access_session_guard
BEFORE UPDATE OR DELETE ON public.album_access_sessions
FOR EACH ROW EXECUTE FUNCTION public.album_access_session_guard();

-- Serialize history writes per album. The digest covers all event fields and
-- the previous digest, producing an independently verifiable per-album chain.
CREATE OR REPLACE FUNCTION public.append_album_access_history(
  p_album_id uuid,
  p_event_type text,
  p_client_id uuid DEFAULT NULL,
  p_session_id uuid DEFAULT NULL,
  p_general_version_id uuid DEFAULT NULL,
  p_album_version_id uuid DEFAULT NULL,
  p_actor_user_id uuid DEFAULT NULL,
  p_reason text DEFAULT '',
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous_hash text;
  v_occurred_at timestamptz := clock_timestamp();
  v_body jsonb;
  v_hash text;
  v_id bigint;
BEGIN
  IF p_event_type NOT IN (
    'accepted', 'refused', 'session_revoked', 'album_sessions_revoked',
    'terms_published', 'terms_withdrawn', 'terms_reactivated',
    'feature_enabled', 'feature_disabled', 'integrity_alert'
  ) THEN
    RAISE EXCEPTION 'Unsupported album access event';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_album_id::text, 0));

  SELECT record_hash INTO v_previous_hash
  FROM public.album_access_history
  WHERE album_id = p_album_id
  ORDER BY id DESC
  LIMIT 1;

  v_body := jsonb_build_object(
    'album_id', p_album_id,
    'client_id', p_client_id,
    'session_id', p_session_id,
    'event_type', p_event_type,
    'general_version_id', p_general_version_id,
    'album_version_id', p_album_version_id,
    'actor_user_id', p_actor_user_id,
    'reason', coalesce(p_reason, ''),
    'payload', coalesce(p_payload, '{}'::jsonb),
    'occurred_at', v_occurred_at
  );

  v_hash := encode(
    digest(coalesce(v_previous_hash, '') || '|' || v_body::text, 'sha256'),
    'hex'
  );

  INSERT INTO public.album_access_history (
    album_id, client_id, session_id, event_type,
    general_version_id, album_version_id, actor_user_id,
    reason, payload, previous_hash, record_hash, occurred_at
  )
  VALUES (
    p_album_id, p_client_id, p_session_id, p_event_type,
    p_general_version_id, p_album_version_id, p_actor_user_id,
    coalesce(p_reason, ''), coalesce(p_payload, '{}'::jsonb),
    v_previous_hash, v_hash, v_occurred_at
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_album_access_session(
  p_session_id uuid,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_session public.album_access_sessions%ROWTYPE;
BEGIN
  IF p_actor_user_id IS NULL OR length(trim(coalesce(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Administrator and revocation reason are required';
  END IF;

  SELECT * INTO v_session
  FROM public.album_access_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_session.revoked_at IS NOT NULL THEN
    RETURN false;
  END IF;

  UPDATE public.album_access_sessions
  SET revoked_at = clock_timestamp(),
      revoked_by = p_actor_user_id,
      revocation_reason = trim(p_reason)
  WHERE id = p_session_id;

  PERFORM public.append_album_access_history(
    v_session.album_id, 'session_revoked',
    v_session.client_id, v_session.id,
    v_session.general_version_id, v_session.album_version_id,
    p_actor_user_id, trim(p_reason), '{}'::jsonb
  );

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_album_access_sessions(
  p_album_id uuid,
  p_actor_user_id uuid,
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
  v_session_ids jsonb;
BEGIN
  IF p_actor_user_id IS NULL OR length(trim(coalesce(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Administrator and revocation reason are required';
  END IF;

  WITH revoked AS (
    UPDATE public.album_access_sessions
    SET revoked_at = clock_timestamp(),
        revoked_by = p_actor_user_id,
        revocation_reason = trim(p_reason)
    WHERE album_id = p_album_id AND revoked_at IS NULL
    RETURNING id
  )
  SELECT count(*)::integer, coalesce(jsonb_agg(id ORDER BY id), '[]'::jsonb)
  INTO v_count, v_session_ids
  FROM revoked;

  IF v_count > 0 THEN
    PERFORM public.append_album_access_history(
      p_album_id, 'album_sessions_revoked',
      NULL, NULL, NULL, NULL,
      p_actor_user_id, trim(p_reason),
      jsonb_build_object('revoked_count', v_count, 'session_ids', v_session_ids)
    );
  END IF;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_album_access_history(p_album_id uuid)
RETURNS TABLE(is_valid boolean, checked_count bigint, first_invalid_id bigint)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row record;
  v_expected_previous text := NULL;
  v_expected_hash text;
  v_count bigint := 0;
  v_invalid_id bigint := NULL;
  v_body jsonb;
BEGIN
  FOR v_row IN
    SELECT *
    FROM public.album_access_history
    WHERE album_id = p_album_id
    ORDER BY id
  LOOP
    v_count := v_count + 1;

    IF v_row.previous_hash IS DISTINCT FROM v_expected_previous THEN
      v_invalid_id := v_row.id;
      EXIT;
    END IF;

    v_body := jsonb_build_object(
      'album_id', v_row.album_id,
      'client_id', v_row.client_id,
      'session_id', v_row.session_id,
      'event_type', v_row.event_type,
      'general_version_id', v_row.general_version_id,
      'album_version_id', v_row.album_version_id,
      'actor_user_id', v_row.actor_user_id,
      'reason', v_row.reason,
      'payload', v_row.payload,
      'occurred_at', v_row.occurred_at
    );

    v_expected_hash := encode(
      digest(coalesce(v_expected_previous, '') || '|' || v_body::text, 'sha256'),
      'hex'
    );

    IF v_row.record_hash IS DISTINCT FROM v_expected_hash THEN
      v_invalid_id := v_row.id;
      EXIT;
    END IF;

    v_expected_previous := v_row.record_hash;
  END LOOP;

  RETURN QUERY SELECT v_invalid_id IS NULL, v_count, v_invalid_id;
END;
$$;

REVOKE ALL ON FUNCTION public.append_album_access_history(uuid, text, uuid, uuid, uuid, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_album_access_session(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_album_access_sessions(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_album_access_history(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.append_album_access_history(uuid, text, uuid, uuid, uuid, uuid, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_album_access_session(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_album_access_sessions(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_album_access_history(uuid) TO service_role;
