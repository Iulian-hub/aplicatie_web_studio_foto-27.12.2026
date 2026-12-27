-- DEBUG ONLY: server-side cleanup helper for the private media bucket.
-- The application calls this only after verifying the caller is an admin.
create or replace function public.debug_erase_media_storage()
returns integer
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  removed_count integer;
begin
  delete from storage.objects
  where bucket_id = 'media';

  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.debug_erase_media_storage() from public;
revoke all on function public.debug_erase_media_storage() from anon;
revoke all on function public.debug_erase_media_storage() from authenticated;
grant execute on function public.debug_erase_media_storage() to service_role;
