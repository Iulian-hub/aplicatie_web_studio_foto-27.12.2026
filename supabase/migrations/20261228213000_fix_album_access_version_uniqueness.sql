-- PostgreSQL UNIQUE constraints treat NULL values as distinct. The original
-- composite constraint therefore did not prevent duplicate general version
-- numbers (scope='general', album_id=NULL). This index closes that gap.
CREATE UNIQUE INDEX IF NOT EXISTS album_access_terms_versions_scope_version_uidx
  ON public.album_access_terms_versions (
    scope,
    coalesce(album_id, '00000000-0000-0000-0000-000000000000'::uuid),
    version_number
  );

-- Keep explicit revocation mandatory for normal operations, but permit FK
-- cascades when an administrator deletes an album or client through existing
-- application workflows. The append-only history remains independent.
CREATE OR REPLACE FUNCTION public.album_access_session_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN
      RETURN OLD;
    END IF;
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
