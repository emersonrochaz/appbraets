-- =============================================================================
-- Bræts Chat 2.0 — Fase 3: grupos, enquetes, menções, moderação e prévia de links
-- Rodar depois da 0010. Preserva conversas, mensagens, cargos e permissões.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Estrutura
-- ---------------------------------------------------------------------------
alter type public.notification_type add value if not exists 'CHAT_MENTION';
alter type public.notification_type add value if not exists 'GROUP_ADDED';

create type public.group_category as enum ('GERAL', 'ADMINISTRACAO', 'MODERACAO', 'EVENTOS', 'EQUIPES');

alter table public.conversations
  add column category public.group_category,
  add column invite_code text unique,
  add column updated_at timestamptz;

-- Silenciar alguém no grupo por um tempo (moderação, RF-21).
alter table public.conversation_members
  add column silenced_until timestamptz,
  add column silenced_by uuid references public.users (id);

-- Quem foi removido de um grupo não volta pelo link de convite (só se um administrador adicionar).
create table public.conversation_bans (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.users (id),
  banned_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- Votos das enquetes: uma linha por opção escolhida.
create table public.poll_votes (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.users (id),
  option smallint not null check (option between 0 and 11),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, option)
);
create index poll_votes_message_idx on public.poll_votes (message_id);

alter table public.conversation_bans enable row level security;
alter table public.poll_votes enable row level security;
revoke all on public.conversation_bans, public.poll_votes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Regras
-- ---------------------------------------------------------------------------
-- Silenciado agora neste grupo?
create function public.is_silenced(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select silenced_until > now() from public.conversation_members
                   where conversation_id = p_conv and user_id = auth.uid()), false)
$$;

-- Pode escrever: membro ativo; na privada, sem bloqueio e respeitando "quem pode me mandar mensagem";
-- no grupo em "só administradores", só eles; silenciado não escreve até o prazo acabar.
create or replace function public.can_post_in(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_conv_member(p_conv) and case (select kind from public.conversations where id = p_conv)
    when 'DIRECT' then public.can_message(public.direct_partner(p_conv))
    else (not (select only_admins from public.conversations where id = p_conv) or public.is_conv_admin(p_conv))
         and not public.is_silenced(p_conv)
  end
$$;

create or replace function public.post_message(p_conv uuid, p_client_id uuid, p_kind public.message_kind, p_content text,
                                               p_reply_to uuid, p_metadata jsonb, p_forwarded boolean) returns public.chat_messages
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_kind public.conversation_kind; v_partner uuid; v_until timestamptz;
begin
  -- Mesmo envio repetido (rede instável): devolve a mensagem que já foi gravada.
  if p_client_id is not null then
    select * into v_msg from public.chat_messages where sender_id = auth.uid() and client_id = p_client_id;
    if found then
      return v_msg;
    end if;
  end if;
  perform public.require(public.is_conv_member(p_conv), 'Conversa não encontrada.');
  perform public.require(p_kind <> 'SYSTEM', 'Tipo de mensagem inválido.');
  select kind into v_kind from public.conversations where id = p_conv;
  if v_kind = 'DIRECT' then
    v_partner := public.direct_partner(p_conv);
    perform public.require(not public.blocked_with(v_partner), 'Não é possível mandar mensagem para essa pessoa.');
    perform public.require(public.can_message(v_partner), 'Essa pessoa só recebe mensagens de amigos.');
  else
    select silenced_until into v_until from public.conversation_members where conversation_id = p_conv and user_id = auth.uid();
    perform public.require(v_until is null or v_until <= now(),
      'Você foi silenciado neste grupo até ' || to_char(v_until at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.');
    perform public.require(public.can_post_in(p_conv), 'Só os administradores podem escrever aqui agora.');
  end if;
  -- Proteção contra spam: até 20 mensagens a cada 10 segundos.
  perform public.require((select count(*) from public.chat_messages where sender_id = auth.uid()
                          and created_at > clock_timestamp() - interval '10 seconds') < 20,
    'Calma! Você mandou muitas mensagens seguidas. Espere alguns segundos.');
  if p_reply_to is not null then
    perform public.require(exists (select 1 from public.chat_messages where id = p_reply_to and conversation_id = p_conv),
      'A mensagem respondida não está nesta conversa.');
  end if;
  if p_kind = 'TEXT' then
    perform public.require(length(trim(coalesce(p_content, ''))) between 1 and 4000, 'A mensagem pode ter até 4000 caracteres.');
  end if;

  insert into public.chat_messages (sender_id, receiver_id, conversation_id, client_id, kind, content, reply_to, metadata, forwarded)
  values (auth.uid(), v_partner, p_conv, p_client_id, p_kind,
          case when p_kind = 'TEXT' then trim(p_content) else nullif(trim(coalesce(p_content, '')), '') end,
          p_reply_to, p_metadata, coalesce(p_forwarded, false))
  returning * into v_msg;

  update public.conversations set last_message_at = v_msg.created_at where id = p_conv;
  -- Quem manda já leu a conversa até aqui.
  update public.conversation_members set last_read_at = v_msg.created_at, marked_unread = false
   where conversation_id = p_conv and user_id = auth.uid();
  update public.conversation_reads set delivered_at = greatest(delivered_at, v_msg.created_at),
         read_at = case when (select read_receipts from public.users where id = auth.uid()) then v_msg.created_at end
   where conversation_id = p_conv and user_id = auth.uid();
  return v_msg;
end $$;

-- Aviso no meio da conversa ("Ana criou o grupo", "Bia saiu"...). Uso interno.
create function public.system_message(p_conv uuid, p_text text, p_meta jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_at timestamptz;
begin
  insert into public.chat_messages (sender_id, conversation_id, kind, content, metadata)
  values (auth.uid(), p_conv, 'SYSTEM', left(p_text, 300), p_meta)
  returning created_at into v_at;
  update public.conversations set last_message_at = v_at, updated_at = v_at where id = p_conv;
end $$;

create function public.my_nickname() returns text
language sql stable security definer set search_path = public as $$
  select nickname from public.users where id = auth.uid()
$$;

-- Dá para pôr esta pessoa num grupo? Ativa, sem bloqueio e aceitando mensagens de mim
-- (a staff pode adicionar mesmo quem só recebe de amigos; bloqueio vale para todos).
create function public.can_add_to_group(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user <> auth.uid() and not public.blocked_with(p_user)
     and exists (select 1 from public.users u where u.id = p_user and u.is_active)
     and (public.is_staff() or public.can_message(p_user))
$$;

-- Avisa quem foi adicionado (respeita notificações silenciadas e bloqueios).
create function public.notify_group_added(p_conv uuid, p_users uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, type, conversation_id, preview)
  select u.id, auth.uid(), 'GROUP_ADDED', p_conv, left((select title from public.conversations where id = p_conv), 140)
  from public.users u
  where u.id = any (p_users) and u.id <> auth.uid() and u.is_active and not ('GROUP_ADDED' = any (u.muted_notifications))
    and not exists (select 1 from public.user_blocks b where (b.blocker_id = u.id and b.blocked_id = auth.uid())
                                                        or (b.blocker_id = auth.uid() and b.blocked_id = u.id))
  on conflict (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null
  do update set created_at = now(), preview = excluded.preview, conversation_id = excluded.conversation_id;
end $$;

-- Nomes de uma lista de pessoas ("Ana, Bia e Caio").
create function public.names_of(p_users uuid[]) returns text
language sql stable security definer set search_path = public as $$
  select case when count(*) <= 1 then string_agg(nickname, '')
              else string_agg(nickname, ', ' order by nickname) filter (where rn < count_all) || ' e ' ||
                   max(nickname) filter (where rn = count_all) end
  from (select nickname, row_number() over (order by nickname) as rn, count(*) over () as count_all
        from public.users where id = any (p_users)) x
$$;

-- ---------------------------------------------------------------------------
-- 3. Grupos
-- ---------------------------------------------------------------------------
create function public.create_group(p_title text, p_description text, p_category public.group_category, p_members uuid[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_title text := trim(coalesce(p_title, '')); v_cat public.group_category := coalesce(p_category, 'GERAL');
  v_members uuid[]; v_bad text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(char_length(v_title) between 1 and 60, 'O nome do grupo tem de 1 a 60 caracteres.');
  perform public.require(char_length(coalesce(p_description, '')) <= 500, 'A descrição tem até 500 caracteres.');
  perform public.require(v_cat not in ('ADMINISTRACAO', 'MODERACAO') or public.is_staff(),
    'Grupos de Administração e Moderação são criados pela staff.');
  perform public.require((select count(*) from public.conversations where kind = 'GROUP' and created_by = auth.uid()) < 20,
    'Você já criou 20 grupos. Saia ou peça para apagar algum antes.');
  select coalesce(array_agg(distinct x), '{}') into v_members from unnest(coalesce(p_members, '{}')) x where x <> auth.uid();
  perform public.require(cardinality(v_members) between 1 and 255, 'Escolha de 1 a 255 pessoas.');
  select public.names_of(array_agg(x)) into v_bad from unnest(v_members) x where not public.can_add_to_group(x);
  perform public.require(v_bad is null, 'Não dá para adicionar ' || coalesce(v_bad, '') || ' (privacidade ou bloqueio). Mande o link de convite.');

  insert into public.conversations (kind, title, description, category, created_by, last_message_at, updated_at)
  values ('GROUP', v_title, nullif(trim(coalesce(p_description, '')), ''), v_cat, auth.uid(), now(), now())
  returning id into v_id;
  insert into public.conversation_members (conversation_id, user_id, role)
  select v_id, auth.uid(), 'ADMIN'::public.conversation_role
  union all select v_id, x, 'MEMBER' from unnest(v_members) x;
  insert into public.conversation_reads (conversation_id, user_id, read_at)
  select v_id, auth.uid(), now() union all select v_id, x, null from unnest(v_members) x;
  perform public.system_message(v_id, public.my_nickname() || ' criou o grupo "' || v_title || '"', jsonb_build_object('event', 'created'));
  perform public.notify_group_added(v_id, v_members);
  return v_id;
end $$;

create function public.add_group_members(p_conv uuid, p_users uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare v_new uuid[]; v_bad text;
begin
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP' and public.is_conv_admin(p_conv),
    'Só administradores do grupo adicionam pessoas.');
  select coalesce(array_agg(distinct x), '{}') into v_new from unnest(coalesce(p_users, '{}')) x
   where not exists (select 1 from public.conversation_members where conversation_id = p_conv and user_id = x);
  perform public.require(cardinality(v_new) >= 1, 'Essas pessoas já estão no grupo.');
  perform public.require((select count(*) from public.conversation_members where conversation_id = p_conv) + cardinality(v_new) <= 256,
    'O grupo pode ter até 256 integrantes.');
  select public.names_of(array_agg(x)) into v_bad from unnest(v_new) x where not public.can_add_to_group(x);
  perform public.require(v_bad is null, 'Não dá para adicionar ' || coalesce(v_bad, '') || ' (privacidade ou bloqueio). Mande o link de convite.');
  insert into public.conversation_members (conversation_id, user_id) select p_conv, x from unnest(v_new) x;
  insert into public.conversation_reads (conversation_id, user_id) select p_conv, x from unnest(v_new) x
  on conflict (conversation_id, user_id) do update set delivered_at = now(), read_at = null;
  delete from public.conversation_bans where conversation_id = p_conv and user_id = any (v_new);
  perform public.system_message(p_conv, public.my_nickname() || ' adicionou ' || public.names_of(v_new), jsonb_build_object('event', 'members'));
  perform public.notify_group_added(p_conv, v_new);
  return cardinality(v_new);
end $$;

-- Pessoa com poder sobre o grupo: quem criou ou a staff (para mexer em outros administradores).
create function public.is_group_owner(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_conv_member(p_conv)
     and ((select created_by from public.conversations where id = p_conv) = auth.uid() or public.is_staff())
$$;

create function public.remove_group_member(p_conv uuid, p_user uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_role public.conversation_role;
begin
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP' and public.is_conv_admin(p_conv),
    'Só administradores do grupo removem pessoas.');
  perform public.require(p_user <> auth.uid(), 'Para sair, use "Sair do grupo".');
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = p_user;
  perform public.require(found, 'Essa pessoa não está no grupo.');
  perform public.require(v_role = 'MEMBER' or public.is_group_owner(p_conv), 'Só quem criou o grupo ou a staff remove administradores.');
  delete from public.conversation_members where conversation_id = p_conv and user_id = p_user;
  delete from public.conversation_reads where conversation_id = p_conv and user_id = p_user;
  insert into public.conversation_bans (conversation_id, user_id, banned_by) values (p_conv, p_user, auth.uid())
  on conflict (conversation_id, user_id) do update set banned_by = excluded.banned_by, created_at = now();
  delete from public.notifications where user_id = p_user and conversation_id = p_conv;
  insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, action, reason)
  values (p_conv, auth.uid(), p_user, 'REMOVE_MEMBER', nullif(trim(coalesce(p_reason, '')), ''));
  perform public.system_message(p_conv, public.my_nickname() || ' removeu ' || public.names_of(array[p_user]), jsonb_build_object('event', 'members'));
end $$;

create function public.leave_group(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_next uuid;
begin
  perform public.require(public.is_conv_member(p_conv), 'Conversa não encontrada.');
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP',
    'Não dá para sair desta conversa. Para escondê-la, arquive.');
  perform public.system_message(p_conv, public.my_nickname() || ' saiu', jsonb_build_object('event', 'members'));
  delete from public.conversation_members where conversation_id = p_conv and user_id = auth.uid();
  delete from public.conversation_reads where conversation_id = p_conv and user_id = auth.uid();
  delete from public.notifications where user_id = auth.uid() and conversation_id = p_conv;
  -- Grupo sem administrador: quem está há mais tempo assume.
  if not exists (select 1 from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
                 where cm.conversation_id = p_conv and cm.role = 'ADMIN') then
    select cm.user_id into v_next from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
     where cm.conversation_id = p_conv order by cm.joined_at, cm.user_id limit 1;
    if v_next is not null then
      update public.conversation_members set role = 'ADMIN' where conversation_id = p_conv and user_id = v_next;
      perform public.system_message(p_conv, public.names_of(array[v_next]) || ' agora é administrador(a)', jsonb_build_object('event', 'admins'));
    end if;
  end if;
end $$;

create function public.set_group_admin(p_conv uuid, p_user uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_role public.conversation_role;
begin
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP' and public.is_conv_admin(p_conv),
    'Só administradores do grupo mudam isso.');
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = p_user;
  perform public.require(found, 'Essa pessoa não está no grupo.');
  if p_admin then
    if v_role = 'ADMIN' then return; end if;
    update public.conversation_members set role = 'ADMIN', silenced_until = null where conversation_id = p_conv and user_id = p_user;
    perform public.system_message(p_conv, public.names_of(array[p_user]) || ' agora é administrador(a)', jsonb_build_object('event', 'admins'));
  else
    if v_role = 'MEMBER' then return; end if;
    perform public.require(p_user = auth.uid() or public.is_group_owner(p_conv), 'Só quem criou o grupo ou a staff tira administradores.');
    perform public.require((select count(*) from public.conversation_members where conversation_id = p_conv and role = 'ADMIN') > 1,
      'O grupo precisa de pelo menos um administrador.');
    update public.conversation_members set role = 'MEMBER' where conversation_id = p_conv and user_id = p_user;
    perform public.system_message(p_conv, public.names_of(array[p_user]) || ' não é mais administrador(a)', jsonb_build_object('event', 'admins'));
  end if;
  insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, action)
  values (p_conv, auth.uid(), p_user, case when p_admin then 'MAKE_ADMIN' else 'REMOVE_ADMIN' end);
end $$;

-- Nome, descrição e "só administradores escrevem". No grupo da Família, a staff muda
-- descrição e o modo de envio (o nome é fixo).
create function public.update_group(p_conv uuid, p_title text, p_description text, p_only_admins boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_c public.conversations; v_title text := trim(coalesce(p_title, '')); v_desc text := nullif(trim(coalesce(p_description, '')), '');
begin
  select * into v_c from public.conversations where id = p_conv;
  perform public.require(found and v_c.kind <> 'DIRECT' and public.is_conv_admin(p_conv), 'Só administradores mudam os dados do grupo.');
  perform public.require(char_length(coalesce(v_desc, '')) <= 500, 'A descrição tem até 500 caracteres.');
  if v_c.kind = 'GROUP' then
    perform public.require(char_length(v_title) between 1 and 60, 'O nome do grupo tem de 1 a 60 caracteres.');
  else
    v_title := v_c.title;
  end if;
  update public.conversations
     set title = v_title, description = v_desc, only_admins = coalesce(p_only_admins, only_admins), updated_at = now()
   where id = p_conv;
  if v_title is distinct from v_c.title then
    perform public.system_message(p_conv, public.my_nickname() || ' mudou o nome para "' || v_title || '"', jsonb_build_object('event', 'info'));
  end if;
  if v_desc is distinct from v_c.description then
    perform public.system_message(p_conv, public.my_nickname() || ' mudou a descrição do grupo', jsonb_build_object('event', 'info'));
  end if;
  if coalesce(p_only_admins, v_c.only_admins) <> v_c.only_admins then
    perform public.system_message(p_conv, public.my_nickname() ||
      case when p_only_admins then ' deixou só administradores escreverem' else ' liberou todos para escrever' end,
      jsonb_build_object('event', 'info'));
    insert into public.chat_moderation_log (conversation_id, actor_id, action)
    values (p_conv, auth.uid(), case when p_only_admins then 'ONLY_ADMINS_ON' else 'ONLY_ADMINS_OFF' end);
  end if;
end $$;

-- Foto do grupo: imagem pública enviada por quem muda, na pasta avatars/<id>/grupos/.
create function public.set_group_avatar(p_conv uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP' and public.is_conv_admin(p_conv),
    'Só administradores mudam a foto do grupo.');
  perform public.require(p_url is null or p_url ~ ('^https?://[A-Za-z0-9.:-]+/storage/v1/object/public/avatars/' || auth.uid()::text
                                                   || '/grupos/[A-Za-z0-9._-]{1,120}$'), 'Foto inválida.');
  update public.conversations set avatar_url = p_url, updated_at = now() where id = p_conv;
  perform public.system_message(p_conv, public.my_nickname() || case when p_url is null then ' tirou a foto do grupo' else ' mudou a foto do grupo' end,
    jsonb_build_object('event', 'info'));
end $$;

-- Link de convite: cria (ou troca) o código; p_revoke apaga o link.
create function public.group_invite(p_conv uuid, p_reset boolean default false, p_revoke boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  perform public.require((select kind from public.conversations where id = p_conv) = 'GROUP' and public.is_conv_admin(p_conv),
    'Só administradores veem o link de convite.');
  if p_revoke then
    update public.conversations set invite_code = null where id = p_conv;
    insert into public.chat_moderation_log (conversation_id, actor_id, action) values (p_conv, auth.uid(), 'INVITE_REVOKED');
    return null;
  end if;
  select invite_code into v_code from public.conversations where id = p_conv;
  if v_code is null or p_reset then
    v_code := replace(gen_random_uuid()::text, '-', '') || left(replace(gen_random_uuid()::text, '-', ''), 8);
    update public.conversations set invite_code = v_code where id = p_conv;
    if p_reset then
      insert into public.chat_moderation_log (conversation_id, actor_id, action) values (p_conv, auth.uid(), 'INVITE_RESET');
    end if;
  end if;
  return v_code;
end $$;

-- O que mostrar antes de entrar por um link.
create function public.group_by_invite(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'description', c.description, 'avatar_url', c.avatar_url, 'category', c.category,
    'members_count', (select count(*) from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
                      where cm.conversation_id = c.id),
    'member', exists (select 1 from public.conversation_members where conversation_id = c.id and user_id = auth.uid()),
    'banned', exists (select 1 from public.conversation_bans where conversation_id = c.id and user_id = auth.uid()))
  from public.conversations c
  where public.is_active_user() and c.kind = 'GROUP' and c.invite_code is not null and c.invite_code = p_code
$$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select id into v_id from public.conversations where kind = 'GROUP' and invite_code is not null and invite_code = p_code;
  perform public.require(v_id is not null, 'Esse link de convite não vale mais.');
  if exists (select 1 from public.conversation_members where conversation_id = v_id and user_id = auth.uid()) then
    return v_id;
  end if;
  perform public.require(not exists (select 1 from public.conversation_bans where conversation_id = v_id and user_id = auth.uid()),
    'Você foi removido desse grupo. Peça para um administrador te adicionar.');
  perform public.require((select count(*) from public.conversation_members where conversation_id = v_id) < 256,
    'O grupo está cheio (256 integrantes).');
  insert into public.conversation_members (conversation_id, user_id) values (v_id, auth.uid());
  insert into public.conversation_reads (conversation_id, user_id) values (v_id, auth.uid())
  on conflict (conversation_id, user_id) do update set delivered_at = now(), read_at = null;
  perform public.system_message(v_id, public.my_nickname() || ' entrou usando o link de convite', jsonb_build_object('event', 'members'));
  return v_id;
end $$;

-- Silenciar alguém (minutos; 0 ou null tira). Vale no grupo da Família (staff) e nos grupos.
create function public.silence_member(p_conv uuid, p_user uuid, p_minutes integer, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_target public.users; v_role public.conversation_role; v_until timestamptz;
begin
  perform public.require((select kind from public.conversations where id = p_conv) <> 'DIRECT' and public.is_conv_admin(p_conv),
    'Só administradores silenciam integrantes.');
  perform public.require(p_user <> auth.uid(), 'Você não pode se silenciar.');
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = p_user;
  perform public.require(found, 'Essa pessoa não está no grupo.');
  select * into v_target from public.users where id = p_user;
  perform public.require(v_role = 'MEMBER' and v_target.role not in ('LEADER', 'ADMIN', 'MODERATOR') and not v_target.server_mod_access,
    'Administradores e staff não podem ser silenciados.');
  perform public.require(coalesce(p_minutes, 0) between 0 and 10080, 'Silencie por até 7 dias.');
  v_until := case when coalesce(p_minutes, 0) > 0 then now() + make_interval(mins => p_minutes) end;
  update public.conversation_members set silenced_until = v_until, silenced_by = case when v_until is not null then auth.uid() end
   where conversation_id = p_conv and user_id = p_user;
  insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, action, reason, details)
  values (p_conv, auth.uid(), p_user, case when v_until is null then 'UNSILENCE' else 'SILENCE' end,
          nullif(trim(coalesce(p_reason, '')), ''), case when v_until is not null then jsonb_build_object('minutes', p_minutes, 'until', v_until) end);
end $$;

-- Registro de moderação da conversa (administradores).
create function public.moderation_log(p_conv uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'action', l.action, 'reason', l.reason, 'details', l.details, 'created_at', l.created_at,
           'actor', a.nickname, 'target', t.nickname) order by l.created_at desc), '[]')
  from (select * from public.chat_moderation_log where conversation_id = p_conv order by created_at desc limit 100) l
  join public.users a on a.id = l.actor_id
  left join public.users t on t.id = l.target_user_id
  where (select kind from public.conversations where id = p_conv) <> 'DIRECT' and public.is_conv_admin(p_conv)
$$;

-- Cabeçalho com os dados novos (categoria, meu papel, silenciado, link para administradores).
create or replace function public.conversation_header(p_conv uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_conv_member(p_conv) then jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'title', c.title, 'description', c.description, 'avatar_url', c.avatar_url,
    'category', c.category,
    'only_admins', c.only_admins,
    'is_admin', public.is_conv_admin(c.id),
    'is_owner', c.kind = 'GROUP' and public.is_group_owner(c.id),
    'can_post', public.can_post_in(c.id),
    'members_count', (select count(*) from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
                      where cm.conversation_id = c.id),
    'online_count', (select count(*) from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
                     where cm.conversation_id = c.id and u.id <> auth.uid() and public.public_availability(u) in ('ONLINE', 'PLAYING')),
    'partner', (select jsonb_build_object('id', u.id, 'username', u.username, 'nickname', u.nickname, 'avatar_url', u.avatar_url,
                                          'role', u.role, 'availability', public.public_availability(u),
                                          'can_message', public.can_message(u.id))
                from public.users u where u.id = public.direct_partner(c.id)),
    'me', (select jsonb_build_object('last_read_at', me.last_read_at, 'muted', coalesce(me.muted_until > now(), false),
                                     'muted_until', me.muted_until, 'pinned', me.pinned_at is not null,
                                     'archived', me.archived_at is not null, 'favorite', me.favorite,
                                     'read_receipts', (select read_receipts from public.users where id = auth.uid()),
                                     'role', me.role,
                                     'silenced_until', case when me.silenced_until > now() then me.silenced_until end)
           from public.conversation_members me where me.conversation_id = c.id and me.user_id = auth.uid()),
    'pinned', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'preview', public.chat_preview(m), 'sender_nickname', su.nickname)
                                         order by m.pinned_at desc)
                        from public.chat_messages m join public.users su on su.id = m.sender_id
                        where m.conversation_id = c.id and m.pinned_at is not null and m.deleted_at is null), '[]'),
    'reads', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'delivered_at', r.delivered_at,
                                        'read_at', case when u.read_receipts then r.read_at end))
                       from public.conversation_reads r join public.users u on u.id = r.user_id and u.is_active
                       where r.conversation_id = c.id and r.user_id <> auth.uid()), '[]')
  ) end
  from public.conversations c where c.id = p_conv
$$;

-- Integrantes com o papel no grupo e (para administradores) até quando estão silenciados.
drop function public.conversation_members_list(uuid);
create function public.conversation_members_list(p_conv uuid)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               conv_role public.conversation_role, availability text, silenced_until timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, cm.role, public.public_availability(u),
         case when cm.silenced_until > now() and public.is_conv_admin(p_conv) then cm.silenced_until end
  from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
  where cm.conversation_id = p_conv and public.is_conv_member(p_conv) and (u.id = auth.uid() or not public.blocked_with(u.id))
  order by cm.role = 'ADMIN' desc, (public.public_availability(u) in ('ONLINE', 'PLAYING')) desc nulls last, u.nickname
  limit 500
$$;

-- ---------------------------------------------------------------------------
-- 4. Enquetes
-- ---------------------------------------------------------------------------
create function public.poll_json(p_id uuid, p_meta jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'counts', coalesce((select jsonb_agg((select count(*) from public.poll_votes v where v.message_id = p_id and v.option = i - 1) order by i)
                        from generate_series(1, jsonb_array_length(coalesce(p_meta->'options', '[]'))) i), '[]'),
    'names', coalesce((select jsonb_agg(coalesce((
                          select jsonb_agg(u.nickname order by v.created_at)
                          from (select * from public.poll_votes v where v.message_id = p_id and v.option = i - 1 order by v.created_at limit 30) v
                          join public.users u on u.id = v.user_id and u.is_active
                          where v.user_id = auth.uid() or not public.blocked_with(v.user_id)), '[]') order by i)
                       from generate_series(1, jsonb_array_length(coalesce(p_meta->'options', '[]'))) i), '[]'),
    'mine', coalesce((select jsonb_agg(option order by option) from public.poll_votes where message_id = p_id and user_id = auth.uid()), '[]'),
    'voters', (select count(distinct user_id) from public.poll_votes where message_id = p_id))
$$;

create or replace function public.message_json(m public.chat_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id,
    'conversation_id', m.conversation_id,
    'client_id', m.client_id,
    'kind', m.kind,
    'content', case when m.deleted_at is null then m.content end,
    'metadata', case when m.deleted_at is null then m.metadata end,
    'poll', case when m.kind = 'POLL' and m.deleted_at is null then public.poll_json(m.id, m.metadata) end,
    'created_at', m.created_at,
    'edited_at', m.edited_at,
    'updated_at', m.updated_at,
    'deleted', m.deleted_at is not null,
    'pinned', m.pinned_at is not null,
    'forwarded', m.forwarded,
    'sender', jsonb_build_object('id', u.id, 'username', u.username, 'nickname', u.nickname, 'avatar_url', u.avatar_url, 'role', u.role),
    'reply', case when r.id is not null then jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'deleted', r.deleted_at is not null,
      'content', case when r.deleted_at is null then left(r.content, 160) end,
      'metadata', case when r.deleted_at is null then r.metadata end,
      'sender_nickname', ru.nickname, 'sender_id', r.sender_id) end,
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('emoji', x.emoji, 'count', x.n, 'mine', x.mine, 'users', x.users) order by x.n desc, x.first)
      from (
        select a.emoji, count(*) as n, bool_or(a.user_id = auth.uid()) as mine, min(a.created_at) as first,
               jsonb_agg(au.nickname order by a.created_at) as users
        from public.message_reactions a join public.users au on au.id = a.user_id
        where a.message_id = m.id
        group by a.emoji
      ) x), '[]'::jsonb),
    'favorite', exists (select 1 from public.message_favorites f where f.message_id = m.id and f.user_id = auth.uid())
  )
  from public.users u
  left join public.chat_messages r on r.id = m.reply_to
  left join public.users ru on ru.id = r.sender_id
  where u.id = m.sender_id
$$;

create function public.send_poll(p_conv uuid, p_client_id uuid, p_question text, p_options text[], p_multiple boolean,
                                 p_reply_to uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_q text := trim(coalesce(p_question, '')); v_opts text[]; v_msg public.chat_messages;
begin
  select coalesce(array_agg(o order by n), '{}') into v_opts
  from (select trim(x) as o, n from unnest(coalesce(p_options, '{}')) with ordinality t(x, n) where trim(coalesce(x, '')) <> '') y;
  perform public.require(char_length(v_q) between 1 and 200, 'A pergunta tem de 1 a 200 caracteres.');
  perform public.require(cardinality(v_opts) between 2 and 12, 'A enquete tem de 2 a 12 opções.');
  perform public.require((select bool_and(char_length(o) <= 100) from unnest(v_opts) o), 'Cada opção tem até 100 caracteres.');
  perform public.require((select count(distinct lower(o)) from unnest(v_opts) o) = cardinality(v_opts), 'Há opções repetidas.');
  v_msg := public.post_message(p_conv, p_client_id, 'POLL', null, p_reply_to,
    jsonb_build_object('question', v_q, 'options', to_jsonb(v_opts), 'multiple', coalesce(p_multiple, false)), false);
  return public.message_json(v_msg);
end $$;

create function public.vote_poll(p_id uuid, p_options integer[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_n integer; v_opts integer[];
begin
  select * into v_msg from public.chat_messages where id = p_id and kind = 'POLL' and deleted_at is null for update;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Enquete não encontrada.');
  perform public.require(v_msg.sender_id = auth.uid() or not public.blocked_with(v_msg.sender_id), 'Enquete não encontrada.');
  perform public.require(v_msg.metadata->>'closed_at' is null, 'Essa enquete já foi encerrada.');
  v_n := jsonb_array_length(v_msg.metadata->'options');
  select coalesce(array_agg(distinct x), '{}') into v_opts from unnest(coalesce(p_options, '{}')) x;
  perform public.require((select bool_and(x between 0 and v_n - 1) from unnest(v_opts) x) is not false, 'Opção inválida.');
  perform public.require((v_msg.metadata->>'multiple')::boolean or cardinality(v_opts) <= 1, 'Nesta enquete só dá para escolher uma opção.');
  delete from public.poll_votes where message_id = p_id and user_id = auth.uid();
  insert into public.poll_votes (message_id, user_id, option) select p_id, auth.uid(), x from unnest(v_opts) x;
  update public.chat_messages set updated_at = clock_timestamp() where id = p_id returning * into v_msg;
  return public.message_json(v_msg);
end $$;

create function public.close_poll(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages;
begin
  select * into v_msg from public.chat_messages where id = p_id and kind = 'POLL' and deleted_at is null for update;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Enquete não encontrada.');
  perform public.require(v_msg.sender_id = auth.uid() or public.is_conv_admin(v_msg.conversation_id),
    'Só quem criou a enquete ou a administração encerra.');
  if v_msg.metadata->>'closed_at' is null then
    update public.chat_messages set metadata = metadata || jsonb_build_object('closed_at', clock_timestamp()), updated_at = clock_timestamp()
     where id = p_id returning * into v_msg;
  end if;
  return public.message_json(v_msg);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Texto com prévia de link (a prévia é buscada pelo servidor do app, sem imagem externa)
-- ---------------------------------------------------------------------------
create function public.clean_line(p text, p_max integer) returns text
language sql immutable as $$
  select nullif(left(trim(regexp_replace(coalesce(p, ''), '[[:cntrl:]]+', ' ', 'g')), p_max), '')
$$;

create function public.send_text(p_conv uuid, p_client_id uuid, p_content text, p_reply_to uuid default null, p_link jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_meta jsonb; v_url text := p_link->>'url';
begin
  if v_url is not null and char_length(v_url) <= 500 and v_url ~ '^https?://[^\s<>"]{3,}$' and position(v_url in coalesce(p_content, '')) > 0
     and public.clean_line(p_link->>'title', 200) is not null then
    v_meta := jsonb_build_object('link', jsonb_strip_nulls(jsonb_build_object(
      'url', v_url,
      'title', public.clean_line(p_link->>'title', 200),
      'description', public.clean_line(p_link->>'description', 300),
      'site', public.clean_line(p_link->>'site', 80))));
  end if;
  v_msg := public.post_message(p_conv, p_client_id, 'TEXT', p_content, p_reply_to, v_meta, false);
  return public.message_json(v_msg);
end $$;

-- Editar: se o link sumir do texto, a prévia sai junto.
create or replace function public.edit_message(p_id uuid, p_content text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages;
begin
  perform public.require(length(trim(coalesce(p_content, ''))) between 1 and 4000, 'A mensagem pode ter até 4000 caracteres.');
  select * into v_msg from public.chat_messages where id = p_id and sender_id = auth.uid() and deleted_at is null for update;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  perform public.require(v_msg.kind = 'TEXT', 'Só dá para editar mensagens de texto.');
  perform public.require(v_msg.created_at > now() - interval '15 minutes', 'Só dá para editar até 15 minutos depois de mandar.');
  update public.chat_messages
     set content = trim(p_content), edited_at = clock_timestamp(), updated_at = clock_timestamp(),
         metadata = case when metadata ? 'link' and position(metadata->'link'->>'url' in trim(p_content)) = 0
                         then nullif(metadata - 'link', '{}'::jsonb) else metadata end
   where id = p_id returning * into v_msg;
  return public.message_json(v_msg);
end $$;

-- ---------------------------------------------------------------------------
-- 6. Menções (@usuário) nos grupos: avisa mesmo com o grupo silenciado, como no WhatsApp
-- ---------------------------------------------------------------------------
create function public.trg_chat_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_reply_target uuid;
begin
  if new.content is null or position('@' in new.content) = 0 or new.kind = 'SYSTEM'
     or (select kind from public.conversations where id = new.conversation_id) = 'DIRECT' then
    return new;
  end if;
  v_reply_target := (select sender_id from public.chat_messages where id = new.reply_to);
  insert into public.notifications (user_id, actor_id, type, conversation_id, preview)
  select distinct u.id, new.sender_id, 'CHAT_MENTION'::public.notification_type, new.conversation_id, left(public.chat_preview(new), 140)
  from (select r[1] as name from regexp_matches(new.content, '(?:^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,50})', 'g') r limit 20) x
  join public.users u on lower(u.username) in (lower(x.name), lower(rtrim(x.name, '.')))
  join public.conversation_members cm on cm.conversation_id = new.conversation_id and cm.user_id = u.id
  where u.id <> new.sender_id and u.is_active and u.id is distinct from v_reply_target
    and not ('CHAT_MENTION' = any (u.muted_notifications))
    and not exists (select 1 from public.user_blocks b where (b.blocker_id = u.id and b.blocked_id = new.sender_id)
                                                        or (b.blocker_id = new.sender_id and b.blocked_id = u.id))
  on conflict (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null
  do update set created_at = now(), preview = excluded.preview, conversation_id = excluded.conversation_id;
  return new;
end $$;
create trigger chat_mentions after insert on public.chat_messages for each row execute function public.trg_chat_mentions();

create or replace function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE', 'CHAT_REPLY',
                                                     'CHAT_MENTION', 'GROUP_ADDED')), '{}')
   where id = auth.uid();
end $$;

-- Quem posso adicionar a um grupo (busca por nome ou @).
create function public.group_candidates(p_query text, p_conv uuid default null)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, can_add boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, public.can_add_to_group(u.id)
  from public.users u
  where public.is_active_user() and u.is_active and u.id <> auth.uid() and not public.blocked_with(u.id)
    and (p_conv is null or not exists (select 1 from public.conversation_members where conversation_id = p_conv and user_id = u.id))
    and (coalesce(trim(p_query), '') = ''
         or u.nickname ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
         or u.username ilike '%' || replace(replace(replace(trim(ltrim(p_query, '@')), '\', '\\'), '%', '\%'), '_', '\_') || '%')
  order by public.are_friends(u.id, auth.uid()) desc, u.nickname
  limit 40
$$;

-- ---------------------------------------------------------------------------
-- 7. Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.system_message(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.notify_group_added(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.trg_chat_mentions() from public, anon, authenticated;
revoke execute on function public.post_message(uuid, uuid, public.message_kind, text, uuid, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.create_group(text, text, public.group_category, uuid[]) from anon;
revoke execute on function public.add_group_members(uuid, uuid[]) from anon;
revoke execute on function public.remove_group_member(uuid, uuid, text) from anon;
revoke execute on function public.leave_group(uuid) from anon;
revoke execute on function public.set_group_admin(uuid, uuid, boolean) from anon;
revoke execute on function public.update_group(uuid, text, text, boolean) from anon;
revoke execute on function public.set_group_avatar(uuid, text) from anon;
revoke execute on function public.group_invite(uuid, boolean, boolean) from anon;
revoke execute on function public.group_by_invite(text) from anon;
revoke execute on function public.join_group(text) from anon;
revoke execute on function public.silence_member(uuid, uuid, integer, text) from anon;
revoke execute on function public.moderation_log(uuid) from anon;
revoke execute on function public.send_poll(uuid, uuid, text, text[], boolean, uuid) from anon;
revoke execute on function public.vote_poll(uuid, integer[]) from anon;
revoke execute on function public.close_poll(uuid) from anon;
revoke execute on function public.send_text(uuid, uuid, text, uuid, jsonb) from anon;
revoke execute on function public.group_candidates(text, uuid) from anon;
