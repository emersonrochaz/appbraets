-- =============================================================================
-- 0009 — Bræts Chat 2.0, Fase 1 (chat essencial)
-- Conversas (grupo Família Bræts + privadas), histórico paginado, respostas, edição,
-- exclusão, reações, favoritas, fixadas, recibos de entrega/leitura, silenciar,
-- arquivar, fixar conversa, marcar como não lida, denúncia de mensagem.
--
-- PRESERVA TUDO: as mensagens de chat_messages continuam na mesma tabela. A sala
-- geral vira a conversa "Família Bræts" e cada par de pessoas vira uma conversa
-- privada. Mensagens antigas contam como lidas.
-- Pode rodar uma vez só.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tipos e tabelas
-- ---------------------------------------------------------------------------
create type public.conversation_kind as enum ('FAMILY', 'DIRECT', 'GROUP');
create type public.conversation_role as enum ('MEMBER', 'ADMIN');
create type public.message_kind as enum ('TEXT', 'IMAGE', 'VIDEO', 'FILE', 'VOICE', 'GIF', 'STICKER', 'POLL', 'SYSTEM');

-- Confirmação de leitura: quem desliga não mostra que leu e não vê a leitura dos outros.
alter table public.users add column read_receipts boolean not null default true;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null,
  title varchar(60),
  description varchar(500),
  avatar_url text,
  -- Conversa privada: "menor-id:maior-id", um registro por par.
  direct_key text unique,
  created_by uuid references public.users (id),
  only_admins boolean not null default false,
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);
create unique index conversations_one_family on public.conversations (kind) where kind = 'FAMILY';

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.users (id),
  role public.conversation_role not null default 'MEMBER',
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  marked_unread boolean not null default false,
  muted_until timestamptz,
  pinned_at timestamptz,
  archived_at timestamptz,
  favorite boolean not null default false,
  cleared_at timestamptz,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

-- Recibos: até quando cada pessoa recebeu e leu a conversa (como no WhatsApp, por horário).
-- Fica em tabela separada para o tempo real avisar o remetente sem expor as preferências.
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.users (id),
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (conversation_id, user_id)
);

alter table public.chat_messages
  add column conversation_id uuid references public.conversations (id) on delete cascade,
  add column kind public.message_kind not null default 'TEXT',
  add column reply_to uuid references public.chat_messages (id) on delete set null,
  add column client_id uuid,
  add column metadata jsonb,
  add column forwarded boolean not null default false,
  add column edited_at timestamptz,
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.users (id),
  add column pinned_at timestamptz,
  add column pinned_by uuid references public.users (id),
  add column updated_at timestamptz;

alter table public.chat_messages alter column created_at set default clock_timestamp();
alter table public.chat_messages drop constraint chat_messages_content_check;
alter table public.chat_messages alter column content drop not null;
alter table public.chat_messages add constraint chat_messages_content_check
  check (deleted_at is not null or kind <> 'TEXT' or length(trim(content)) between 1 and 4000);
alter table public.chat_messages add constraint chat_messages_content_len check (content is null or length(content) <= 4000);
create unique index chat_messages_client_key on public.chat_messages (sender_id, client_id) where client_id is not null;

create table public.message_reactions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.users (id),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  emoji varchar(16) not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index message_reactions_conv_idx on public.message_reactions (conversation_id);

create table public.message_hidden (
  user_id uuid not null references public.users (id),
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  primary key (user_id, message_id)
);

create table public.message_favorites (
  user_id uuid not null references public.users (id),
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

-- Ações de moderação no chat (RF-21): quem, contra quem, o quê, por quê, quando.
create table public.chat_moderation_log (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.conversations (id) on delete set null,
  actor_id uuid not null references public.users (id),
  target_user_id uuid references public.users (id),
  message_id uuid references public.chat_messages (id) on delete set null,
  action text not null,
  reason varchar(500),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Migração das mensagens que já existem
-- ---------------------------------------------------------------------------
insert into public.conversations (kind, title, last_message_at)
values ('FAMILY', 'Família Bræts', (select max(created_at) from public.chat_messages where receiver_id is null));

-- Todo mundo (inclusive Lista de Espera) está no grupo da Família.
insert into public.conversation_members (conversation_id, user_id)
select c.id, u.id from public.conversations c cross join public.users u where c.kind = 'FAMILY';

update public.chat_messages set conversation_id = (select id from public.conversations where kind = 'FAMILY')
 where receiver_id is null;

insert into public.conversations (kind, direct_key, created_by, created_at, last_message_at)
select 'DIRECT', least(sender_id, receiver_id)::text || ':' || greatest(sender_id, receiver_id)::text,
       (array_agg(sender_id order by created_at))[1], min(created_at), max(created_at)
from public.chat_messages
where receiver_id is not null
group by least(sender_id, receiver_id), greatest(sender_id, receiver_id);

insert into public.conversation_members (conversation_id, user_id, joined_at)
select c.id, split_part(c.direct_key, ':', n)::uuid, c.created_at
from public.conversations c cross join (values (1), (2)) v(n)
where c.kind = 'DIRECT';

update public.chat_messages m set conversation_id = c.id
  from public.conversations c
 where m.receiver_id is not null and c.kind = 'DIRECT'
   and c.direct_key = least(m.sender_id, m.receiver_id)::text || ':' || greatest(m.sender_id, m.receiver_id)::text;

alter table public.chat_messages alter column conversation_id set not null;
create index chat_messages_conv_idx on public.chat_messages (conversation_id, created_at desc, id desc);
create index chat_messages_reply_idx on public.chat_messages (reply_to) where reply_to is not null;

insert into public.conversation_reads (conversation_id, user_id, delivered_at, read_at)
select conversation_id, user_id, now(), now() from public.conversation_members;

-- Quem se cadastrar depois entra no grupo da Família.
create function public.trg_join_family() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_family uuid := (select id from public.conversations where kind = 'FAMILY');
begin
  if v_family is not null then
    insert into public.conversation_members (conversation_id, user_id) values (v_family, new.id) on conflict do nothing;
    insert into public.conversation_reads (conversation_id, user_id, read_at) values (v_family, new.id, now()) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger join_family after insert on public.users for each row execute function public.trg_join_family();

-- ---------------------------------------------------------------------------
-- 3. Quem pode o quê
-- ---------------------------------------------------------------------------
create function public.is_conv_member(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from public.conversation_members where conversation_id = p_conv and user_id = auth.uid()
  )
$$;

-- Outra pessoa de uma conversa privada (null nos grupos).
create function public.direct_partner(p_conv uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.conversation_members m join public.conversations c on c.id = m.conversation_id
  where m.conversation_id = p_conv and c.kind = 'DIRECT' and m.user_id <> auth.uid()
  limit 1
$$;

-- Administra a conversa: no grupo da Família, a staff (Líder, Admin, Moderador, Moderador SC);
-- nos grupos, os administradores do grupo e a staff.
create function public.is_conv_admin(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_conv_member(p_conv) and (
    (select kind from public.conversations where id = p_conv) <> 'DIRECT'
    and (public.is_staff() or public.has_leader_powers()
         or exists (select 1 from public.conversation_members where conversation_id = p_conv and user_id = auth.uid() and role = 'ADMIN'))
  )
$$;

-- Pode escrever: membro ativo; na privada, sem bloqueio e respeitando "quem pode me mandar mensagem";
-- no grupo em "só administradores", só eles.
create function public.can_post_in(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_conv_member(p_conv) and case (select kind from public.conversations where id = p_conv)
    when 'DIRECT' then public.can_message(public.direct_partner(p_conv))
    else not (select only_admins from public.conversations where id = p_conv) or public.is_conv_admin(p_conv)
  end
$$;

-- Tempo real: só membros recebem mudanças; mensagens de quem está bloqueado não chegam.
drop policy if exists chat_insert on public.chat_messages;
drop policy if exists chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select to authenticated
  using (public.is_conv_member(conversation_id) and (sender_id = auth.uid() or not public.blocked_with(sender_id)));
-- Escrever, editar e apagar só pelas funções abaixo.
revoke insert, update, delete on public.chat_messages from anon, authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_hidden enable row level security;
alter table public.message_favorites enable row level security;
alter table public.chat_moderation_log enable row level security;
revoke all on public.conversations, public.conversation_members, public.message_hidden, public.message_favorites,
  public.chat_moderation_log from anon, authenticated;
revoke insert, update, delete on public.conversation_reads, public.message_reactions from anon, authenticated;
revoke all on public.conversation_reads, public.message_reactions from anon;
grant select on public.conversation_reads, public.message_reactions to authenticated;
create policy conversation_reads_select on public.conversation_reads for select to authenticated
  using (public.is_conv_member(conversation_id));
create policy message_reactions_select on public.message_reactions for select to authenticated
  using (public.is_conv_member(conversation_id));

-- ---------------------------------------------------------------------------
-- 4. Mensagem em JSON (o que o app recebe)
-- ---------------------------------------------------------------------------
create function public.message_json(m public.chat_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id,
    'conversation_id', m.conversation_id,
    'client_id', m.client_id,
    'kind', m.kind,
    'content', case when m.deleted_at is null then m.content end,
    'metadata', case when m.deleted_at is null then m.metadata end,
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

-- Mensagens que eu posso ver numa conversa (sem as apagadas para mim e as de bloqueados).
-- Sem "security definer" de propósito: assim o Postgres junta esta consulta com a de quem
-- chama (filtro de data + limite usam o índice). Só é chamada por funções security definer.
create function public.visible_messages(p_conv uuid) returns setof public.chat_messages
language sql stable as $$
  select m.* from public.chat_messages m
  join public.conversation_members me on me.conversation_id = m.conversation_id and me.user_id = auth.uid()
  where m.conversation_id = p_conv and public.is_active_user()
    and (me.cleared_at is null or m.created_at > me.cleared_at)
    and not exists (select 1 from public.message_hidden h where h.message_id = m.id and h.user_id = auth.uid())
    and (m.sender_id = auth.uid() or not public.blocked_with(m.sender_id))
$$;

-- Histórico: as últimas (sem cursor), as anteriores a um horário (rolagem para cima)
-- ou em volta de uma mensagem (ir para a original de uma resposta / busca).
create function public.chat_history(p_conv uuid, p_before timestamptz default null, p_around uuid default null,
                                    p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 200); v_at timestamptz; v_out jsonb;
begin
  perform public.require(public.is_conv_member(p_conv), 'Conversa não encontrada.');
  if p_around is not null then
    select created_at into v_at from public.visible_messages(p_conv) where id = p_around;
    perform public.require(v_at is not null, 'Essa mensagem não está mais disponível.');
    select coalesce(jsonb_agg(public.message_json(x) order by x.created_at, x.id), '[]') into v_out from (
      (select * from public.visible_messages(p_conv) where created_at <= v_at order by created_at desc, id desc limit v_lim / 2)
      union all
      (select * from public.visible_messages(p_conv) where created_at > v_at order by created_at, id limit v_lim / 2)
    ) x;
  else
    select coalesce(jsonb_agg(public.message_json(x) order by x.created_at, x.id), '[]') into v_out from (
      select * from public.visible_messages(p_conv)
      where p_before is null or created_at < p_before
      order by created_at desc, id desc limit v_lim
    ) x;
  end if;
  return v_out;
end $$;

-- Depois de reconectar: o que chegou ou mudou desde um horário.
create function public.chat_since(p_conv uuid, p_after timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.message_json(x) order by x.created_at, x.id), '[]')
  from (
    select * from public.visible_messages(p_conv)
    where created_at > p_after or updated_at > p_after
    order by created_at limit 300
  ) x
  where public.is_conv_member(p_conv)
$$;

-- ---------------------------------------------------------------------------
-- 5. Enviar, editar, apagar, reagir, encaminhar, favoritar, fixar
-- ---------------------------------------------------------------------------
create function public.post_message(p_conv uuid, p_client_id uuid, p_kind public.message_kind, p_content text,
                                    p_reply_to uuid, p_metadata jsonb, p_forwarded boolean) returns public.chat_messages
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_kind public.conversation_kind; v_partner uuid;
begin
  -- Mesmo envio repetido (rede instável): devolve a mensagem que já foi gravada.
  if p_client_id is not null then
    select * into v_msg from public.chat_messages where sender_id = auth.uid() and client_id = p_client_id;
    if found then
      return v_msg;
    end if;
  end if;
  perform public.require(public.is_conv_member(p_conv), 'Conversa não encontrada.');
  select kind into v_kind from public.conversations where id = p_conv;
  if v_kind = 'DIRECT' then
    v_partner := public.direct_partner(p_conv);
    perform public.require(not public.blocked_with(v_partner), 'Não é possível mandar mensagem para essa pessoa.');
    perform public.require(public.can_message(v_partner), 'Essa pessoa só recebe mensagens de amigos.');
  else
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

-- Fase 1: só texto. Os outros tipos (fotos, voz, figurinhas...) entram nas próximas migrations.
create function public.send_message(p_conv uuid, p_client_id uuid, p_content text, p_reply_to uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages;
begin
  v_msg := public.post_message(p_conv, p_client_id, 'TEXT', p_content, p_reply_to, null, false);
  return public.message_json(v_msg);
end $$;

create function public.edit_message(p_id uuid, p_content text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages;
begin
  perform public.require(length(trim(coalesce(p_content, ''))) between 1 and 4000, 'A mensagem pode ter até 4000 caracteres.');
  select * into v_msg from public.chat_messages where id = p_id and sender_id = auth.uid() and deleted_at is null for update;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  perform public.require(v_msg.kind = 'TEXT', 'Só dá para editar mensagens de texto.');
  perform public.require(v_msg.created_at > now() - interval '15 minutes', 'Só dá para editar até 15 minutos depois de mandar.');
  update public.chat_messages set content = trim(p_content), edited_at = clock_timestamp(), updated_at = clock_timestamp()
   where id = p_id returning * into v_msg;
  return public.message_json(v_msg);
end $$;

-- Apagar para mim (sempre) ou para todos: o autor até 2 dias depois; a administração do
-- grupo a qualquer momento (fica registrado). Devolve arquivos para o app apagar do Storage.
create function public.delete_message(p_id uuid, p_for_all boolean, p_reason text default null) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_paths text[] := '{}';
begin
  select * into v_msg from public.chat_messages where id = p_id;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  if not coalesce(p_for_all, false) then
    insert into public.message_hidden (user_id, message_id) values (auth.uid(), p_id) on conflict do nothing;
    return v_paths;
  end if;
  perform public.require(v_msg.deleted_at is null, 'Essa mensagem já foi apagada.');
  if v_msg.sender_id = auth.uid() then
    perform public.require(v_msg.created_at > now() - interval '2 days', 'Só dá para apagar para todos até 2 dias depois de mandar.');
  else
    perform public.require(public.is_conv_admin(v_msg.conversation_id), 'Só quem mandou ou a administração do grupo apaga para todos.');
    insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, message_id, action, reason)
    values (v_msg.conversation_id, auth.uid(), v_msg.sender_id, v_msg.id, 'DELETE_MESSAGE', nullif(trim(coalesce(p_reason, '')), ''));
  end if;
  v_paths := public.message_files(v_msg);
  update public.chat_messages
     set deleted_at = clock_timestamp(), deleted_by = auth.uid(), content = null, metadata = null,
         pinned_at = null, pinned_by = null, updated_at = clock_timestamp()
   where id = p_id;
  delete from public.message_reactions where message_id = p_id;
  return v_paths;
end $$;

-- Arquivos guardados no bucket "chat" por uma mensagem (a partir da Fase 2), que nenhuma
-- outra mensagem usa (encaminhar reaproveita o mesmo arquivo). Volta como "chat:<caminho>".
create function public.message_files(m public.chat_messages) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg('chat:' || p), '{}') from (
    select distinct jsonb_array_elements_text(coalesce(m.metadata->'files', '[]'::jsonb)) as p
  ) f
  where not exists (
    select 1 from public.chat_messages o
    where o.id <> m.id and o.deleted_at is null and o.metadata->'files' ? f.p
  )
$$;

create function public.react_message(p_id uuid, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages;
begin
  select * into v_msg from public.chat_messages where id = p_id and deleted_at is null;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  perform public.require(v_msg.sender_id = auth.uid() or not public.blocked_with(v_msg.sender_id), 'Mensagem não encontrada.');
  if p_emoji is null or trim(p_emoji) = '' then
    delete from public.message_reactions where message_id = p_id and user_id = auth.uid();
  else
    perform public.require(char_length(p_emoji) <= 16 and p_emoji !~ '[A-Za-z0-9<>&"'']', 'Reação inválida.');
    insert into public.message_reactions (message_id, user_id, conversation_id, emoji)
    values (p_id, auth.uid(), v_msg.conversation_id, p_emoji)
    on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
  -- Toca a mensagem: quem está com a conversa aberta recebe a reação pelo tempo real.
  update public.chat_messages set updated_at = clock_timestamp() where id = p_id;
end $$;

create function public.forward_message(p_id uuid, p_convs uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_conv uuid; v_n integer := 0;
begin
  select * into v_msg from public.chat_messages where id = p_id and deleted_at is null;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  perform public.require(v_msg.kind not in ('POLL', 'SYSTEM'), 'Esse tipo de mensagem não pode ser encaminhado.');
  perform public.require(coalesce(array_length(p_convs, 1), 0) between 1 and 5, 'Escolha de 1 a 5 conversas.');
  foreach v_conv in array p_convs loop
    perform public.post_message(v_conv, gen_random_uuid(), v_msg.kind, v_msg.content, null, v_msg.metadata, true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create function public.toggle_favorite_message(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_conv uuid;
begin
  select conversation_id into v_conv from public.chat_messages where id = p_id and deleted_at is null;
  perform public.require(v_conv is not null and public.is_conv_member(v_conv), 'Mensagem não encontrada.');
  delete from public.message_favorites where user_id = auth.uid() and message_id = p_id;
  if found then
    return false;
  end if;
  insert into public.message_favorites (user_id, message_id) values (auth.uid(), p_id);
  return true;
end $$;

create function public.favorite_messages(p_conv uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.message_json(m) order by f.created_at desc), '[]')
  from public.message_favorites f
  join public.chat_messages m on m.id = f.message_id and m.deleted_at is null
  where f.user_id = auth.uid() and public.is_conv_member(m.conversation_id)
    and (p_conv is null or m.conversation_id = p_conv)
$$;

-- Fixar mensagem no topo da conversa: na privada, qualquer um dos dois; nos grupos, a administração. Até 3.
create function public.pin_message(p_id uuid, p_pin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v_kind public.conversation_kind;
begin
  select * into v_msg from public.chat_messages where id = p_id and deleted_at is null for update;
  perform public.require(found and public.is_conv_member(v_msg.conversation_id), 'Mensagem não encontrada.');
  select kind into v_kind from public.conversations where id = v_msg.conversation_id;
  perform public.require(v_kind = 'DIRECT' or public.is_conv_admin(v_msg.conversation_id), 'Só a administração fixa mensagens no grupo.');
  if p_pin then
    perform public.require((select count(*) from public.chat_messages where conversation_id = v_msg.conversation_id
                            and pinned_at is not null and id <> p_id) < 3, 'Dá para fixar até 3 mensagens. Desafixe uma antes.');
    update public.chat_messages set pinned_at = clock_timestamp(), pinned_by = auth.uid(), updated_at = clock_timestamp() where id = p_id;
  else
    update public.chat_messages set pinned_at = null, pinned_by = null, updated_at = clock_timestamp() where id = p_id;
  end if;
  if v_kind <> 'DIRECT' then
    insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, message_id, action)
    values (v_msg.conversation_id, auth.uid(), v_msg.sender_id, v_msg.id, case when p_pin then 'PIN' else 'UNPIN' end);
  end if;
end $$;

-- Dados da mensagem (só de quem mandou): para quem foi entregue e quem leu.
-- Quem desligou a confirmação de leitura não aparece como "leu" (e não vê a leitura dos outros).
create function public.message_info(p_id uuid)
returns table (user_id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               delivered_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role,
         case when r.delivered_at >= m.created_at then r.delivered_at end,
         case when r.read_at >= m.created_at and u.read_receipts and me.read_receipts then r.read_at end
  from public.chat_messages m
  join public.users me on me.id = auth.uid()
  join public.conversation_reads r on r.conversation_id = m.conversation_id and r.user_id <> m.sender_id
  join public.users u on u.id = r.user_id and u.is_active
  where m.id = p_id and m.sender_id = auth.uid() and public.is_conv_member(m.conversation_id)
  order by 7 desc nulls last, 6 desc nulls last
$$;

-- ---------------------------------------------------------------------------
-- 6. Leitura, entrega e preferências por conversa
-- ---------------------------------------------------------------------------
create function public.mark_conversation_read(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_partner uuid;
begin
  if not public.is_conv_member(p_conv) then
    return;
  end if;
  update public.conversation_members set last_read_at = greatest(last_read_at, now()), marked_unread = false
   where conversation_id = p_conv and user_id = auth.uid();
  update public.conversation_reads
     set delivered_at = now(),
         read_at = case when (select read_receipts from public.users where id = auth.uid()) then now() else read_at end
   where conversation_id = p_conv and user_id = auth.uid();
  -- Notificações desta conversa somem ao abrir.
  delete from public.notifications where user_id = auth.uid() and conversation_id = p_conv;
  v_partner := public.direct_partner(p_conv);
  if v_partner is not null then
    delete from public.notifications where user_id = auth.uid() and actor_id = v_partner and type = 'MESSAGE';
  end if;
end $$;

-- Entregue = o app de quem recebe estava aberto depois que a mensagem chegou.
-- Roda junto com touch_presence (a cada 15 s com o app aberto).
create or replace function public.touch_presence() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.users set last_seen_at = now()
   where id = auth.uid() and is_active and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
  update public.conversation_reads r set delivered_at = now()
    from public.conversations c
   where r.user_id = auth.uid() and c.id = r.conversation_id and c.last_message_at > r.delivered_at
     and public.is_active_user();
end $$;

create function public.set_conversation_flag(p_conv uuid, p_flag text, p_value boolean, p_until timestamptz default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_conv_member(p_conv), 'Conversa não encontrada.');
  if p_flag = 'mute' then
    update public.conversation_members set muted_until = case when p_value then coalesce(p_until, 'infinity'::timestamptz) end
     where conversation_id = p_conv and user_id = auth.uid();
  elsif p_flag = 'pin' then
    if p_value then
      perform public.require((select count(*) from public.conversation_members where user_id = auth.uid()
                              and pinned_at is not null and conversation_id <> p_conv) < 3, 'Dá para fixar até 3 conversas.');
    end if;
    update public.conversation_members set pinned_at = case when p_value then now() end
     where conversation_id = p_conv and user_id = auth.uid();
  elsif p_flag = 'archive' then
    update public.conversation_members set archived_at = case when p_value then now() end, pinned_at = case when p_value then null else pinned_at end
     where conversation_id = p_conv and user_id = auth.uid();
  elsif p_flag = 'favorite' then
    update public.conversation_members set favorite = p_value where conversation_id = p_conv and user_id = auth.uid();
  elsif p_flag = 'unread' then
    update public.conversation_members set marked_unread = p_value where conversation_id = p_conv and user_id = auth.uid();
  elsif p_flag = 'clear' then
    update public.conversation_members set cleared_at = now() where conversation_id = p_conv and user_id = auth.uid();
  else
    raise exception 'Opção inválida.' using errcode = 'P0001';
  end if;
end $$;

create function public.set_read_receipts(p_on boolean) returns void
language sql security definer set search_path = public as $$
  update public.users set read_receipts = coalesce(p_on, true) where id = auth.uid() and is_active
$$;

-- Abre (ou cria) a conversa privada com alguém. null quando não dá para conversar.
create function public.get_or_create_direct(p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_key text; v_id uuid;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  if p_user = auth.uid() or public.blocked_with(p_user) or not exists (select 1 from public.users where id = p_user and is_active) then
    return null;
  end if;
  v_key := least(auth.uid(), p_user)::text || ':' || greatest(auth.uid(), p_user)::text;
  select id into v_id from public.conversations where direct_key = v_key;
  if v_id is not null then
    return v_id;
  end if;
  if not public.can_message(p_user) then
    return null;
  end if;
  insert into public.conversations (kind, direct_key, created_by) values ('DIRECT', v_key, auth.uid())
  on conflict (direct_key) do update set direct_key = excluded.direct_key
  returning id into v_id;
  insert into public.conversation_members (conversation_id, user_id) values (v_id, auth.uid()), (v_id, p_user) on conflict do nothing;
  insert into public.conversation_reads (conversation_id, user_id, read_at) values (v_id, auth.uid(), now()), (v_id, p_user, now())
  on conflict do nothing;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Central de conversas e cabeçalho
-- ---------------------------------------------------------------------------
create function public.chat_preview(m public.chat_messages) returns text
language sql immutable as $$
  select case
    when m.deleted_at is not null then 'Mensagem apagada'
    when m.kind = 'TEXT' then left(m.content, 120)
    when m.kind = 'IMAGE' then '📷 ' || coalesce(left(m.content, 100), 'Foto')
    when m.kind = 'VIDEO' then '🎬 ' || coalesce(left(m.content, 100), 'Vídeo')
    when m.kind = 'FILE' then '📄 ' || coalesce(m.metadata->>'name', 'Documento')
    when m.kind = 'VOICE' then '🎤 Mensagem de voz'
    when m.kind = 'GIF' then 'GIF'
    when m.kind = 'STICKER' then case when (m.metadata->>'has_audio')::boolean then '🔊 Figurinha sonora' else 'Figurinha' end
    when m.kind = 'POLL' then '📊 ' || coalesce(m.metadata->>'question', 'Enquete')
    else coalesce(m.content, '')
  end
$$;

create function public.chat_list()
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
  order by (w.kind = 'FAMILY') desc, w.pinned_at desc nulls last, coalesce(lm.created_at, w.last_message_at) desc nulls last
$$;

-- Busca em conversas que eu posso ler.
create function public.chat_search(p_query text)
returns table (message_id uuid, conversation_id uuid, title text, sender_nickname varchar, content text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.conversation_id,
         coalesce(case when c.kind = 'DIRECT' then (select u.nickname from public.users u where u.id = public.direct_partner(c.id)) end, c.title)::text,
         su.nickname, left(m.content, 200), m.created_at
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join public.chat_messages m on m.conversation_id = me.conversation_id
  join public.users su on su.id = m.sender_id
  where me.user_id = auth.uid() and public.is_active_user()
    and length(trim(coalesce(p_query, ''))) >= 2
    and m.deleted_at is null and m.kind = 'TEXT'
    and m.content ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    and (me.cleared_at is null or m.created_at > me.cleared_at)
    and not exists (select 1 from public.message_hidden h where h.message_id = m.id and h.user_id = auth.uid())
    and (m.sender_id = auth.uid() or not public.blocked_with(m.sender_id))
  order by m.created_at desc
  limit 40
$$;

-- Busca dentro de uma conversa.
create function public.chat_search_in(p_conv uuid, p_query text)
returns table (message_id uuid, sender_nickname varchar, content text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, su.nickname, left(m.content, 200), m.created_at
  from public.visible_messages(p_conv) m join public.users su on su.id = m.sender_id
  where length(trim(coalesce(p_query, ''))) >= 2 and m.deleted_at is null and m.kind = 'TEXT'
    and m.content ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by m.created_at desc
  limit 50
$$;

create function public.conversation_header(p_conv uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_conv_member(p_conv) then jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'title', c.title, 'description', c.description, 'avatar_url', c.avatar_url,
    'only_admins', c.only_admins,
    'is_admin', public.is_conv_admin(c.id),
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
                                     'read_receipts', (select read_receipts from public.users where id = auth.uid()))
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

-- Integrantes de um grupo (Informações da conversa).
create function public.conversation_members_list(p_conv uuid)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               conv_role public.conversation_role, availability text)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, cm.role, public.public_availability(u)
  from public.conversation_members cm join public.users u on u.id = cm.user_id and u.is_active
  where cm.conversation_id = p_conv and public.is_conv_member(p_conv) and (u.id = auth.uid() or not public.blocked_with(u.id))
  order by (public.public_availability(u) in ('ONLINE', 'PLAYING')) desc nulls last, u.nickname
  limit 500
$$;

-- ---------------------------------------------------------------------------
-- 8. Notificações do chat e denúncia de mensagem
-- ---------------------------------------------------------------------------
alter type public.notification_type add value if not exists 'CHAT_REPLY';
alter type public.report_target add value if not exists 'MESSAGE';
alter table public.notifications add column conversation_id uuid references public.conversations (id) on delete cascade;

create or replace function public.trg_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_conv public.conversations; v_target uuid; v_type text; v_muted boolean;
begin
  if tg_table_name = 'friendships' then
    if tg_op = 'INSERT' then
      perform public.notify(new.addressee_id, new.requester_id, 'FRIEND_REQUEST', null, null);
    elsif new.status = 'ACCEPTED' and old.status = 'PENDING' then
      perform public.notify(new.requester_id, new.addressee_id, 'FRIEND_ACCEPTED', null, null);
    end if;
  elsif tg_table_name = 'post_likes' then
    perform public.notify((select author_id from public.posts where id = new.post_id), new.user_id, 'POST_LIKE', new.post_id, null);
  elsif tg_table_name = 'post_comments' then
    perform public.notify((select author_id from public.posts where id = new.post_id), new.author_id, 'POST_COMMENT', new.post_id, new.content);
  elsif tg_table_name = 'post_tags' then
    perform public.notify(new.user_id, (select author_id from public.posts where id = new.post_id), 'POST_TAG', new.post_id, null);
  elsif tg_table_name = 'user_gifts' then
    perform public.notify(new.receiver_id, new.sender_id, 'GIFT', null,
      (select emoji || ' ' || name from public.gifts_catalog where id = new.gift_id) || coalesce(': ' || new.message, ''));
  elsif tg_table_name = 'testimonials' then
    perform public.notify(new.target_id, new.author_id, 'TESTIMONIAL', null, new.content);
  elsif tg_table_name = 'chat_messages' and new.kind <> 'SYSTEM' then
    select * into v_conv from public.conversations where id = new.conversation_id;
    if v_conv.kind = 'DIRECT' then
      v_target := (select user_id from public.conversation_members where conversation_id = new.conversation_id and user_id <> new.sender_id limit 1);
      v_type := 'MESSAGE';
    elsif new.reply_to is not null then
      -- Nos grupos, só avisa quem recebeu resposta (o grupo inteiro não gera notificação).
      v_target := (select sender_id from public.chat_messages where id = new.reply_to);
      v_type := 'CHAT_REPLY';
    end if;
    if v_target is null or v_target = new.sender_id then
      return new;
    end if;
    select coalesce(muted_until > now(), false) into v_muted from public.conversation_members
     where conversation_id = new.conversation_id and user_id = v_target;
    if v_muted and v_type = 'MESSAGE' then
      return new;
    end if;
    if exists (select 1 from public.users where id = v_target and (not is_active or v_type = any (muted_notifications)))
       or exists (select 1 from public.user_blocks where (blocker_id = v_target and blocked_id = new.sender_id)
                                                     or (blocker_id = new.sender_id and blocked_id = v_target)) then
      return new;
    end if;
    insert into public.notifications (user_id, actor_id, type, conversation_id, preview)
    values (v_target, new.sender_id, v_type::public.notification_type, new.conversation_id, left(public.chat_preview(new), 140))
    on conflict (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null
    do update set created_at = now(), preview = excluded.preview, conversation_id = excluded.conversation_id;
  end if;
  return new;
end $$;

drop function public.my_notifications(integer);
create function public.my_notifications(p_limit integer default 50)
returns table (id uuid, type public.notification_type, post_id uuid, conversation_id uuid, preview text, created_at timestamptz,
               read boolean, actor_username varchar, actor_nickname varchar, actor_avatar_url text, actor_role public.user_role)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.post_id, n.conversation_id, n.preview, n.created_at, n.read_at is not null,
         a.username, a.nickname, a.avatar_url, a.role
  from public.notifications n
  join public.users a on a.id = n.actor_id and a.is_active
  where n.user_id = auth.uid() and not public.blocked_with(a.id)
  order by n.created_at desc
  limit least(coalesce(p_limit, 50), 100)
$$;

create or replace function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE', 'CHAT_REPLY')), '{}')
   where id = auth.uid();
end $$;

create or replace function public.report_content(p_type public.report_target, p_target uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_snapshot text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(trim(coalesce(p_reason, ''))) between 3 and 500, 'Conte em poucas palavras o que aconteceu.');
  if p_type::text = 'USER' then
    select id, nickname || ' (@' || username || ')' into v_user, v_snapshot from public.users where id = p_target;
  elsif p_type::text = 'TESTIMONIAL' then
    select author_id, content into v_user, v_snapshot from public.testimonials
     where id = p_target and (status = 'APPROVED' or target_id = auth.uid());
  elsif p_type::text = 'POST' then
    select author_id, coalesce(caption, '(publicação sem legenda)') into v_user, v_snapshot from public.posts
     where id = p_target and public.can_view_post(p_target);
  elsif p_type::text = 'COMMENT' then
    select c.author_id, c.content into v_user, v_snapshot from public.post_comments c
     where c.id = p_target and public.can_view_post(c.post_id);
  elsif p_type::text = 'MESSAGE' then
    -- A staff vê só a mensagem denunciada (cópia), nunca a conversa inteira.
    select m.sender_id, public.chat_preview(m) into v_user, v_snapshot from public.chat_messages m
     where m.id = p_target and m.deleted_at is null and public.is_conv_member(m.conversation_id);
  end if;
  perform public.require(v_user is not null, 'Conteúdo não encontrado.');
  perform public.require(v_user <> auth.uid(), 'Você não pode denunciar a si mesmo.');
  insert into public.reports (reporter_id, target_type, target_id, target_user_id, snapshot, reason)
  values (auth.uid(), p_type, p_target, v_user, v_snapshot, trim(p_reason));
exception when unique_violation then
  raise exception 'Você já denunciou isso. A staff vai analisar.' using errcode = 'P0001';
end $$;

create or replace function public.admin_list_reports(p_open boolean)
returns table (id uuid, target_type public.report_target, target_id uuid, snapshot text, reason text,
               status public.report_status, resolution_note text, created_at timestamptz, resolved_at timestamptz,
               reporter_nickname varchar, reporter_username varchar,
               target_nickname varchar, target_username varchar, resolver_nickname varchar,
               content_exists boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.target_type, r.target_id, r.snapshot, r.reason, r.status, r.resolution_note, r.created_at, r.resolved_at,
         rep.nickname, rep.username, tu.nickname, tu.username, res.nickname,
         case r.target_type::text
           when 'TESTIMONIAL' then exists (select 1 from public.testimonials t where t.id = r.target_id)
           when 'USER' then exists (select 1 from public.users u where u.id = r.target_id and u.is_active)
           when 'POST' then exists (select 1 from public.posts p where p.id = r.target_id)
           when 'COMMENT' then exists (select 1 from public.post_comments c where c.id = r.target_id)
           when 'MESSAGE' then exists (select 1 from public.chat_messages m where m.id = r.target_id and m.deleted_at is null)
         end
  from public.reports r
  join public.users rep on rep.id = r.reporter_id
  left join public.users tu on tu.id = r.target_user_id
  left join public.users res on res.id = r.resolved_by
  where public.is_report_reviewer()
    and ((p_open and r.status = 'OPEN') or (not p_open and r.status <> 'OPEN'))
  order by r.created_at desc
  limit 100
$$;

create or replace function public.resolve_report(p_id uuid, p_status public.report_status, p_note text, p_remove_content boolean)
returns text[]
language plpgsql security definer set search_path = public as $$
declare v_report public.reports; v_paths text[] := '{}'; v_msg public.chat_messages;
begin
  perform public.require(public.is_report_reviewer(), 'Só o Líder, os Admins e o Moderador SC analisam denúncias.');
  perform public.require(p_status in ('RESOLVED', 'DISMISSED'), 'Escolha como encerrar a denúncia.');
  select * into v_report from public.reports where id = p_id for update;
  perform public.require(found, 'Denúncia não encontrada.');
  if p_remove_content then
    if v_report.target_type::text = 'TESTIMONIAL' then
      delete from public.testimonials where id = v_report.target_id;
    elsif v_report.target_type::text = 'COMMENT' then
      delete from public.post_comments where id = v_report.target_id;
    elsif v_report.target_type::text = 'POST' then
      select coalesce(array_agg(storage_path), '{}') into v_paths from public.post_media where post_id = v_report.target_id;
      delete from public.posts where id = v_report.target_id;
    elsif v_report.target_type::text = 'MESSAGE' then
      select * into v_msg from public.chat_messages where id = v_report.target_id and deleted_at is null;
      if found then
        v_paths := public.message_files(v_msg);
        update public.chat_messages
           set deleted_at = clock_timestamp(), deleted_by = auth.uid(), content = null, metadata = null,
               pinned_at = null, updated_at = clock_timestamp()
         where id = v_msg.id;
        insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, message_id, action, reason)
        values (v_msg.conversation_id, auth.uid(), v_msg.sender_id, v_msg.id, 'DELETE_REPORTED', nullif(trim(coalesce(p_note, '')), ''));
      end if;
    end if;
  end if;
  update public.reports
     set status = p_status, resolution_note = nullif(trim(coalesce(p_note, '')), ''),
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = v_report.target_type and target_id = v_report.target_id and status = 'OPEN';
  return v_paths;
end $$;

-- A preferência de confirmação de leitura aparece no perfil de quem está logado.
create or replace function public.my_profile() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', u.id, 'name', u.name, 'username', u.username, 'email', u.email,
    'birth_date', u.birth_date, 'nickname', u.nickname, 'game_tag', u.game_tag,
    'avatar_url', u.avatar_url, 'role', u.role, 'is_active', u.is_active,
    'deactivated_by_self', u.deactivated_by = u.id,
    'deleted', u.deleted_at is not null,
    'gems_count', u.gems_count, 'checkin_points', u.checkin_points,
    'last_checkin_at', u.last_checkin_at,
    'next_checkin_at', case when u.last_checkin_at is null then null else u.last_checkin_at + interval '2 hours' end,
    'blackjack_group_id', u.blackjack_group_id, 'group_name', g.name,
    'server_mod_access', u.server_mod_access and u.role <> 'WAITLIST',
    'server_mod_tier', u.server_mod_tier,
    'bio', u.bio, 'instagram', u.instagram, 'external_link', u.external_link,
    'status_text', case when u.status_expires_at > now() then u.status_text end,
    'status_expires_at', case when u.status_expires_at > now() then u.status_expires_at end,
    'availability', u.availability, 'show_online', u.show_online, 'show_birthday', u.show_birthday,
    'username_changed_at', u.username_changed_at,
    'profile_audience', u.profile_audience, 'friends_list_visibility', u.friends_list_visibility,
    'status_visibility', u.status_visibility, 'messages_from', u.messages_from,
    'allow_gifts', u.allow_gifts, 'allow_testimonials', u.allow_testimonials,
    'muted_notifications', u.muted_notifications,
    'unread_notifications', (select count(*) from public.notifications n where n.user_id = u.id and n.read_at is null),
    'read_receipts', u.read_receipts,
    'unread_chats', (select count(*) from public.conversation_members cm
                     join public.conversations c on c.id = cm.conversation_id
                     where cm.user_id = u.id and cm.archived_at is null and coalesce(cm.muted_until <= now(), true)
                       and (cm.marked_unread or c.last_message_at > cm.last_read_at))
  )
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where u.id = auth.uid()
$$;

-- A função antiga da lista de conversas não é mais usada.
drop function if exists public.chat_conversations();

-- ---------------------------------------------------------------------------
-- 9. Tempo real
-- ---------------------------------------------------------------------------
-- Mudanças de mensagens (editar, apagar, fixar) e recibos/reações chegam na hora.
alter publication supabase_realtime add table public.conversation_reads;

-- "Digitando…" vai por canal privado do Realtime (chat:<id da conversa>): só membros entram.
create function public.can_use_chat_topic(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_topic ~ '^chat:[0-9a-f-]{36}$' then public.is_conv_member(substr(p_topic, 6)::uuid) else false end
$$;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $p$create policy chat_topic_read on realtime.messages for select to authenticated
              using (public.can_use_chat_topic((select realtime.topic())))$p$;
    execute $p$create policy chat_topic_write on realtime.messages for insert to authenticated
              with check (public.can_use_chat_topic((select realtime.topic())))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.purge_old_cycles() from authenticated;
revoke execute on function public.purge_old_posts(integer, integer) from authenticated;
revoke execute on function public.purge_expired_stories() from authenticated;
revoke execute on function public.public_availability(public.users) from authenticated;
revoke execute on function public.notify(uuid, uuid, public.notification_type, uuid, text) from authenticated;
revoke execute on function public.trg_notify() from authenticated;
revoke execute on function public.trg_join_family() from authenticated;
revoke execute on function public.post_message(uuid, uuid, public.message_kind, text, uuid, jsonb, boolean) from authenticated;
revoke execute on function public.visible_messages(uuid) from authenticated;
grant execute on function public.purge_old_posts(integer, integer) to service_role;
grant execute on function public.purge_expired_stories() to service_role;
