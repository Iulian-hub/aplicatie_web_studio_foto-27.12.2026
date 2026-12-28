-- Album access terms: versioned conditions, persistent revocable visitor sessions,
-- append-only acceptance/revocation history and integrity-chain storage.
-- All reads/writes are mediated by server functions using the service role.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.album_access_terms_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  current_general_version_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.album_access_terms_settings (id) VALUES (true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.album_access_terms_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('general', 'album')),
  album_id uuid REFERENCES public.albums(id) ON DELETE RESTRICT,
  version_number integer NOT NULL CHECK (version_number > 0),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 20000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 1000),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  CONSTRAINT album_access_terms_scope_album_check CHECK (
    (scope = 'general' AND album_id IS NULL) OR
    (scope = 'album' AND album_id IS NOT NULL)
  ),
  CONSTRAINT album_access_terms_publish_check CHECK (
    (status = 'draft' AND published_at IS NULL) OR
    (status = 'published' AND published_at IS NOT NULL AND length(trim(reason)) > 0)
  ),
  UNIQUE (scope, album_id, version_number)
);

ALTER TABLE public.album_access_terms_settings
  ADD CONSTRAINT album_access_terms_current_general_fk
  FOREIGN KEY (current_general_version_id)
  REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT;

CREATE TABLE public.album_access_terms_album_settings (
  album_id uuid PRIMARY KEY REFERENCES public.albums(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  current_version_id uuid REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE public.album_access_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id uuid NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  session_token_hash text NOT NULL UNIQUE CHECK (session_token_hash ~ '^[0-9a-f]{64}$'),
  general_version_id uuid REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT,
  album_version_id uuid REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT,
  accepted_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT album_access_session_reason_check CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL) OR
    (revoked_at IS NOT NULL AND length(trim(coalesce(revocation_reason, ''))) > 0)
  )
);
CREATE INDEX album_access_sessions_album_active_idx
  ON public.album_access_sessions (album_id, accepted_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX album_access_sessions_client_album_idx
  ON public.album_access_sessions (client_id, album_id);

CREATE TABLE public.album_access_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  album_id uuid NOT NULL REFERENCES public.albums(id) ON DELETE RESTRICT,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.album_access_sessions(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'accepted', 'refused', 'session_revoked', 'album_sessions_revoked',
    'terms_published', 'terms_withdrawn', 'terms_reactivated',
    'feature_enabled', 'feature_disabled', 'integrity_alert'
  )),
  general_version_id uuid REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT,
  album_version_id uuid REFERENCES public.album_access_terms_versions(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  previous_hash text,
  record_hash text NOT NULL CHECK (record_hash ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX album_access_history_album_time_idx
  ON public.album_access_history (album_id, occurred_at DESC);
CREATE INDEX album_access_history_event_idx
  ON public.album_access_history (event_type, occurred_at DESC);

-- Global operations and history are server-only. No direct anon/authenticated access.
ALTER TABLE public.album_access_terms_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_access_terms_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_access_terms_album_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_access_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_access_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.album_access_terms_settings,
  public.album_access_terms_versions,
  public.album_access_terms_album_settings,
  public.album_access_sessions,
  public.album_access_history FROM anon, authenticated;

GRANT ALL ON public.album_access_terms_settings,
  public.album_access_terms_versions,
  public.album_access_terms_album_settings,
  public.album_access_sessions,
  public.album_access_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.album_access_history_id_seq TO service_role;

-- Published snapshots and history are immutable. Drafts may be edited until published.
CREATE OR REPLACE FUNCTION public.album_access_terms_guard_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'published' THEN
      RAISE EXCEPTION 'Published access-terms versions cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'published' THEN
    RAISE EXCEPTION 'Published access-terms versions are immutable';
  END IF;

  IF NEW.scope IS DISTINCT FROM OLD.scope
    OR NEW.album_id IS DISTINCT FROM OLD.album_id
    OR NEW.version_number IS DISTINCT FROM OLD.version_number
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Access-terms draft identity cannot be changed';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER album_access_terms_version_guard
BEFORE UPDATE OR DELETE ON public.album_access_terms_versions
FOR EACH ROW EXECUTE FUNCTION public.album_access_terms_guard_version();

CREATE OR REPLACE FUNCTION public.album_access_history_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Album access history is append-only';
END;
$$;

CREATE TRIGGER album_access_history_no_update
BEFORE UPDATE OR DELETE ON public.album_access_history
FOR EACH ROW EXECUTE FUNCTION public.album_access_history_immutable();
