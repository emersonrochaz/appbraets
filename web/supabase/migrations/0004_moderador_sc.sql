-- =============================================================================
-- 0004 — Moderador SC com os poderes de Líder
-- O Moderador SC (acesso à Moderação Servidor) também administra a Família
-- Braets como o Líder: aceita a Lista de Espera, muda cargos, desativa contas,
-- e cuida de eventos e equipes.
-- O cargo de Líder continua de uma pessoa só. Só o próprio Líder passa a
-- liderança. Ninguém no app mexe no Líder nem num Moderador SC.
-- =============================================================================

create or replace function public.has_leader_powers() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() = 'LEADER', false) or public.has_mod_access()
$$;

-- Staff (Admin, eventos, equipes) passa a incluir o Moderador SC.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() in ('LEADER', 'ADMIN', 'MODERATOR'), false) or public.has_mod_access()
$$;

create or replace function public.close_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers() or public.me_role() = 'ADMIN',
    'Só o Líder, o Moderador SC e os Admins encerram eventos.');
  update public.events set status = 'CLOSED' where id = p_event;
end $$;

create or replace function public.delete_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers() or public.me_role() = 'ADMIN',
    'Só o Líder, o Moderador SC e os Admins removem eventos.');
  delete from public.events where id = p_event;
end $$;

create or replace function public.promote_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC aceitam pessoas.');
  update public.users set role = 'ACTIVE_MEMBER', promoted_by = auth.uid(), promoted_at = now()
   where id = p_user and is_active and role = 'WAITLIST';
  perform public.require(found, 'Essa pessoa não está na Lista de Espera.');
end $$;

create or replace function public.set_user_role(p_user uuid, p_role public.user_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC mudam cargos.');
  perform public.require(p_role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN'), 'Escolha Membro, Moderador ou Admin.');
  perform public.require(p_user <> auth.uid(), 'Você não pode mudar o próprio cargo.');
  update public.users set role = p_role
   where id = p_user and is_active and not server_mod_access and role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN');
  perform public.require(found, 'Só dá para mudar o cargo de quem já é membro (o Líder e o Moderador SC não entram).');
end $$;

create or replace function public.demote_to_waitlist(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC rebaixam.');
  perform public.require(p_user <> auth.uid(), 'Você não pode se rebaixar.');
  update public.users
     set role = 'WAITLIST', server_mod_access = false, server_mod_tier = null, server_mod_granted_by = null
   where id = p_user and is_active and not server_mod_access and role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN');
  perform public.require(found, 'Essa pessoa não é membro (o Líder e o Moderador SC não entram).');
end $$;

create or replace function public.deactivate_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC desativam o perfil de outra pessoa.');
  perform public.require(p_user <> auth.uid(), 'Para desativar o seu perfil, use a opção no seu perfil.');
  update public.users set is_active = false, deactivated_at = now(), deactivated_by = auth.uid()
   where id = p_user and is_active and role <> 'LEADER' and not server_mod_access;
  perform public.require(found, 'O perfil do Líder e o do Moderador SC não podem ser desativados por outra pessoa.');
end $$;

-- O acesso de Moderador SC não é mais dado nem tirado pelo app: só o dono do
-- projeto muda isso, direto no banco (chave secreta). Ninguém no app consegue.
drop function if exists public.grant_mod_access(uuid, public.mod_tier);
drop function if exists public.revoke_mod_access(uuid);
