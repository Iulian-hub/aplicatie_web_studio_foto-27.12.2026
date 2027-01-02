-- Immutable audit/version rows must not have ON DELETE SET NULL foreign keys:
-- such cascades are UPDATE operations and would either mutate evidence or be
-- blocked by the append-only triggers. Keep actor/client/session UUIDs as
-- historical identifiers, not live relational dependencies.

ALTER TABLE public.album_access_history
  DROP CONSTRAINT IF EXISTS album_access_history_client_id_fkey,
  DROP CONSTRAINT IF EXISTS album_access_history_session_id_fkey,
  DROP CONSTRAINT IF EXISTS album_access_history_actor_user_id_fkey;

ALTER TABLE public.album_access_sessions
  DROP CONSTRAINT IF EXISTS album_access_sessions_revoked_by_fkey;

ALTER TABLE public.album_access_terms_versions
  DROP CONSTRAINT IF EXISTS album_access_terms_versions_created_by_fkey,
  DROP CONSTRAINT IF EXISTS album_access_terms_versions_published_by_fkey;

COMMENT ON COLUMN public.album_access_history.client_id IS
  'Historical client UUID snapshot; intentionally has no FK so audit rows remain immutable.';
COMMENT ON COLUMN public.album_access_history.session_id IS
  'Historical session UUID snapshot; intentionally has no FK so audit rows remain immutable.';
COMMENT ON COLUMN public.album_access_history.actor_user_id IS
  'Historical actor UUID snapshot; intentionally has no FK so audit rows remain immutable.';
COMMENT ON COLUMN public.album_access_sessions.revoked_by IS
  'Historical administrator UUID; intentionally has no FK so revoked sessions remain immutable.';
COMMENT ON COLUMN public.album_access_terms_versions.created_by IS
  'Historical creator UUID; intentionally has no FK so version snapshots remain immutable.';
COMMENT ON COLUMN public.album_access_terms_versions.published_by IS
  'Historical publisher UUID; intentionally has no FK so version snapshots remain immutable.';
