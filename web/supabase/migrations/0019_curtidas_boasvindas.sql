-- =============================================================================
-- 0019 — Curtir comentários do feed e bônus de boas-vindas (50 pontos)
-- Rodar DEPOIS da 0018. Pode rodar mais de uma vez.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Curtidas em comentários
-- ---------------------------------------------------------------------------
create table if not exists public.post_comment_likes (
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null references public.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
alter table public.post_comment_likes enable row level security;
revoke all on public.post_comment_likes from anon, authenticated;
grant all on public.post_comment_likes to service_role;

-- Curte ou descurta; devolve se ficou curtido. Quem vê a publicação pode curtir.
create or replace function public.toggle_comment_like(p_comment uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_post uuid; v_author uuid;
begin
  select post_id, author_id into v_post, v_author from public.post_comments where id = p_comment;
  perform public.require(v_post is not null and public.is_active_user() and public.can_view_post(v_post)
                         and not public.blocked_with(v_author), 'Comentário não encontrado.');
  delete from public.post_comment_likes where comment_id = p_comment and user_id = auth.uid();
  if found then
    return false;
  end if;
  insert into public.post_comment_likes (comment_id, user_id) values (p_comment, auth.uid());
  return true;
end $$;
revoke execute on function public.toggle_comment_like(uuid) from anon, public;
grant execute on function public.toggle_comment_like(uuid) to authenticated;

-- Avisa quem escreveu o comentário (uma notificação por pessoa e publicação, como as outras curtidas).
create or replace function public.trg_notify_comment_like() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_c public.post_comments;
begin
  select * into v_c from public.post_comments where id = new.comment_id;
  perform public.notify(v_c.author_id, new.user_id, 'COMMENT_LIKE', v_c.post_id, v_c.content);
  return new;
end $$;
revoke execute on function public.trg_notify_comment_like() from anon, authenticated, public;
drop trigger if exists notify_comment_likes on public.post_comment_likes;
create trigger notify_comment_likes after insert on public.post_comment_likes
  for each row execute function public.trg_notify_comment_like();

-- Comentários com curtidas (sem contar quem está bloqueado).
drop function if exists public.post_comments_list(uuid);
create function public.post_comments_list(p_post uuid)
returns table (id uuid, content text, created_at timestamptz, author_id uuid, username varchar, nickname varchar,
               avatar_url text, role public.user_role, can_delete boolean, likes integer, liked boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.content, c.created_at, u.id, u.username, u.nickname, u.avatar_url, u.role,
         c.author_id = auth.uid() or p.author_id = auth.uid(),
         (select count(*)::integer from public.post_comment_likes l join public.users lu on lu.id = l.user_id and lu.is_active
           where l.comment_id = c.id and not public.blocked_with(l.user_id)),
         exists (select 1 from public.post_comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
  from public.post_comments c
  join public.posts p on p.id = c.post_id
  join public.users u on u.id = c.author_id and u.is_active
  where c.post_id = p_post and public.can_view_post(p_post) and not public.blocked_with(c.author_id)
  order by c.created_at
  limit 300
$$;
revoke execute on function public.post_comments_list(uuid) from anon, public;
grant execute on function public.post_comments_list(uuid) to authenticated;

-- Dá para desligar o aviso de curtida em comentário em Configurações.
create or replace function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'COMMENT_LIKE', 'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE', 'CHAT_REPLY',
                                                     'CHAT_MENTION', 'GROUP_ADDED',
                                                     'OFFICIAL_EVENT_NEW', 'OFFICIAL_EVENT_CHANGED', 'OFFICIAL_EVENT_REMINDER')), '{}')
   where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- 2. Boas-vindas: 50 pontos uma única vez por pessoa
-- Ganha quem já está no app (membros, administração e Aliados) e, daqui para frente,
-- quem sair da Lista de Espera. A data gravada impede ganhar de novo, mesmo voltando
-- para a Lista de Espera e sendo aceito outra vez.
-- ---------------------------------------------------------------------------
alter table public.users add column if not exists welcome_bonus_at timestamptz;

create or replace function public.welcome_bonus_points() returns integer
language sql immutable as $$ select 50 $$;

create or replace function public.grant_welcome_bonus(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.users
     set checkin_points = checkin_points + public.welcome_bonus_points(), welcome_bonus_at = now()
   where id = p_user and welcome_bonus_at is null and is_active and role <> 'WAITLIST' and deleted_at is null;
  if not found then
    return false;
  end if;
  insert into public.notifications (user_id, actor_id, type, preview)
  values (p_user, null, 'WELCOME_BONUS',
          'Você ganhou ' || public.welcome_bonus_points() || ' pontos de boas-vindas! Use para mandar presentes na Social.');
  return true;
end $$;
revoke execute on function public.grant_welcome_bonus(uuid) from anon, authenticated, public;
grant execute on function public.grant_welcome_bonus(uuid) to service_role;

create or replace function public.trg_welcome_bonus() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.welcome_bonus_at is null and new.is_active and new.role <> 'WAITLIST' then
    perform public.grant_welcome_bonus(new.id);
  end if;
  return new;
end $$;
revoke execute on function public.trg_welcome_bonus() from anon, authenticated, public;
drop trigger if exists welcome_bonus on public.users;
create trigger welcome_bonus after insert or update of role, is_active on public.users
  for each row execute function public.trg_welcome_bonus();

-- Quem já está no app ganha agora.
do $$
declare v_id uuid;
begin
  for v_id in select id from public.users where welcome_bonus_at is null and is_active and role <> 'WAITLIST' loop
    perform public.grant_welcome_bonus(v_id);
  end loop;
end $$;
