-- Ensure SECURITY DEFINER audit functions can resolve pgcrypto.digest()
-- regardless of the schema in which pgcrypto is installed.
DO $$
DECLARE
  v_pgcrypto_schema text;
BEGIN
  SELECT n.nspname
    INTO v_pgcrypto_schema
  FROM pg_extension e
  JOIN pg_namespace n ON n.oid = e.extnamespace
  WHERE e.extname = 'pgcrypto';

  IF v_pgcrypto_schema IS NULL THEN
    RAISE EXCEPTION 'pgcrypto extension is not installed; install pgcrypto before applying this migration';
  END IF;

  EXECUTE format(
    'ALTER FUNCTION public.append_album_access_history(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, jsonb) SET search_path = public, %I, pg_temp',
    v_pgcrypto_schema
  );
  EXECUTE format(
    'ALTER FUNCTION public.verify_album_access_history(uuid) SET search_path = public, %I, pg_temp',
    v_pgcrypto_schema
  );
END;
$$;
