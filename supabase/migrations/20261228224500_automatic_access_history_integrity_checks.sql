CREATE TABLE public.album_access_integrity_alerts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  album_id uuid NOT NULL,
  first_invalid_history_id bigint,
  detected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  details text NOT NULL DEFAULT 'Hash-chain verification failed'
);

ALTER TABLE public.album_access_integrity_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.album_access_integrity_alerts FROM anon, authenticated;
GRANT ALL ON public.album_access_integrity_alerts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.album_access_integrity_alerts_id_seq TO service_role;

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
  v_valid boolean;
  v_invalid_id bigint;
BEGIN
  IF p_event_type NOT IN (
    'accepted', 'refused', 'session_revoked', 'album_sessions_revoked',
    'terms_published', 'terms_withdrawn', 'terms_reactivated',
    'feature_enabled', 'feature_disabled', 'integrity_alert'
  ) THEN
    RAISE EXCEPTION 'Unsupported album access event';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_album_id::text, 0));

  SELECT is_valid, first_invalid_id
  INTO v_valid, v_invalid_id
  FROM public.verify_album_access_history(p_album_id);

  IF coalesce(v_valid, false) IS NOT TRUE THEN
    INSERT INTO public.album_access_integrity_alerts(album_id,first_invalid_history_id,details)
    VALUES(p_album_id,v_invalid_id,'A new history event was blocked because the existing SHA-256 chain is invalid');
    RAISE EXCEPTION 'Album access history integrity is compromised at record %', v_invalid_id;
  END IF;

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

REVOKE ALL ON FUNCTION public.append_album_access_history(uuid,text,uuid,uuid,uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_album_access_history(uuid,text,uuid,uuid,uuid,uuid,uuid,text,jsonb) TO service_role;
