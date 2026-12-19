-- =============================================================================
-- 0017 — Aliado, Lista de Espera sem Social e grupo GERAL
-- Rodar DEPOIS da 0016 (os valores ALLY e GENERAL precisam já existir).
--
-- Cargos a partir daqui:
--   Membro, Moderador, Admin, Líder (+ Moderador SC): tudo, como antes.
--   Aliado (ALLY): só a Social (feed, perfis, stories, chat). Não vê Início,
--     Mural, Eventos nem BOX, não entra em equipe e não está no grupo Família Bræts.
--   Lista de Espera (WAITLIST): só a tela de espera. Sem Social, sem chat,
--     sem notificações; some das buscas e perfis da Social.
--
-- Grupos do sistema no chat:
--   Família Bræts: só membros e administração.
--   GERAL: todo mundo do app, menos a Lista de Espera.
--   A participação acompanha o cargo sozinha (trigger em users).
-- Pode rodar mais de uma vez.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Quem é quem
-- ---------------------------------------------------------------------------

-- Usa a Social (perfil ativo, fora da Lista de Espera). Todas as políticas e funções
-- da Social e do chat passam por aqui, então a Lista de Espera fica de fora do banco todo.
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and is_active and role <> 'WAITLIST')
$$;

-- Membro da Família (Início, Mural, Eventos, BOX): nem Lista de Espera nem Aliado.
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() not in ('WAITLIST', 'ALLY'), false)
$$;

-- Os perfis da Lista de Espera não aparecem para os outros na Social (a staff ainda vê).
drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (public.is_active_user() and is_active and (role <> 'WAITLIST' or id = auth.uid() or public.is_staff()));

-- Mensagem privada só para quem usa a Social.
create or replace function public.can_message(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users u
    where u.id = p_user and u.is_active and u.role <> 'WAITLIST' and u.id <> auth.uid()
      and not public.blocked_with(u.id)
      and (u.messages_from = 'MEMBERS' or public.are_friends(u.id, auth.uid()))
  )
$$;

-- Notificações da Social não vão para a Lista de Espera (ela não tem onde vê-las).
create or replace function public.notify(p_user uuid, p_actor uuid, p_type public.notification_type, p_post uuid, p_preview text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  if exists (select 1 from public.users where id = p_user
               and (not is_active or role = 'WAITLIST' or p_type::text = any (muted_notifications))) then
    return;
  end if;
  if exists (select 1 from public.user_blocks where (blocker_id = p_user and blocked_id = p_actor) or (blocker_id = p_actor and blocked_id = p_user)) then
    return;
  end if;
  insert into public.notifications (user_id, actor_id, type, post_id, preview)
  values (p_user, p_actor, p_type, p_post, left(p_preview, 140))
  on conflict (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null
  do update set created_at = now(), preview = excluded.preview;
end $$;

-- Eventos oficiais do Sunday City ficam no Mural: avisos só para membros.
create or replace function public.official_notify(p_event text, p_type public.notification_type, p_preview text)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.notifications (user_id, actor_id, type, official_event_id, preview)
  select u.id, null, p_type, p_event, left(p_preview, 140)
    from public.users u
   where u.is_active and u.role not in ('WAITLIST', 'ALLY')
     and not (p_type::text = any (u.muted_notifications))
     and (p_type = 'OFFICIAL_EVENT_NEW'
          or exists (select 1 from public.official_event_reminders r where r.event_id = p_event and r.user_id = u.id))
  on conflict (user_id, type, official_event_id) where read_at is null and official_event_id is not null
  do update set created_at = now(), preview = excluded.preview;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.official_notify(text, public.notification_type, text) from anon, authenticated, public;
grant execute on function public.official_notify(text, public.notification_type, text) to service_role;

-- Equipes do BlackJack: só membros ocupam vaga.
create or replace function public.check_group_limit(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_count integer; v_name text;
begin
  if p_group is null then return; end if;
  select count(*) into v_count from public.users
   where blackjack_group_id = p_group and is_active and role not in ('WAITLIST', 'ALLY');
  if v_count > public.blackjack_team_limit() then
    select name into v_name from public.blackjack_groups where id = p_group;
    raise exception 'A equipe % ficaria com % integrantes. O limite é % por equipe.',
      v_name, v_count, public.blackjack_team_limit() using errcode = 'P0001';
  end if;
end $$;
revoke execute on function public.check_group_limit(uuid) from anon, authenticated, public;

-- Início: conta membros (sem Aliados), Aliados e Lista de Espera.
create or replace function public.home_stats() returns json
language sql stable security definer set search_path = public as $$
  select case when not public.is_member() then null else json_build_object(
    'active_members', (select count(*) from public.users where is_active and role not in ('WAITLIST', 'ALLY')),
    'allies', (select count(*) from public.users where is_active and role = 'ALLY'),
    'waitlist', (select count(*) from public.users where is_active and role = 'WAITLIST'),
    'boxes_found', (select count(*) from public.cycle_boxes where cycle_started_at = public.current_cycle_start()),
    'cycle_started_at', public.current_cycle_start(),
    'next_cycle_at', public.next_cycle_start()
  ) end
$$;

-- ---------------------------------------------------------------------------
-- 2. Mudanças de cargo (Líder e Moderador SC, como antes)
-- ---------------------------------------------------------------------------

-- Aceitar como membro: da Lista de Espera ou de Aliado.
create or replace function public.promote_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC aceitam pessoas.');
  update public.users set role = 'ACTIVE_MEMBER', promoted_by = auth.uid(), promoted_at = now()
   where id = p_user and is_active and role in ('WAITLIST', 'ALLY');
  perform public.require(found, 'Essa pessoa não está na Lista de Espera nem é Aliado.');
end $$;

-- Tornar Aliado: da Lista de Espera ou de um membro (o Líder e o Moderador SC não entram).
-- Aliado não fica em equipe.
create or replace function public.make_ally(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_from public.user_role;
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC mudam cargos.');
  perform public.require(p_user <> auth.uid(), 'Você não pode mudar o próprio cargo.');
  select role into v_from from public.users
   where id = p_user and is_active and not server_mod_access
     and role in ('WAITLIST', 'ACTIVE_MEMBER', 'MODERATOR', 'ADMIN')
   for update;
  perform public.require(found, 'Só dá para tornar Aliado quem está na Lista de Espera ou é membro (o Líder e o Moderador SC não entram).');
  update public.users
     set role = 'ALLY', blackjack_group_id = null,
         promoted_by = case when v_from = 'WAITLIST' then auth.uid() else promoted_by end,
         promoted_at = case when v_from = 'WAITLIST' then now() else promoted_at end
   where id = p_user;
end $$;
revoke execute on function public.make_ally(uuid) from anon, public;
grant execute on function public.make_ally(uuid) to authenticated;

-- Mandar para a Lista de Espera: membros e Aliados.
create or replace function public.demote_to_waitlist(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só o Líder e o Moderador SC rebaixam.');
  perform public.require(p_user <> auth.uid(), 'Você não pode se rebaixar.');
  update public.users
     set role = 'WAITLIST', blackjack_group_id = null,
         server_mod_access = false, server_mod_tier = null, server_mod_granted_by = null
   where id = p_user and is_active and not server_mod_access and role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN', 'ALLY');
  perform public.require(found, 'Essa pessoa não é membro nem Aliado (o Líder e o Moderador SC não entram).');
end $$;

-- A liderança só vai para um membro (Aliado não).
create or replace function public.transfer_leadership(p_user uuid, p_my_new_role public.user_role default 'ADMIN') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder passa a liderança.');
  perform public.require(p_user <> auth.uid(), 'Escolha outra pessoa.');
  perform public.require(p_my_new_role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN'), 'Escolha seu novo cargo.');
  perform public.require(exists (select 1 from public.users where id = p_user and is_active and role not in ('WAITLIST', 'ALLY')),
    'A liderança só pode ir para um membro ativo.');
  update public.users set role = p_my_new_role where id = auth.uid();
  update public.users set role = 'LEADER' where id = p_user;
end $$;

-- Lista do Admin: membros (sem Aliados), como antes, para a versão antiga da tela.
create or replace function public.admin_list_users(p_waitlist boolean)
returns table (id uuid, username varchar, nickname varchar, game_tag varchar, name varchar,
               role public.user_role, created_at timestamptz, blackjack_group_id uuid, group_name varchar,
               avatar_url text, server_mod_access boolean, server_mod_tier public.mod_tier)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.game_tag, u.name, u.role, u.created_at,
         u.blackjack_group_id, g.name, u.avatar_url, u.server_mod_access, u.server_mod_tier
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where public.is_staff() and u.is_active
    and ((p_waitlist and u.role = 'WAITLIST') or (not p_waitlist and u.role not in ('WAITLIST', 'ALLY')))
  order by case u.role when 'LEADER' then 0 when 'ADMIN' then 1 when 'MODERATOR' then 2 else 3 end,
           u.created_at
$$;

-- Lista do Admin por aba: 'MEMBERS', 'ALLIES' ou 'WAITLIST'.
create or replace function public.admin_list_people(p_tab text)
returns table (id uuid, username varchar, nickname varchar, game_tag varchar, name varchar,
               role public.user_role, created_at timestamptz, promoted_at timestamptz,
               blackjack_group_id uuid, group_name varchar,
               avatar_url text, server_mod_access boolean, server_mod_tier public.mod_tier)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.game_tag, u.name, u.role, u.created_at, u.promoted_at,
         u.blackjack_group_id, g.name, u.avatar_url, u.server_mod_access, u.server_mod_tier
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where public.is_staff() and u.is_active
    and case p_tab
          when 'WAITLIST' then u.role = 'WAITLIST'
          when 'ALLIES' then u.role = 'ALLY'
          else u.role not in ('WAITLIST', 'ALLY') end
  order by case u.role when 'LEADER' then 0 when 'ADMIN' then 1 when 'MODERATOR' then 2 else 3 end,
           u.created_at
$$;
revoke execute on function public.admin_list_people(text) from anon, public;
grant execute on function public.admin_list_people(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Grupos do sistema: Família Bræts e GERAL
-- ---------------------------------------------------------------------------
create unique index if not exists conversations_one_general on public.conversations (kind) where kind = 'GENERAL';

insert into public.conversations (kind, title, description, last_message_at)
select 'GENERAL', 'GERAL', 'Todo mundo do app: membros, aliados e administração.', now()
where not exists (select 1 from public.conversations where kind = 'GENERAL');

-- Põe ou tira a pessoa dos grupos do sistema conforme o cargo.
-- Família: membros e administração. GERAL: todos menos a Lista de Espera.
-- Quem sai continua com as mensagens antigas no grupo; só deixa de participar.
create or replace function public.sync_system_groups(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_role public.user_role; v_mod boolean; v_conv record; v_in boolean;
begin
  select role, server_mod_access into v_role, v_mod from public.users where id = p_user;
  if v_role is null then return; end if;
  for v_conv in select id, kind from public.conversations where kind in ('FAMILY', 'GENERAL') loop
    v_in := case v_conv.kind
              when 'FAMILY' then v_role not in ('WAITLIST', 'ALLY') or (v_mod and v_role <> 'WAITLIST')
              else v_role <> 'WAITLIST' end;
    if v_in then
      insert into public.conversation_members (conversation_id, user_id) values (v_conv.id, p_user) on conflict do nothing;
      insert into public.conversation_reads (conversation_id, user_id, read_at) values (v_conv.id, p_user, now()) on conflict do nothing;
    else
      delete from public.conversation_reads where conversation_id = v_conv.id and user_id = p_user;
      delete from public.conversation_members where conversation_id = v_conv.id and user_id = p_user;
    end if;
  end loop;
end $$;
revoke execute on function public.sync_system_groups(uuid) from anon, authenticated, public;

-- Cadastro novo (entra na Lista de Espera: fica fora dos dois grupos até ser aceito).
create or replace function public.trg_join_family() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_system_groups(new.id);
  return new;
end $$;

create or replace function public.trg_role_groups() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role or new.server_mod_access is distinct from old.server_mod_access then
    perform public.sync_system_groups(new.id);
  end if;
  return new;
end $$;
drop trigger if exists role_groups on public.users;
create trigger role_groups after update of role, server_mod_access on public.users
  for each row execute function public.trg_role_groups();
revoke execute on function public.trg_role_groups() from anon, authenticated, public;

-- Acerta quem já está no app: tira a Lista de Espera da Família e põe todo mundo no GERAL.
do $$
declare v_id uuid;
begin
  for v_id in select id from public.users loop
    perform public.sync_system_groups(v_id);
  end loop;
end $$;

-- Na central de conversas: Família primeiro, depois GERAL.
create or replace function public.chat_list()
returns table (conversation_id uuid, kind public.conversation_kind, title text, avatar_url text,
               partner_id uuid, partner_username varchar, partner_role public.user_role, partner_availability text,
               last_at timestamptz, last_preview text, last_sender_nickname varchar, last_from_me boolean,
               last_status text, unread integer, marked_unread boolean, muted boolean, pinned_at timestamptz,
               archived boolean, favorite boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select me.*, c.kind, c.title, c.avatar_url, c.last_message_at
    from public.conversation_members me
    join public.conversations c on c.id = me.conversation_id
    where me.user_id = auth.uid() and public.is_active_user()
  ), withp as (
    select mine.*, p.id as pid, p.username, p.nickname, p.avatar_url as pavatar, p.role as prole, p.is_active as pactive,
           case when p.id is not null then public.public_availability(p) end as pavail
    from mine
    left join public.conversation_members pm on mine.kind = 'DIRECT' and pm.conversation_id = mine.conversation_id and pm.user_id <> auth.uid()
    left join public.users p on p.id = pm.user_id
  )
  select w.conversation_id, w.kind,
         coalesce(case when w.kind = 'DIRECT' then w.nickname end, w.title)::text,
         case when w.kind = 'DIRECT' then w.pavatar else w.avatar_url end,
         w.pid, w.username, w.prole, w.pavail,
         lm.created_at, public.chat_preview(lm), su.nickname, lm.sender_id = auth.uid(),
         case when lm.sender_id = auth.uid() and lm.deleted_at is null then (
           select case
             when bool_and(r.read_at >= lm.created_at) and (select read_receipts from public.users where id = auth.uid())
                  and bool_and(ru.read_receipts) then 'read'
             when bool_and(r.delivered_at >= lm.created_at) then 'delivered'
             else 'sent' end
           from public.conversation_reads r join public.users ru on ru.id = r.user_id and ru.is_active
           where r.conversation_id = w.conversation_id and r.user_id <> auth.uid()
         ) end,
         (select count(*)::integer from (
            select 1 from public.chat_messages m
            where m.conversation_id = w.conversation_id and m.created_at > w.last_read_at
              and m.sender_id <> auth.uid() and m.deleted_at is null and m.kind <> 'SYSTEM'
              and (w.cleared_at is null or m.created_at > w.cleared_at)
              and not public.blocked_with(m.sender_id)
            limit 100) x),
         w.marked_unread, coalesce(w.muted_until > now(), false), w.pinned_at, w.archived_at is not null, w.favorite
  from withp w
  left join lateral (
    select * from public.chat_messages m
    where m.conversation_id = w.conversation_id
      and (w.cleared_at is null or m.created_at > w.cleared_at)
      and not exists (select 1 from public.message_hidden h where h.message_id = m.id and h.user_id = auth.uid())
      and (m.sender_id = auth.uid() or not public.blocked_with(m.sender_id))
    order by m.created_at desc, m.id desc limit 1
  ) lm on true
  left join public.users su on su.id = lm.sender_id
  where (w.kind <> 'DIRECT' or (w.pactive and not public.blocked_with(w.pid)))
    and (w.kind <> 'DIRECT' or lm.id is not null or w.pinned_at is not null)
  order by (w.kind = 'FAMILY') desc, (w.kind = 'GENERAL') desc, w.pinned_at desc nulls last,
           coalesce(lm.created_at, w.last_message_at) desc nulls last
$$;
