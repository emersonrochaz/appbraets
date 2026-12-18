-- =============================================================================
-- 0007 — Bræts Social, Fase 2a
-- Amizades, publicações (foto única ou carrossel), curtidas, comentários,
-- marcações, Feed da Família e limpeza automática das fotos antigas.
-- Pode rodar uma vez só. Não apaga dados.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Amizades (RF-05)
-- ---------------------------------------------------------------------------
create type public.friendship_status as enum ('PENDING', 'ACCEPTED');

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users (id),
  addressee_id uuid not null references public.users (id),
  status public.friendship_status not null default 'PENDING',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester_id <> addressee_id)
);
-- Um registro só por par, seja quem for que pediu.
create unique index friendships_pair_key on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id, status);
create index friendships_requester_idx on public.friendships (requester_id, status);
alter table public.friendships enable row level security;
-- Leitura só pelas funções abaixo.
revoke all on public.friendships from anon, authenticated;

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'ACCEPTED'
      and least(f.requester_id, f.addressee_id) = least(a, b)
      and greatest(f.requester_id, f.addressee_id) = greatest(a, b)
  )
$$;

-- none | friends | sent | received (do ponto de vista de quem está logado)
create function public.friendship_with(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when f.status = 'ACCEPTED' then 'friends'
      when f.requester_id = auth.uid() then 'sent'
      else 'received' end
    from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(auth.uid(), p_user)
      and greatest(f.requester_id, f.addressee_id) = greatest(auth.uid(), p_user)
  ), 'none')
$$;

create function public.send_friend_request(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_existing public.friendships;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_user <> auth.uid(), 'Escolha outra pessoa.');
  perform public.require(exists (select 1 from public.users where id = p_user and is_active), 'Perfil não encontrado.');
  select * into v_existing from public.friendships
   where least(requester_id, addressee_id) = least(auth.uid(), p_user)
     and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user)
   for update;
  if found then
    if v_existing.status = 'ACCEPTED' then
      return 'friends';
    end if;
    -- A outra pessoa já tinha pedido: aceitar.
    if v_existing.addressee_id = auth.uid() then
      update public.friendships set status = 'ACCEPTED', accepted_at = now() where id = v_existing.id;
      return 'friends';
    end if;
    return 'sent';
  end if;
  -- Proteção contra spam: até 30 pedidos pendentes enviados.
  perform public.require((select count(*) from public.friendships where requester_id = auth.uid() and status = 'PENDING') < 30,
    'Você tem muitos pedidos de amizade esperando resposta. Espere algumas respostas antes de mandar mais.');
  insert into public.friendships (requester_id, addressee_id) values (auth.uid(), p_user);
  return 'sent';
end $$;

create function public.respond_friend_request(p_user uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  if p_accept then
    update public.friendships set status = 'ACCEPTED', accepted_at = now()
     where requester_id = p_user and addressee_id = auth.uid() and status = 'PENDING';
  else
    delete from public.friendships
     where requester_id = p_user and addressee_id = auth.uid() and status = 'PENDING';
  end if;
  perform public.require(found, 'Pedido de amizade não encontrado.');
end $$;

-- Cancelar o pedido enviado ou desfazer a amizade.
create function public.remove_friend(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  delete from public.friendships
   where least(requester_id, addressee_id) = least(auth.uid(), p_user)
     and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user)
     and (status = 'ACCEPTED' or requester_id = auth.uid());
end $$;

-- Amigos de alguém, do mais recente ao mais antigo (data de confirmação), com busca e páginas.
create function public.friends_of(p_user uuid, p_search text default null, p_limit integer default 30, p_offset integer default 0)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               availability text, accepted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role,
         public.public_availability(u), f.accepted_at
  from public.friendships f
  join public.users u on u.id = case when f.requester_id = p_user then f.addressee_id else f.requester_id end
  where public.is_active_user() and u.is_active and f.status = 'ACCEPTED'
    and (f.requester_id = p_user or f.addressee_id = p_user)
    and (p_search is null or trim(p_search) = ''
         or u.nickname ilike '%' || trim(p_search) || '%' or u.username ilike '%' || trim(p_search) || '%')
  order by f.accepted_at desc
  limit least(coalesce(p_limit, 30), 100) offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Pedidos que eu recebi e que eu mandei.
create function public.my_friend_requests()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role,
               incoming boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, f.addressee_id = auth.uid(), f.created_at
  from public.friendships f
  join public.users u on u.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where public.is_active_user() and u.is_active and f.status = 'PENDING'
    and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
  order by f.created_at desc
$$;

create function public.friends_count(p_user uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.friendships f
  join public.users u on u.id = case when f.requester_id = p_user then f.addressee_id else f.requester_id end
  where f.status = 'ACCEPTED' and u.is_active and (f.requester_id = p_user or f.addressee_id = p_user)
$$;

-- ---------------------------------------------------------------------------
-- 2. Publicações (RF-06)
-- ---------------------------------------------------------------------------
create type public.post_visibility as enum ('ALL', 'FRIENDS', 'ME');

create table public.posts (
  id uuid primary key,
  author_id uuid not null references public.users (id) default auth.uid(),
  caption varchar(1000),
  visibility public.post_visibility not null default 'ALL',
  pinned_at timestamptz,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index posts_feed_idx on public.posts (created_at desc);
create index posts_author_idx on public.posts (author_id, created_at desc);

create table public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  storage_path text not null unique,
  position smallint not null check (position between 0 and 9),
  width integer,
  height integer,
  unique (post_id, position)
);

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.users (id) default auth.uid(),
  content varchar(500) not null check (length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

create table public.post_tags (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.users (id),
  primary key (post_id, user_id)
);

alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_tags enable row level security;
-- Tudo passa pelas funções abaixo, que conferem quem pode ver cada publicação.
revoke all on public.posts, public.post_media, public.post_likes, public.post_comments, public.post_tags from anon, authenticated;

-- Quem pode ver a publicação: o autor; todos (ALL); só amigos (FRIENDS).
create function public.can_view_post(p_post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where p.id = p_post and public.is_active_user()
      and (p.author_id = auth.uid()
           or p.visibility = 'ALL'
           or (p.visibility = 'FRIENDS' and public.are_friends(p.author_id, auth.uid())))
  )
$$;

-- Criar: o app sobe as fotos em posts/{meu-id}/{id-da-publicação}/ e depois chama esta função.
create function public.create_post(p_id uuid, p_caption text, p_visibility public.post_visibility, p_media jsonb, p_tags uuid[])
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
  -- Proteção contra spam: até 20 publicações por dia.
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
   where u.id = any (coalesce(p_tags, '{}')) and u.is_active and u.id <> auth.uid();
  return p_id;
exception when unique_violation then
  raise exception 'Essa publicação já foi enviada.' using errcode = 'P0001';
end $$;

create function public.edit_post_caption(p_post uuid, p_caption text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(length(coalesce(p_caption, '')) <= 1000, 'A legenda pode ter até 1000 caracteres.');
  update public.posts set caption = nullif(trim(coalesce(p_caption, '')), ''), edited_at = now()
   where id = p_post and author_id = auth.uid() and public.is_active_user();
  perform public.require(found, 'Publicação não encontrada.');
end $$;

create function public.set_post_visibility(p_post uuid, p_visibility public.post_visibility) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.posts set visibility = p_visibility
   where id = p_post and author_id = auth.uid() and public.is_active_user();
  perform public.require(found, 'Publicação não encontrada.');
end $$;

-- Fixar até 3 no perfil.
create function public.pin_post(p_post uuid, p_pin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  if p_pin then
    perform public.require((select count(*) from public.posts where author_id = auth.uid() and pinned_at is not null and id <> p_post) < 3,
      'Você já fixou 3 publicações. Desafixe uma antes.');
  end if;
  update public.posts set pinned_at = case when p_pin then now() end
   where id = p_post and author_id = auth.uid();
  perform public.require(found, 'Publicação não encontrada.');
end $$;

-- Excluir: devolve os caminhos das fotos para o app apagar do Storage.
create function public.delete_post(p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_paths text[];
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select array_agg(m.storage_path) into v_paths from public.post_media m
   join public.posts p on p.id = m.post_id
   where p.id = p_post and p.author_id = auth.uid();
  delete from public.posts where id = p_post and author_id = auth.uid();
  perform public.require(found, 'Publicação não encontrada.');
  return coalesce(v_paths, '{}');
end $$;

create function public.toggle_like(p_post uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.can_view_post(p_post), 'Publicação não encontrada.');
  delete from public.post_likes where post_id = p_post and user_id = auth.uid();
  if found then
    return false;
  end if;
  insert into public.post_likes (post_id, user_id) values (p_post, auth.uid());
  return true;
end $$;

create function public.add_comment(p_post uuid, p_content text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require(public.can_view_post(p_post), 'Publicação não encontrada.');
  perform public.require(length(trim(coalesce(p_content, ''))) between 1 and 500, 'O comentário precisa ter de 1 a 500 caracteres.');
  perform public.require((select count(*) from public.post_comments where author_id = auth.uid() and created_at > now() - interval '1 minute') < 10,
    'Calma! Espere um pouco antes de comentar de novo.');
  insert into public.post_comments (post_id, author_id, content) values (p_post, auth.uid(), trim(p_content))
  returning id into v_id;
  return v_id;
end $$;

-- Apaga quem escreveu ou o dono da publicação.
create function public.delete_comment(p_comment uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.post_comments c
   using public.posts p
   where c.id = p_comment and p.id = c.post_id
     and (c.author_id = auth.uid() or p.author_id = auth.uid())
     and public.is_active_user();
  perform public.require(found, 'Comentário não encontrado.');
end $$;

-- Uma publicação montada para a tela (autor, fotos, curtidas, comentários, marcações).
create function public.post_json(p public.posts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'caption', p.caption, 'visibility', p.visibility, 'created_at', p.created_at,
    'edited_at', p.edited_at, 'pinned', p.pinned_at is not null,
    'author', jsonb_build_object('id', a.id, 'username', a.username, 'nickname', a.nickname,
                                 'avatar_url', a.avatar_url, 'role', a.role),
    'media', coalesce((select jsonb_agg(jsonb_build_object('path', m.storage_path, 'width', m.width, 'height', m.height) order by m.position)
                       from public.post_media m where m.post_id = p.id), '[]'::jsonb),
    'likes', (select count(*) from public.post_likes l join public.users lu on lu.id = l.user_id and lu.is_active where l.post_id = p.id),
    'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'comments', (select count(*) from public.post_comments c join public.users cu on cu.id = c.author_id and cu.is_active where c.post_id = p.id),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('username', tu.username, 'nickname', tu.nickname) order by tu.nickname)
                      from public.post_tags t join public.users tu on tu.id = t.user_id and tu.is_active where t.post_id = p.id), '[]'::jsonb)
  )
  from public.users a where a.id = p.author_id
$$;

-- Feed da Família: publicações de todos (ou só de amigos), da mais nova para a mais antiga.
create function public.feed(p_scope text default 'ALL', p_before timestamptz default null, p_limit integer default 10)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at, p.pinned_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where public.is_active_user()
      and (p_before is null or p.created_at < p_before)
      and (p.author_id = auth.uid() or p.visibility = 'ALL'
           or (p.visibility = 'FRIENDS' and public.are_friends(p.author_id, auth.uid())))
      and (p_scope <> 'FRIENDS' or p.author_id = auth.uid() or public.are_friends(p.author_id, auth.uid()))
    order by p.created_at desc
    limit least(coalesce(p_limit, 10), 30)
  ) x
$$;

-- Grade do perfil: fixadas primeiro.
create function public.profile_posts(p_user uuid, p_before timestamptz default null, p_limit integer default 30)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.pinned_at desc nulls last, x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at, p.pinned_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where public.is_active_user() and p.author_id = p_user
      and (p_before is null or (p.pinned_at is null and p.created_at < p_before))
      and (p.author_id = auth.uid() or p.visibility = 'ALL'
           or (p.visibility = 'FRIENDS' and public.are_friends(p.author_id, auth.uid())))
    order by p.pinned_at desc nulls last, p.created_at desc
    limit least(coalesce(p_limit, 30), 60)
  ) x
$$;

create function public.get_post(p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.can_view_post(p_post) then
    (select public.post_json(p) from public.posts p where p.id = p_post) end
$$;

create function public.post_comments_list(p_post uuid)
returns table (id uuid, content text, created_at timestamptz, author_id uuid, username varchar, nickname varchar,
               avatar_url text, role public.user_role, can_delete boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.content, c.created_at, u.id, u.username, u.nickname, u.avatar_url, u.role,
         c.author_id = auth.uid() or p.author_id = auth.uid()
  from public.post_comments c
  join public.posts p on p.id = c.post_id
  join public.users u on u.id = c.author_id and u.is_active
  where c.post_id = p_post and public.can_view_post(p_post)
  order by c.created_at
  limit 300
$$;

create function public.posts_count(p_user uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.posts p
  where p.author_id = p_user
    and (p.author_id = auth.uid() or p.visibility = 'ALL'
         or (p.visibility = 'FRIENDS' and public.are_friends(p.author_id, auth.uid())))
$$;

-- Membros para marcar e para a busca da Social.
create function public.search_members(p_search text default null, p_limit integer default 50)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, availability text)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, public.public_availability(u)
  from public.users u
  where public.is_active_user() and u.is_active
    and (p_search is null or trim(p_search) = ''
         or u.nickname ilike '%' || trim(p_search) || '%' or u.username ilike '%' || trim(p_search) || '%')
  order by u.nickname
  limit least(coalesce(p_limit, 50), 200)
$$;

-- ---------------------------------------------------------------------------
-- 3. Perfil: contadores de verdade
-- ---------------------------------------------------------------------------
create or replace function public.profile_details(p_username text) returns json
language sql stable security definer set search_path = public as $$
  select case when not public.is_active_user() then null else (
    select json_build_object(
      'id', u.id, 'username', u.username, 'nickname', u.nickname,
      'avatar_url', u.avatar_url, 'role', u.role, 'group_name', g.name,
      'server_mod_access', u.server_mod_access and u.role <> 'WAITLIST',
      'birthday', case when u.show_birthday or u.id = auth.uid() then to_char(u.birth_date, 'DD/MM') end,
      'bio', u.bio, 'instagram', u.instagram, 'external_link', u.external_link, 'game_tag', u.game_tag,
      'status_text', case when u.status_expires_at > now() then u.status_text end,
      'status_expires_at', case when u.status_expires_at > now() then u.status_expires_at end,
      'availability', case when u.id = auth.uid() then u.availability::text else public.public_availability(u) end,
      'visits_total', u.profile_visits_total,
      'new_visits', case when u.id = auth.uid() then
        (select count(*) from public.profile_visits v where v.profile_id = u.id and v.visited_at > u.visits_seen_at) end,
      'posts_total', public.posts_count(u.id),
      'friends_total', public.friends_count(u.id),
      'friendship', case when u.id = auth.uid() then 'me' else public.friendship_with(u.id) end,
      'friend_requests', case when u.id = auth.uid() then
        (select count(*) from public.friendships f where f.addressee_id = u.id and f.status = 'PENDING') end,
      'pending_testimonials', case when u.id = auth.uid() then
        (select count(*) from public.testimonials t where t.target_id = u.id and t.status = 'PENDING') end
    )
    from public.users u
    left join public.blackjack_groups g on g.id = u.blackjack_group_id
    where lower(u.username) = lower(p_username) and u.is_active
  ) end
$$;

-- ---------------------------------------------------------------------------
-- 4. Denúncias de publicações e comentários
-- ---------------------------------------------------------------------------
create or replace function public.report_content(p_type public.report_target, p_target uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_snapshot text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(trim(coalesce(p_reason, ''))) between 3 and 500, 'Conte em poucas palavras o que aconteceu.');
  if p_type = 'USER' then
    select id, nickname || ' (@' || username || ')' into v_user, v_snapshot from public.users where id = p_target;
  elsif p_type = 'TESTIMONIAL' then
    select author_id, content into v_user, v_snapshot from public.testimonials
     where id = p_target and (status = 'APPROVED' or target_id = auth.uid());
  elsif p_type = 'POST' then
    select author_id, coalesce(caption, '(publicação sem legenda)') into v_user, v_snapshot from public.posts
     where id = p_target and public.can_view_post(p_target);
  elsif p_type = 'COMMENT' then
    select c.author_id, c.content into v_user, v_snapshot from public.post_comments c
     where c.id = p_target and public.can_view_post(c.post_id);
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
         case r.target_type
           when 'TESTIMONIAL' then exists (select 1 from public.testimonials t where t.id = r.target_id)
           when 'USER' then exists (select 1 from public.users u where u.id = r.target_id and u.is_active)
           when 'POST' then exists (select 1 from public.posts p where p.id = r.target_id)
           when 'COMMENT' then exists (select 1 from public.post_comments c where c.id = r.target_id)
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

-- Resolver removendo o conteúdo. Para publicação, devolve as fotos para o app apagar do Storage.
drop function public.resolve_report(uuid, public.report_status, text, boolean);
create function public.resolve_report(p_id uuid, p_status public.report_status, p_note text, p_remove_content boolean)
returns text[]
language plpgsql security definer set search_path = public as $$
declare v_report public.reports; v_paths text[] := '{}';
begin
  perform public.require(public.is_report_reviewer(), 'Só o Líder, os Admins e o Moderador SC analisam denúncias.');
  perform public.require(p_status in ('RESOLVED', 'DISMISSED'), 'Escolha como encerrar a denúncia.');
  select * into v_report from public.reports where id = p_id for update;
  perform public.require(found, 'Denúncia não encontrada.');
  if p_remove_content then
    if v_report.target_type = 'TESTIMONIAL' then
      delete from public.testimonials where id = v_report.target_id;
    elsif v_report.target_type = 'COMMENT' then
      delete from public.post_comments where id = v_report.target_id;
    elsif v_report.target_type = 'POST' then
      select coalesce(array_agg(storage_path), '{}') into v_paths from public.post_media where post_id = v_report.target_id;
      delete from public.posts where id = v_report.target_id;
    end if;
  end if;
  update public.reports
     set status = p_status, resolution_note = nullif(trim(coalesce(p_note, '')), ''),
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = v_report.target_type and target_id = v_report.target_id and status = 'OPEN';
  return v_paths;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Limpeza automática do armazenamento
-- Quem passa de 30 publicações: as que passarem das 30 mais recentes e tiverem
-- mais de 30 dias são apagadas (as fixadas ficam). Roda uma vez por dia pelo
-- cron da Vercel (/api/cron/limpar-prints), que também apaga as fotos do Storage.
-- ---------------------------------------------------------------------------
create function public.purge_old_posts(p_keep integer default 30, p_days integer default 30) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_paths text[];
begin
  select array_agg(id) into v_ids from (
    select p.id, row_number() over (partition by p.author_id order by p.created_at desc) as rn, p.created_at, p.pinned_at
    from public.posts p
  ) x
  where x.rn > p_keep and x.pinned_at is null and x.created_at < now() - make_interval(days => p_days);
  if v_ids is null then
    return '{}';
  end if;
  select coalesce(array_agg(storage_path), '{}') into v_paths from public.post_media where post_id = any (v_ids);
  delete from public.posts where id = any (v_ids);
  return v_paths;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Storage: fotos das publicações (bucket privado, links assinados)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posts', 'posts', false, 3145728, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy posts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and public.is_active_user() and (storage.foldername(name))[1] = auth.uid()::text);
create policy posts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and (storage.foldername(name))[1] = auth.uid()::text);
-- Ler a foto = poder ver a publicação (a pasta do meio é o id da publicação).
create policy posts_select on storage.objects for select to authenticated
  using (bucket_id = 'posts' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or case when (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
            then public.can_view_post(((storage.foldername(name))[2])::uuid) else false end
  ));

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.purge_old_cycles() from authenticated;
revoke execute on function public.purge_old_posts(integer, integer) from authenticated;
revoke execute on function public.public_availability(public.users) from authenticated;
-- A limpeza diária roda pelo servidor do app, com a chave secreta.
grant execute on function public.purge_old_posts(integer, integer) to service_role;
