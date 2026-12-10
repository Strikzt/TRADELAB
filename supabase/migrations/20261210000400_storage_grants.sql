-- =============================================================================
-- TRADELAB · 0400 · Storage (avatares y capturas) y permisos de roles
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Buckets
--   avatars      → público para lectura (rutas con UUID, no adivinables)
--   trade-images → privado; se sirven con URLs firmadas
-- Estructura de rutas: <user_id>/<archivo>  y  <user_id>/<trade_id>/<archivo>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('trade-images', 'trade-images', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars: subir propio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_member()
  );

create policy "avatars: reemplazar propio" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: borrar propio" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: leer" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars');

create policy "trade-images: leer grupo" on storage.objects
  for select to authenticated
  using (bucket_id = 'trade-images' and public.is_active_member());

create policy "trade-images: subir propio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'trade-images'
    and public.is_active_member()
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

create policy "trade-images: borrar propio o admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trade-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

-- -----------------------------------------------------------------------------
-- Permisos de roles
-- Supabase da permisos amplios por defecto a anon/authenticated. Los cerramos:
--   * anon (no logueado) no toca ninguna tabla.
--   * authenticated opera sobre tablas, siempre filtrado por RLS.
--   * Las funciones internas (triggers, apply_invitation) NO son invocables por
--     RPC. IMPORTANTE: cada función nueva en migraciones futuras debe revocarse
--     igual que acá, porque Supabase las expone por defecto.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_active_member() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_valid_timezone(text) to authenticated;
grant execute on function public.can_write_account(uuid) to authenticated;
grant execute on function public.can_write_trade(uuid) to authenticated;
