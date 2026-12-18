-- =============================================================================
-- 0005 — Foto de perfil, Líder e cargo do Otta
-- Pode rodar mais de uma vez.
-- =============================================================================

-- 1. Foto de perfil -------------------------------------------------------------
-- O upload usa "upsert", que no Storage é INSERT ... ON CONFLICT DO UPDATE e por isso
-- também precisa de uma regra de SELECT. Sem ela, o Supabase responde
-- "new row violates row-level security policy".
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 2. Ro Braets como Líder ---------------------------------------------------------
-- Procura a conta pelo nome de usuário ou pelo apelido. Se achar nenhuma ou mais de
-- uma, para com um aviso e não muda nada: aí troque o filtro pelo username exato.
do $$
declare
  v_ids uuid[];
begin
  select array_agg(id) into v_ids
    from public.users
   where lower(username) in ('robraets', 'ro_braets', 'ro.braets', 'robrats')
      or lower(nickname) in ('ro braets', 'ro bræts', 'ro brats');

  if coalesce(array_length(v_ids, 1), 0) <> 1 then
    raise exception 'Achei % conta(s) da Ro. Confira o username dela em public.users e ajuste o filtro.',
      coalesce(array_length(v_ids, 1), 0);
  end if;

  -- Só existe um Líder: quem tiver o cargo hoje (e não for a Ro) passa a Admin.
  update public.users set role = 'ADMIN' where role = 'LEADER' and id <> v_ids[1];
  update public.users set role = 'LEADER', is_active = true where id = v_ids[1];
end $$;

-- 3. Otta: Admin na família e Moderador SC -------------------------------------
-- Continua com o acesso e o tier que já tem na Moderação Servidor.
update public.users
   set role = 'ADMIN', is_active = true
 where lower(username) = 'ottabraets';

-- Conferência
select username, nickname, role, server_mod_access, server_mod_tier
  from public.users
 where role in ('LEADER', 'ADMIN') or server_mod_access
 order by role;
