revoke all on function public.sync_client_usage_from_media() from public, anon, authenticated;
revoke all on function public.create_client_usage_row() from public, anon, authenticated;

create policy "no direct client access" on public.client_upload_reservations
  for all to authenticated
  using (false)
  with check (false);
