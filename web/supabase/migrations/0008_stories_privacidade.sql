-- =============================================================================
-- 0008 — Bræts Social, Fase 2b
-- Bloqueios, privacidade completa, stories (24 h), destaques e notificações.
-- Pode rodar uma vez só. Não apaga dados.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Privacidade (seção 4 do PDF)
-- ---------------------------------------------------------------------------
create type public.audience as enum ('MEMBERS', 'FRIENDS');

alter table public.users
  add column profile_audience public.audience not null default 'MEMBERS',
  add column friends_list_visibility public.post_visibility not null default 'ALL',
  add column status_visibility public.post_visibility not null default 'ALL',
  add column messages_from public.audience not null default 'MEMBERS',
  add column allow_gifts boolean not null default true,
  add column allow_testimonials boolean not null default true,
  add column muted_notifications text[] not null default '{}';

-- "Todos / amigos / só eu" visto por quem está logado.
create function public.sees(p_owner uuid, p_vis public.post_visibility) returns boolean
language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid() or p_vis = 'ALL' or (p_vis = 'FRIENDS' and public.are_friends(p_owner, auth.uid()))
$$;

-- ---------------------------------------------------------------------------
-- 2. Bloqueios
-- ---------------------------------------------------------------------------
create table public.user_blocks (
  blocker_id uuid not null references public.users (id),
  blocked_id uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;

-- Bloqueio em qualquer direção entre quem está logado e outra pessoa.
create function public.blocked_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = auth.uid() and blocked_id = p_user) or (blocker_id = p_user and blocked_id = auth.uid())
  )
$$;

-- Perfil aberto para quem está logado? (todos os membros, ou só amigos)
create function public.can_view_profile(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users u
    where u.id = p_user and u.is_active and public.is_active_user()
      and not public.blocked_with(u.id)
      and (u.id = auth.uid() or u.profile_audience = 'MEMBERS' or public.are_friends(u.id, auth.uid()))
  )
$$;

create function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_user <> auth.uid(), 'Você não pode bloquear a si mesmo.');
  perform public.require(exists (select 1 from public.users where id = p_user), 'Perfil não encontrado.');
  insert into public.user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  -- Bloquear desfaz a amizade e os pedidos.
  delete from public.friendships
   where least(requester_id, addressee_id) = least(auth.uid(), p_user)
     and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user);
end $$;

create function public.unblock_user(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user
$$;

create function public.my_blocks()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, b.created_at
  from public.user_blocks b join public.users u on u.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc
$$;

-- ---------------------------------------------------------------------------
-- 3. Regras existentes passam a respeitar bloqueio e privacidade
-- ---------------------------------------------------------------------------
create or replace function public.can_view_post(p_post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where p.id = p_post and public.can_view_profile(p.author_id)
      and public.sees(p.author_id, p.visibility)
  )
$$;

create or replace function public.feed(p_scope text default 'ALL', p_before timestamptz default null, p_limit integer default 10)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where public.can_view_profile(p.author_id)
      and (p_before is null or p.created_at < p_before)
      and public.sees(p.author_id, p.visibility)
      and (p_scope <> 'FRIENDS' or p.author_id = auth.uid() or public.are_friends(p.author_id, auth.uid()))
    order by p.created_at desc
    limit least(coalesce(p_limit, 10), 30)
  ) x
$$;

-- Comentários e curtidas de quem está bloqueado não aparecem.
create or replace function public.post_comments_list(p_post uuid)
returns table (id uuid, content text, created_at timestamptz, author_id uuid, username varchar, nickname varchar,
               avatar_url text, role public.user_role, can_delete boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.content, c.created_at, u.id, u.username, u.nickname, u.avatar_url, u.role,
         c.author_id = auth.uid() or p.author_id = auth.uid()
  from public.post_comments c
  join public.posts p on p.id = c.post_id
  join public.users u on u.id = c.author_id and u.is_active
  where c.post_id = p_post and public.can_view_post(p_post) and not public.blocked_with(c.author_id)
  order by c.created_at
  limit 300
$$;

create or replace function public.search_members(p_search text default null, p_limit integer default 50)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, availability text)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, public.public_availability(u)
  from public.users u
  where public.is_active_user() and u.is_active and not public.blocked_with(u.id)
    and (p_search is null or trim(p_search) = ''
         or u.nickname ilike '%' || trim(p_search) || '%' or u.username ilike '%' || trim(p_search) || '%')
  order by u.nickname
  limit least(coalesce(p_limit, 50), 200)
$$;

-- Lista de amigos respeita "quem vê meus amigos".
create or replace function public.friends_of(p_user uuid, p_search text default null, p_limit integer default 30, p_offset integer default 0)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               availability text, accepted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role,
         public.public_availability(u), f.accepted_at
  from public.friendships f
  join public.users o on o.id = p_user
  join public.users u on u.id = case when f.requester_id = p_user then f.addressee_id else f.requester_id end
  where public.is_active_user() and u.is_active and f.status = 'ACCEPTED'
    and (f.requester_id = p_user or f.addressee_id = p_user)
    and public.sees(o.id, o.friends_list_visibility)
    and not public.blocked_with(p_user)
    and (u.id = auth.uid() or not public.blocked_with(u.id))
    and (p_search is null or trim(p_search) = ''
         or u.nickname ilike '%' || trim(p_search) || '%' or u.username ilike '%' || trim(p_search) || '%')
  order by f.accepted_at desc
  limit least(coalesce(p_limit, 30), 100) offset greatest(coalesce(p_offset, 0), 0)
$$;

create or replace function public.visit_profile(p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_counted boolean;
begin
  if not public.is_active_user() or p_profile = auth.uid() or public.blocked_with(p_profile) then
    return;
  end if;
  if not exists (select 1 from public.users where id = p_profile and is_active) then
    return;
  end if;
  insert into public.profile_visits (profile_id, visitor_id, visited_at, counted_at)
  values (p_profile, auth.uid(), now(), now())
  on conflict (profile_id, visitor_id) do update
     set visited_at = excluded.visited_at,
         counted_at = case when profile_visits.counted_at <= now() - interval '24 hours'
                           then excluded.counted_at else profile_visits.counted_at end
  returning counted_at = visited_at into v_counted;
  if v_counted then
    update public.users set profile_visits_total = profile_visits_total + 1 where id = p_profile;
  end if;
end $$;

create or replace function public.my_visitors()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, visited_at timestamptz, is_new boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, v.visited_at,
         v.visited_at > me.visits_seen_at
  from public.profile_visits v
  join public.users me on me.id = auth.uid() and me.is_active
  join public.users u on u.id = v.visitor_id and u.is_active
  where v.profile_id = auth.uid() and not public.blocked_with(u.id)
  order by v.visited_at desc
  limit 5
$$;

-- Amizade: ninguém pede amizade a quem bloqueou ou foi bloqueado.
create or replace function public.send_friend_request(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_existing public.friendships;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_user <> auth.uid(), 'Escolha outra pessoa.');
  perform public.require(exists (select 1 from public.users where id = p_user and is_active) and not public.blocked_with(p_user),
    'Perfil não encontrado.');
  select * into v_existing from public.friendships
   where least(requester_id, addressee_id) = least(auth.uid(), p_user)
     and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user)
   for update;
  if found then
    if v_existing.status = 'ACCEPTED' then
      return 'friends';
    end if;
    if v_existing.addressee_id = auth.uid() then
      update public.friendships set status = 'ACCEPTED', accepted_at = now() where id = v_existing.id;
      return 'friends';
    end if;
    return 'sent';
  end if;
  perform public.require((select count(*) from public.friendships where requester_id = auth.uid() and status = 'PENDING') < 30,
    'Você tem muitos pedidos de amizade esperando resposta. Espere algumas respostas antes de mandar mais.');
  insert into public.friendships (requester_id, addressee_id) values (auth.uid(), p_user);
  return 'sent';
end $$;

-- Presentes: o destinatário pode desligar; bloqueio impede.
create or replace function public.send_gift(p_receiver uuid, p_gift uuid, p_message text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_cost integer; v_points integer;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_receiver <> auth.uid(), 'Escolha outra pessoa para receber o presente.');
  perform public.require(exists (select 1 from public.users where id = p_receiver and is_active) and not public.blocked_with(p_receiver),
    'Perfil não encontrado.');
  perform public.require((select allow_gifts from public.users where id = p_receiver), 'Essa pessoa não está recebendo presentes.');
  perform public.require(length(coalesce(p_message, '')) <= 140, 'A mensagem pode ter até 140 caracteres.');
  select cost_points into v_cost from public.gifts_catalog where id = p_gift;
  perform public.require(v_cost is not null, 'Presente não encontrado.');
  update public.users set checkin_points = checkin_points - v_cost
   where id = auth.uid() and checkin_points >= v_cost
   returning checkin_points into v_points;
  perform public.require(v_points is not null, 'Você não tem pontos suficientes para esse presente.');
  insert into public.user_gifts (gift_id, sender_id, receiver_id, message)
  values (p_gift, auth.uid(), p_receiver, nullif(trim(coalesce(p_message, '')), ''));
  return v_points;
end $$;

create function public.accepts_testimonial(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users u where u.id = p_user and u.is_active and u.allow_testimonials)
     and not public.blocked_with(p_user)
$$;

drop policy testimonials_insert on public.testimonials;
create policy testimonials_insert on public.testimonials for insert to authenticated
  with check (
    public.is_active_user()
    and author_id = auth.uid()
    and target_id <> auth.uid()
    and status = 'PENDING'
    and public.accepts_testimonial(target_id)
  );

-- Mensagens privadas: respeitam "quem pode me mandar mensagem" e bloqueio.
create function public.can_message(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users u
    where u.id = p_user and u.is_active and u.id <> auth.uid()
      and not public.blocked_with(u.id)
      and (u.messages_from = 'MEMBERS' or public.are_friends(u.id, auth.uid()))
  )
$$;

drop policy chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (
    public.is_active_user()
    and sender_id = auth.uid()
    and (receiver_id is null or public.can_message(receiver_id))
  );

-- Na conversa privada não aparecem mensagens de quem está bloqueado; na sala geral também não.
drop policy chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select to authenticated
  using (
    public.is_active_user()
    and (receiver_id is null or sender_id = auth.uid() or receiver_id = auth.uid())
    and (sender_id = auth.uid() or not public.blocked_with(sender_id))
  );

create or replace function public.chat_conversations()
returns table (partner_id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               last_content text, last_at timestamptz, last_from_me boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when m.sender_id = auth.uid() then m.receiver_id else m.sender_id end as partner,
           m.content, m.created_at, m.sender_id = auth.uid() as from_me,
           row_number() over (partition by case when m.sender_id = auth.uid() then m.receiver_id else m.sender_id end
                              order by m.created_at desc) as rn
    from public.chat_messages m
    where public.is_active_user() and m.receiver_id is not null
      and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())
  )
  select u.id, u.username, u.nickname, u.avatar_url, u.role, mine.content, mine.created_at, mine.from_me
  from mine join public.users u on u.id = mine.partner and u.is_active
  where mine.rn = 1 and not public.blocked_with(u.id)
  order by mine.created_at desc
$$;

-- Marcar em publicação: só quem não está bloqueado.
create or replace function public.create_post(p_id uuid, p_caption text, p_visibility public.post_visibility, p_media jsonb, p_tags uuid[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_pos integer := 0; v_prefix text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_id is not null, 'Publicação inválida.');
  perform public.require(length(coalesce(p_caption, '')) <= 1000, 'A legenda pode ter até 1000 caracteres.');
  perform public.require(jsonb_typeof(p_media) = 'array' and jsonb_array_length(p_media) between 1 and 10,
    'Escolha de 1 a 10 fotos.');
  perform public.require(coalesce(array_length(p_tags, 1), 0) <= 20, 'Marque até 20 pessoas.');
  perform public.require((select count(*) from public.posts where author_id = auth.uid() and created_at > now() - interval '24 hours') < 20,
    'Você já publicou bastante hoje. Tente de novo amanhã.');

  insert into public.posts (id, author_id, caption, visibility)
  values (p_id, auth.uid(), nullif(trim(coalesce(p_caption, '')), ''), coalesce(p_visibility, 'ALL'));

  v_prefix := auth.uid()::text || '/' || p_id::text || '/';
  for v_item in select * from jsonb_array_elements(p_media) loop
    perform public.require(left(v_item->>'path', length(v_prefix)) = v_prefix, 'Foto inválida.');
    insert into public.post_media (post_id, storage_path, position, width, height)
    values (p_id, v_item->>'path', v_pos, nullif(v_item->>'width', '')::integer, nullif(v_item->>'height', '')::integer);
    v_pos := v_pos + 1;
  end loop;

  insert into public.post_tags (post_id, user_id)
  select p_id, u.id from public.users u
   where u.id = any (coalesce(p_tags, '{}')) and u.is_active and u.id <> auth.uid() and not public.blocked_with(u.id);
  return p_id;
exception when unique_violation then
  raise exception 'Essa publicação já foi enviada.' using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Stories (24 h) e destaques (RF-07)
-- ---------------------------------------------------------------------------
create table public.stories (
  id uuid primary key,
  author_id uuid not null references public.users (id) default auth.uid(),
  storage_path text not null unique,
  width integer,
  height integer,
  caption varchar(200),
  visibility public.post_visibility not null default 'ALL',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index stories_active_idx on public.stories (author_id, expires_at);

create table public.story_views (
  story_id uuid not null references public.stories (id) on delete cascade,
  viewer_id uuid not null references public.users (id),
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create table public.highlights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) default auth.uid(),
  title varchar(30) not null check (length(trim(title)) between 1 and 30),
  cover_path text,
  created_at timestamptz not null default now()
);
create index highlights_owner_idx on public.highlights (owner_id, created_at);

create table public.highlight_items (
  id uuid primary key default gen_random_uuid(),
  highlight_id uuid not null references public.highlights (id) on delete cascade,
  storage_path text not null,
  width integer,
  height integer,
  caption varchar(200),
  added_at timestamptz not null default now(),
  unique (highlight_id, storage_path)
);

alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.highlights enable row level security;
alter table public.highlight_items enable row level security;
revoke all on public.stories, public.story_views, public.highlights, public.highlight_items from anon, authenticated;

create function public.can_view_story(p_story uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stories s
    where s.id = p_story and s.expires_at > now()
      and public.can_view_profile(s.author_id) and public.sees(s.author_id, s.visibility)
  )
$$;

create function public.create_story(p_id uuid, p_path text, p_width integer, p_height integer,
                                    p_caption text, p_visibility public.post_visibility) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(left(p_path, 37) = auth.uid()::text || '/', 'Foto inválida.');
  perform public.require(length(coalesce(p_caption, '')) <= 200, 'O texto pode ter até 200 caracteres.');
  perform public.require(coalesce(p_visibility, 'ALL') in ('ALL', 'FRIENDS'), 'Escolha todos ou só amigos.');
  perform public.require((select count(*) from public.stories where author_id = auth.uid() and created_at > now() - interval '24 hours') < 30,
    'Você já postou muitos stories hoje.');
  insert into public.stories (id, author_id, storage_path, width, height, caption, visibility)
  values (p_id, auth.uid(), p_path, p_width, p_height, nullif(trim(coalesce(p_caption, '')), ''), coalesce(p_visibility, 'ALL'));
  return p_id;
end $$;

-- Caminho de uma foto que ninguém mais usa (story expirado ou apagado e fora dos destaques).
create function public.orphan_story_path(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.stories where storage_path = p_path and expires_at > now())
     and not exists (select 1 from public.highlight_items where storage_path = p_path)
$$;

create function public.delete_story(p_story uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_path text;
begin
  delete from public.stories where id = p_story and author_id = auth.uid() returning storage_path into v_path;
  perform public.require(v_path is not null, 'Story não encontrado.');
  return case when public.orphan_story_path(v_path) then array[v_path] else '{}' end;
end $$;

-- Bolinhas do topo do feed: quem tem story ativo que eu posso ver.
create function public.stories_tray()
returns table (user_id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               latest_at timestamptz, has_unseen boolean, is_me boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, max(s.created_at),
         bool_or(not exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid())),
         u.id = auth.uid()
  from public.stories s
  join public.users u on u.id = s.author_id and u.is_active
  where s.expires_at > now() and public.can_view_profile(u.id) and public.sees(u.id, s.visibility)
  group by u.id
  order by (u.id = auth.uid()) desc,
           bool_or(not exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid())) desc,
           max(s.created_at) desc
  limit 50
$$;

create function public.user_stories(p_user uuid)
returns table (id uuid, storage_path text, width integer, height integer, caption text, created_at timestamptz,
               expires_at timestamptz, seen boolean, views integer)
language sql stable security definer set search_path = public as $$
  select s.id, s.storage_path, s.width, s.height, s.caption, s.created_at, s.expires_at,
         exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()),
         case when s.author_id = auth.uid() then (select count(*)::integer from public.story_views v where v.story_id = s.id) end
  from public.stories s
  where s.author_id = p_user and s.expires_at > now()
    and public.can_view_profile(p_user) and public.sees(p_user, s.visibility)
  order by s.created_at
$$;

create function public.mark_story_viewed(p_story uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.can_view_story(p_story) and not exists (select 1 from public.stories where id = p_story and author_id = auth.uid()) then
    insert into public.story_views (story_id, viewer_id) values (p_story, auth.uid()) on conflict do nothing;
  end if;
end $$;

-- Quem viu: só o autor.
create function public.story_viewers(p_story uuid)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, viewed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, v.viewed_at
  from public.story_views v
  join public.stories s on s.id = v.story_id and s.author_id = auth.uid()
  join public.users u on u.id = v.viewer_id and u.is_active
  where v.story_id = p_story
  order by v.viewed_at desc
$$;

-- Destaques: seguem quem pode ver o perfil.
create function public.user_highlights(p_user uuid)
returns table (id uuid, title text, cover_path text, items integer)
language sql stable security definer set search_path = public as $$
  select h.id, h.title,
         coalesce(h.cover_path, (select i.storage_path from public.highlight_items i where i.highlight_id = h.id order by i.added_at limit 1)),
         (select count(*)::integer from public.highlight_items i where i.highlight_id = h.id)
  from public.highlights h
  where h.owner_id = p_user and public.can_view_profile(p_user)
    and exists (select 1 from public.highlight_items i where i.highlight_id = h.id)
  order by h.created_at
$$;

create function public.highlight_detail(p_highlight uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.can_view_profile(h.owner_id) then jsonb_build_object(
    'id', h.id, 'title', h.title, 'owner_id', h.owner_id,
    'owner', jsonb_build_object('username', u.username, 'nickname', u.nickname, 'avatar_url', u.avatar_url, 'role', u.role),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'path', i.storage_path, 'width', i.width, 'height', i.height,
                                                           'caption', i.caption, 'added_at', i.added_at) order by i.added_at)
                       from public.highlight_items i where i.highlight_id = h.id), '[]'::jsonb)
  ) end
  from public.highlights h join public.users u on u.id = h.owner_id
  where h.id = p_highlight
$$;

-- Criar destaque e adicionar fotos: de stories meus (ativos) ou fotos enviadas direto (pasta h/).
create function public.save_highlight(p_highlight uuid, p_title text, p_story_ids uuid[], p_new_paths text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_highlight; v_path text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(trim(coalesce(p_title, ''))) between 1 and 30, 'Dê um título de até 30 caracteres.');
  if v_id is null then
    perform public.require((select count(*) from public.highlights where owner_id = auth.uid()) < 20, 'Você pode ter até 20 destaques.');
    insert into public.highlights (owner_id, title) values (auth.uid(), trim(p_title)) returning id into v_id;
  else
    update public.highlights set title = trim(p_title) where id = v_id and owner_id = auth.uid();
    perform public.require(found, 'Destaque não encontrado.');
  end if;
  insert into public.highlight_items (highlight_id, storage_path, width, height, caption)
  select v_id, s.storage_path, s.width, s.height, s.caption
  from public.stories s
  where s.id = any (coalesce(p_story_ids, '{}')) and s.author_id = auth.uid()
  on conflict do nothing;
  foreach v_path in array coalesce(p_new_paths, '{}') loop
    perform public.require(left(v_path, 39) = auth.uid()::text || '/h/', 'Foto inválida.');
    insert into public.highlight_items (highlight_id, storage_path) values (v_id, v_path) on conflict do nothing;
  end loop;
  perform public.require((select count(*) from public.highlight_items where highlight_id = v_id) <= 50, 'Um destaque pode ter até 50 fotos.');
  return v_id;
end $$;

create function public.set_highlight_cover(p_highlight uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.highlights h set cover_path = p_path
   where h.id = p_highlight and h.owner_id = auth.uid()
     and exists (select 1 from public.highlight_items i where i.highlight_id = h.id and i.storage_path = p_path);
  perform public.require(found, 'Escolha uma foto do próprio destaque.');
end $$;

create function public.remove_highlight_item(p_item uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_path text; v_highlight uuid;
begin
  delete from public.highlight_items i using public.highlights h
   where i.id = p_item and h.id = i.highlight_id and h.owner_id = auth.uid()
  returning i.storage_path, i.highlight_id into v_path, v_highlight;
  perform public.require(v_path is not null, 'Foto não encontrada.');
  update public.highlights set cover_path = null where id = v_highlight and cover_path = v_path;
  return case when public.orphan_story_path(v_path) then array[v_path] else '{}' end;
end $$;

create function public.delete_highlight(p_highlight uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_paths text[];
begin
  select coalesce(array_agg(i.storage_path), '{}') into v_paths
  from public.highlight_items i join public.highlights h on h.id = i.highlight_id
  where h.id = p_highlight and h.owner_id = auth.uid();
  delete from public.highlights where id = p_highlight and owner_id = auth.uid();
  perform public.require(found, 'Destaque não encontrado.');
  return coalesce((select array_agg(p) from unnest(v_paths) p where public.orphan_story_path(p)), '{}');
end $$;

-- Limpeza diária: stories vencidos saem; as fotos que não estão em destaque saem do Storage.
create function public.purge_expired_stories() returns text[]
language plpgsql security definer set search_path = public as $$
declare v_paths text[];
begin
  with gone as (
    delete from public.stories where expires_at <= now() returning storage_path
  )
  select coalesce(array_agg(g.storage_path), '{}') into v_paths from gone g
  where not exists (select 1 from public.highlight_items i where i.storage_path = g.storage_path);
  return v_paths;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stories', 'stories', false, 3145728, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy stories_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'stories' and public.is_active_user() and (storage.foldername(name))[1] = auth.uid()::text);
create policy stories_delete on storage.objects for delete to authenticated
  using (bucket_id = 'stories' and (storage.foldername(name))[1] = auth.uid()::text);
-- Ler a foto = poder ver o story ativo ou o destaque onde ela está.
create function public.can_view_story_file(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stories s where s.storage_path = p_path and public.can_view_story(s.id))
      or exists (select 1 from public.highlight_items i join public.highlights h on h.id = i.highlight_id
                 where i.storage_path = p_path and public.can_view_profile(h.owner_id))
$$;

create policy stories_select on storage.objects for select to authenticated
  using (bucket_id = 'stories' and (
    (storage.foldername(name))[1] = auth.uid()::text or public.can_view_story_file(name)
  ));

-- ---------------------------------------------------------------------------
-- 5. Perfil com privacidade
-- ---------------------------------------------------------------------------
create or replace function public.profile_details(p_username text) returns json
language sql stable security definer set search_path = public as $$
  select case when not public.is_active_user() then null else (
    select case when public.blocked_with(u.id) then null else json_build_object(
      'id', u.id, 'username', u.username, 'nickname', u.nickname,
      'avatar_url', u.avatar_url, 'role', u.role, 'group_name', g.name,
      'server_mod_access', u.server_mod_access and u.role <> 'WAITLIST',
      'limited', not public.can_view_profile(u.id),
      'birthday', case when (u.show_birthday and public.can_view_profile(u.id)) or u.id = auth.uid() then to_char(u.birth_date, 'DD/MM') end,
      'bio', case when public.can_view_profile(u.id) then u.bio end,
      'instagram', case when public.can_view_profile(u.id) then u.instagram end,
      'external_link', case when public.can_view_profile(u.id) then u.external_link end,
      'game_tag', u.game_tag,
      'status_text', case when u.status_expires_at > now() and public.can_view_profile(u.id) and public.sees(u.id, u.status_visibility) then u.status_text end,
      'status_expires_at', case when u.status_expires_at > now() and public.can_view_profile(u.id) and public.sees(u.id, u.status_visibility) then u.status_expires_at end,
      'availability', case when u.id = auth.uid() then u.availability::text else public.public_availability(u) end,
      'visits_total', u.profile_visits_total,
      'new_visits', case when u.id = auth.uid() then
        (select count(*) from public.profile_visits v where v.profile_id = u.id and v.visited_at > u.visits_seen_at) end,
      'posts_total', case when public.can_view_profile(u.id) then public.posts_count(u.id) else 0 end,
      'friends_total', case when public.sees(u.id, u.friends_list_visibility) then public.friends_count(u.id) end,
      'friendship', case when u.id = auth.uid() then 'me' else public.friendship_with(u.id) end,
      'friend_requests', case when u.id = auth.uid() then
        (select count(*) from public.friendships f where f.addressee_id = u.id and f.status = 'PENDING') end,
      'pending_testimonials', case when u.id = auth.uid() then
        (select count(*) from public.testimonials t where t.target_id = u.id and t.status = 'PENDING') end,
      'has_story', exists (select 1 from public.stories s where s.author_id = u.id and s.expires_at > now()
                           and public.can_view_profile(u.id) and public.sees(u.id, s.visibility)),
      'can_message', u.id <> auth.uid() and public.can_message(u.id),
      'allow_gifts', u.allow_gifts,
      'allow_testimonials', u.allow_testimonials
    ) end
    from public.users u
    left join public.blackjack_groups g on g.id = u.blackjack_group_id
    where lower(u.username) = lower(p_username) and u.is_active
  ) end
$$;

-- A grade do perfil respeita "perfil só para amigos".
create or replace function public.profile_posts(p_user uuid, p_before timestamptz default null, p_limit integer default 30)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.pinned_at desc nulls last, x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at, p.pinned_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where public.can_view_profile(p_user) and p.author_id = p_user
      and (p_before is null or (p.pinned_at is null and p.created_at < p_before))
      and public.sees(p.author_id, p.visibility)
    order by p.pinned_at desc nulls last, p.created_at desc
    limit least(coalesce(p_limit, 30), 60)
  ) x
$$;

create function public.set_privacy_settings(
  p_profile_audience public.audience, p_friends_list public.post_visibility, p_status public.post_visibility,
  p_messages_from public.audience, p_allow_gifts boolean, p_allow_testimonials boolean,
  p_show_online boolean, p_show_birthday boolean
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users set
    profile_audience = coalesce(p_profile_audience, profile_audience),
    friends_list_visibility = coalesce(p_friends_list, friends_list_visibility),
    status_visibility = coalesce(p_status, status_visibility),
    messages_from = coalesce(p_messages_from, messages_from),
    allow_gifts = coalesce(p_allow_gifts, allow_gifts),
    allow_testimonials = coalesce(p_allow_testimonials, allow_testimonials),
    show_online = coalesce(p_show_online, show_online),
    show_birthday = coalesce(p_show_birthday, show_birthday)
  where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- 6. Notificações (seção 6 do PDF)
-- ---------------------------------------------------------------------------
create type public.notification_type as enum
  ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT', 'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id),
  actor_id uuid not null references public.users (id),
  type public.notification_type not null,
  post_id uuid references public.posts (id) on delete cascade,
  preview varchar(140),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
-- Uma notificação não lida por pessoa, tipo e publicação: curtir de novo ou mandar outra
-- mensagem só atualiza a mesma, em vez de encher a lista.
create unique index notifications_unread_key on public.notifications
  (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null;
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

create function public.notify(p_user uuid, p_actor uuid, p_type public.notification_type, p_post uuid, p_preview text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  if exists (select 1 from public.users where id = p_user and (not is_active or p_type::text = any (muted_notifications))) then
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

create function public.trg_notify() returns trigger
language plpgsql security definer set search_path = public as $$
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
  elsif tg_table_name = 'chat_messages' and new.receiver_id is not null then
    perform public.notify(new.receiver_id, new.sender_id, 'MESSAGE', null, new.content);
  end if;
  return new;
end $$;

create trigger notify_friendships after insert or update on public.friendships for each row execute function public.trg_notify();
create trigger notify_post_likes after insert on public.post_likes for each row execute function public.trg_notify();
create trigger notify_post_comments after insert on public.post_comments for each row execute function public.trg_notify();
create trigger notify_post_tags after insert on public.post_tags for each row execute function public.trg_notify();
create trigger notify_user_gifts after insert on public.user_gifts for each row execute function public.trg_notify();
create trigger notify_testimonials after insert on public.testimonials for each row execute function public.trg_notify();
create trigger notify_chat after insert on public.chat_messages for each row execute function public.trg_notify();

create function public.my_notifications(p_limit integer default 50)
returns table (id uuid, type public.notification_type, post_id uuid, preview text, created_at timestamptz, read boolean,
               actor_username varchar, actor_nickname varchar, actor_avatar_url text, actor_role public.user_role)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.post_id, n.preview, n.created_at, n.read_at is not null,
         a.username, a.nickname, a.avatar_url, a.role
  from public.notifications n
  join public.users a on a.id = n.actor_id and a.is_active
  where n.user_id = auth.uid() and not public.blocked_with(a.id)
  order by n.created_at desc
  limit least(coalesce(p_limit, 50), 100)
$$;

create function public.unread_notifications() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.notifications where user_id = auth.uid() and read_at is null
$$;

-- Ao marcar como lidas, as lidas iguais e mais antigas saem (mantém a lista curta).
create function public.mark_notifications_read() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.notifications n
   where n.user_id = auth.uid() and n.read_at is not null
     and exists (select 1 from public.notifications u where u.user_id = n.user_id and u.read_at is null
                 and u.actor_id = n.actor_id and u.type = n.type and u.post_id is not distinct from n.post_id);
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
  delete from public.notifications where user_id = auth.uid() and created_at < now() - interval '60 days';
end $$;

create function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE')), '{}')
   where id = auth.uid();
end $$;

-- Abrir a conversa marca como lidas as notificações de mensagem daquela pessoa.
create function public.mark_chat_notifications_read(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.notifications
   where user_id = auth.uid() and actor_id = p_user and type = 'MESSAGE'
$$;

-- Perfil de quem está logado, agora com privacidade e notificações não lidas.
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
    'unread_notifications', (select count(*) from public.notifications n where n.user_id = u.id and n.read_at is null)
  )
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where u.id = auth.uid()
$$;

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
grant execute on function public.purge_old_posts(integer, integer) to service_role;
grant execute on function public.purge_expired_stories() to service_role;
