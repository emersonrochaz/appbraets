-- Braets — esquema do banco (ESPECIFICACAO.md §3)
-- Rodar no SQL Editor do Supabase, na ordem dos arquivos 0001, 0002, 0003.
-- Toda regra de cargo é validada aqui (RLS + funções), não só na tela.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('LEADER', 'ADMIN', 'MODERATOR', 'ACTIVE_MEMBER', 'WAITLIST');
create type public.mod_tier as enum ('TIER_0', 'TIER_1', 'TIER_2', 'TIER_3');
create type public.event_status as enum ('OPEN', 'CLOSED');
create type public.cycle_period as enum ('MORNING_09H', 'NIGHT_21H');
create type public.article_section as enum ('SERVER_RULES', 'MOD_RULES', 'GAME_UPDATE');
create type public.case_status as enum ('ANALYZING', 'DECIDED', 'ESCALATED', 'ARCHIVED');
create type public.case_action as enum ('NONE', 'WARNING', 'MUTE', 'DELETE_MESSAGES', 'ESCALATED');
create type public.escalation_target as enum ('TIER_1', 'TIER_2', 'TIER_3', 'CM');

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.blackjack_groups (
  id uuid primary key default gen_random_uuid(),
  name varchar(50) not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index blackjack_groups_name_key on public.blackjack_groups (lower(name));

-- A senha fica em auth.users (hash do Supabase Auth); aqui ficam os dados do perfil.
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name varchar(100) not null,
  username varchar(50) not null check (username ~ '^[A-Za-z0-9_.]{3,50}$'),
  birth_date date not null,
  email varchar(255) not null,
  nickname varchar(50) not null,
  game_tag varchar(50) not null,
  avatar_url text,
  role public.user_role not null default 'WAITLIST',
  is_active boolean not null default true,
  deactivated_at timestamptz,
  deactivated_by uuid references public.users (id),
  gems_count integer not null default 0 check (gems_count >= 0),
  checkin_points integer not null default 0 check (checkin_points >= 0),
  last_checkin_at timestamptz,
  blackjack_group_id uuid references public.blackjack_groups (id) on delete set null,
  promoted_by uuid references public.users (id),
  promoted_at timestamptz,
  server_mod_access boolean not null default false,
  server_mod_tier public.mod_tier,
  server_mod_granted_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  constraint users_mod_tier_required check (not server_mod_access or server_mod_tier is not null),
  constraint users_waitlist_no_mod check (not (server_mod_access and role = 'WAITLIST'))
);
create unique index users_username_key on public.users (lower(username));
create unique index users_email_key on public.users (lower(email));
create unique index users_nickname_key on public.users (lower(nickname));
create unique index users_game_tag_key on public.users (lower(game_tag));
-- Existe só 1 Líder (RN14, CA-25).
create unique index users_one_leader on public.users ((true)) where role = 'LEADER';

alter table public.blackjack_groups
  add constraint blackjack_groups_created_by_fkey foreign key (created_by) references public.users (id) on delete set null;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title varchar(120) not null check (length(trim(title)) > 0),
  description text not null check (length(trim(description)) > 0),
  scheduled_at timestamptz not null,
  status public.event_status not null default 'OPEN',
  created_by uuid not null references public.users (id),
  created_at timestamptz not null default now()
);

create table public.event_attendances (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.users (id),
  confirmed_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table public.profile_visits (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.users (id),
  visitor_id uuid not null references public.users (id),
  visited_at timestamptz not null default now(),
  unique (profile_id, visitor_id)
);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references public.users (id),
  author_id uuid not null references public.users (id) default auth.uid(),
  content text not null check (length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.gifts_catalog (
  id uuid primary key default gen_random_uuid(),
  name varchar(60) not null,
  emoji varchar(8) not null default '🎁',
  cost_points integer not null check (cost_points >= 10)
);

create table public.user_gifts (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid not null references public.gifts_catalog (id),
  sender_id uuid not null references public.users (id),
  receiver_id uuid not null references public.users (id),
  sent_at timestamptz not null default now()
);

create table public.cycle_boxes (
  id uuid primary key default gen_random_uuid(),
  box_number integer not null check (box_number between 1 and 20),
  coord_x numeric(6, 2) not null check (coord_x between 0 and 100),
  coord_y numeric(6, 2) not null check (coord_y between 0 and 100),
  found_by uuid not null references public.users (id),
  cycle_period public.cycle_period not null,
  cycle_started_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (cycle_started_at, box_number)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.users (id) default auth.uid(),
  receiver_id uuid references public.users (id),
  content text not null check (length(trim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index chat_messages_room_idx on public.chat_messages (created_at) where receiver_id is null;
create index chat_messages_pair_idx on public.chat_messages (sender_id, receiver_id, created_at);

-- Moderação Servidor (RN18 a RN22)
create table public.server_mod_articles (
  id uuid primary key default gen_random_uuid(),
  slug varchar(80) not null unique,
  section public.article_section not null,
  title varchar(120) not null,
  game_version varchar(20),
  body_md text not null,
  sort_order integer not null default 0,
  updated_by uuid references public.users (id),
  updated_at timestamptz not null default now()
);

create table public.server_mod_article_revisions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.server_mod_articles (id) on delete cascade,
  title varchar(120) not null,
  body_md text not null,
  edited_by uuid references public.users (id),
  edited_at timestamptz not null default now()
);

create table public.server_mod_cases (
  id uuid primary key default gen_random_uuid(),
  opened_by uuid not null references public.users (id),
  opened_by_tier public.mod_tier not null,
  context text,
  offender_discord_id varchar(32),
  offender_nick varchar(64),
  conflict_of_interest boolean not null,
  ai_analysis jsonb,
  ai_model varchar(40),
  ai_error text,
  status public.case_status not null default 'ANALYZING',
  decision_action public.case_action,
  decision_mute_minutes integer check (decision_mute_minutes is null or decision_mute_minutes > 0),
  escalated_to public.escalation_target,
  followed_ai boolean,
  decision_note text,
  decided_by uuid references public.users (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index server_mod_cases_offender_idx on public.server_mod_cases (offender_discord_id);

create table public.server_mod_case_images (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.server_mod_cases (id),
  storage_path text not null,
  media_type varchar(20) not null check (media_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  expires_at timestamptz not null default (now() + interval '90 days'),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- No máximo 5 prints por caso (RN20).
create function public.enforce_case_image_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.server_mod_case_images where case_id = new.case_id) >= 5 then
    raise exception 'Cada caso aceita no máximo 5 prints.';
  end if;
  return new;
end $$;
create trigger server_mod_case_images_limit before insert on public.server_mod_case_images
for each row execute function public.enforce_case_image_limit();

-- ---------------------------------------------------------------------------
-- Funções auxiliares de permissão
-- ---------------------------------------------------------------------------
create function public.me_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.users where id = auth.uid() and is_active
$$;

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and is_active)
$$;

create function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() <> 'WAITLIST', false)
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() in ('LEADER', 'ADMIN', 'MODERATOR'), false)
$$;

create function public.is_leader() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() = 'LEADER', false)
$$;

create function public.has_mod_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and is_active and server_mod_access and role <> 'WAITLIST'
  )
$$;

create function public.require(cond boolean, msg text) returns void
language plpgsql as $$
begin
  if not coalesce(cond, false) then
    raise exception '%', msg using errcode = 'P0001';
  end if;
end $$;

-- Início do ciclo vigente do BOX: 09:00 e 21:00 em America/Sao_Paulo (RN13).
create function public.current_cycle_start() returns timestamptz
language sql stable as $$
  with t as (select (now() at time zone 'America/Sao_Paulo') as local_now)
  select case
    when local_now::time >= time '21:00' then (date_trunc('day', local_now) + interval '21 hours') at time zone 'America/Sao_Paulo'
    when local_now::time >= time '09:00' then (date_trunc('day', local_now) + interval '9 hours') at time zone 'America/Sao_Paulo'
    else (date_trunc('day', local_now) - interval '3 hours') at time zone 'America/Sao_Paulo'
  end
  from t
$$;

create function public.next_cycle_start() returns timestamptz
language sql stable as $$
  select public.current_cycle_start() + interval '12 hours'
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.blackjack_groups enable row level security;
alter table public.events enable row level security;
alter table public.event_attendances enable row level security;
alter table public.profile_visits enable row level security;
alter table public.testimonials enable row level security;
alter table public.gifts_catalog enable row level security;
alter table public.user_gifts enable row level security;
alter table public.cycle_boxes enable row level security;
alter table public.chat_messages enable row level security;
alter table public.server_mod_articles enable row level security;
alter table public.server_mod_article_revisions enable row level security;
alter table public.server_mod_cases enable row level security;
alter table public.server_mod_case_images enable row level security;

-- users: leitura só das colunas públicas; e-mail, nascimento, gemas e pontos
-- saem só pelas funções (my_profile, birthdays_this_month, admin_list_users).
revoke all on public.users from anon, authenticated;
grant select (id, username, nickname, avatar_url, role, is_active, blackjack_group_id, created_at)
  on public.users to authenticated;
create policy users_select on public.users for select to authenticated
  using (public.is_active_user() and is_active);

create policy groups_select on public.blackjack_groups for select to authenticated
  using (public.is_active_user());

create policy events_select on public.events for select to authenticated
  using (public.is_member());

create policy attendances_select on public.event_attendances for select to authenticated
  using (public.is_member());

create policy testimonials_select on public.testimonials for select to authenticated
  using (public.is_active_user());
create policy testimonials_insert on public.testimonials for insert to authenticated
  with check (
    public.is_active_user()
    and author_id = auth.uid()
    and target_id <> auth.uid()
    and exists (select 1 from public.users u where u.id = target_id and u.is_active)
  );
-- Só o dono do perfil que recebeu apaga (RN09).
create policy testimonials_delete on public.testimonials for delete to authenticated
  using (target_id = auth.uid() and public.is_active_user());

create policy gifts_catalog_select on public.gifts_catalog for select to authenticated using (true);

create policy user_gifts_select on public.user_gifts for select to authenticated
  using (public.is_active_user());

create policy cycle_boxes_select on public.cycle_boxes for select to authenticated
  using (public.is_member());

create policy chat_select on public.chat_messages for select to authenticated
  using (
    public.is_active_user()
    and (receiver_id is null or sender_id = auth.uid() or receiver_id = auth.uid())
  );
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (
    public.is_active_user()
    and sender_id = auth.uid()
    and (receiver_id is null or (receiver_id <> auth.uid()
      and exists (select 1 from public.users u where u.id = receiver_id and u.is_active)))
  );
-- Sem políticas de update/delete: ninguém apaga nem edita mensagem (RN16).

create policy articles_select on public.server_mod_articles for select to authenticated
  using (public.has_mod_access());
create policy article_revisions_select on public.server_mod_article_revisions for select to authenticated
  using (public.has_mod_access());
create policy cases_select on public.server_mod_cases for select to authenticated
  using (public.has_mod_access());
create policy case_images_select on public.server_mod_case_images for select to authenticated
  using (public.has_mod_access());

-- ---------------------------------------------------------------------------
-- Conta e perfil (RN00.4)
-- ---------------------------------------------------------------------------
create function public.my_profile() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', u.id, 'name', u.name, 'username', u.username, 'email', u.email,
    'birth_date', u.birth_date, 'nickname', u.nickname, 'game_tag', u.game_tag,
    'avatar_url', u.avatar_url, 'role', u.role, 'is_active', u.is_active,
    'deactivated_by_self', u.deactivated_by = u.id,
    'gems_count', u.gems_count, 'checkin_points', u.checkin_points,
    'last_checkin_at', u.last_checkin_at,
    'next_checkin_at', case when u.last_checkin_at is null then null else u.last_checkin_at + interval '2 hours' end,
    'blackjack_group_id', u.blackjack_group_id, 'group_name', g.name,
    'server_mod_access', u.server_mod_access and u.role <> 'WAITLIST',
    'server_mod_tier', u.server_mod_tier
  )
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where u.id = auth.uid()
$$;

create function public.deactivate_self() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(not public.is_leader(),
    'O Líder só desativa o próprio perfil depois de passar a liderança.');
  update public.users
     set is_active = false, deactivated_at = now(), deactivated_by = auth.uid()
   where id = auth.uid();
end $$;

create function public.reactivate_self() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.users
     set is_active = true, deactivated_at = null, deactivated_by = null
   where id = auth.uid();
end $$;

create function public.set_avatar(p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users set avatar_url = nullif(trim(p_url), '') where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- Módulo 1 — Início (RN01, RN02, RN03)
-- ---------------------------------------------------------------------------
create function public.set_gems(p_gems integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_member(), 'Essa área ainda não está liberada para você.');
  perform public.require(p_gems is not null and p_gems >= 0 and p_gems <= 10000000, 'Informe um número de gemas válido.');
  update public.users set gems_count = p_gems where id = auth.uid();
end $$;

create function public.home_stats() returns json
language sql stable security definer set search_path = public as $$
  select case when not public.is_member() then null else json_build_object(
    'active_members', (select count(*) from public.users where is_active and role <> 'WAITLIST'),
    'waitlist', (select count(*) from public.users where is_active and role = 'WAITLIST'),
    'boxes_found', (select count(*) from public.cycle_boxes where cycle_started_at = public.current_cycle_start()),
    'cycle_started_at', public.current_cycle_start(),
    'next_cycle_at', public.next_cycle_start()
  ) end
$$;

-- ---------------------------------------------------------------------------
-- Módulo 2 — Mural (RN04, RN05, RN06)
-- ---------------------------------------------------------------------------
create function public.create_event(p_title text, p_description text, p_scheduled_at timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require(public.is_staff(), 'Só a staff cria eventos.');
  perform public.require(length(trim(coalesce(p_title, ''))) > 0, 'Informe o título.');
  perform public.require(length(trim(coalesce(p_description, ''))) > 0, 'Informe a descrição e as regras.');
  perform public.require(p_scheduled_at is not null and p_scheduled_at > now(), 'Escolha uma data e hora no futuro.');
  insert into public.events (title, description, scheduled_at, created_by)
  values (trim(p_title), trim(p_description), p_scheduled_at, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.close_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.me_role() in ('LEADER', 'ADMIN'), 'Só o Líder e os Admins encerram eventos.');
  update public.events set status = 'CLOSED' where id = p_event;
end $$;

create function public.delete_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.me_role() in ('LEADER', 'ADMIN'), 'Só o Líder e os Admins removem eventos.');
  delete from public.events where id = p_event;
end $$;

create function public.attend_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_event public.events;
begin
  perform public.require(public.is_member(), 'Essa área ainda não está liberada para você.');
  select * into v_event from public.events where id = p_event;
  perform public.require(found, 'Evento não encontrado.');
  perform public.require(v_event.status = 'OPEN', 'Este evento foi encerrado.');
  perform public.require(v_event.scheduled_at > now(), 'Este evento já começou.');
  perform public.require((select gems_count from public.users where id = auth.uid()) >= 200,
    'Você precisa de pelo menos 200 gemas para confirmar presença.');
  insert into public.event_attendances (event_id, user_id) values (p_event, auth.uid())
  on conflict (event_id, user_id) do nothing;
end $$;

create function public.cancel_attendance(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_event public.events;
begin
  perform public.require(public.is_member(), 'Essa área ainda não está liberada para você.');
  select * into v_event from public.events where id = p_event;
  perform public.require(found, 'Evento não encontrado.');
  perform public.require(v_event.status = 'OPEN', 'Este evento foi encerrado.');
  perform public.require(now() < v_event.scheduled_at, 'O prazo para cancelar terminou na hora do evento.');
  delete from public.event_attendances where event_id = p_event and user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- Módulo 3 — Social (RN08, RN10, RN16, RN17)
-- ---------------------------------------------------------------------------
create function public.visit_profile(p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_user() or p_profile = auth.uid() then
    return;
  end if;
  insert into public.profile_visits (profile_id, visitor_id, visited_at)
  values (p_profile, auth.uid(), now())
  on conflict (profile_id, visitor_id) do update set visited_at = excluded.visited_at;
end $$;

create function public.profile_visitors(p_profile uuid)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, visited_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, v.visited_at
  from public.profile_visits v
  join public.users u on u.id = v.visitor_id and u.is_active
  where public.is_active_user() and v.profile_id = p_profile
  order by v.visited_at desc
  limit 10
$$;

create function public.profile_details(p_username text) returns json
language sql stable security definer set search_path = public as $$
  select case when not public.is_active_user() then null else (
    select json_build_object(
      'id', u.id, 'username', u.username, 'nickname', u.nickname,
      'avatar_url', u.avatar_url, 'role', u.role, 'group_name', g.name,
      'birthday', to_char(u.birth_date, 'DD/MM')
    )
    from public.users u
    left join public.blackjack_groups g on g.id = u.blackjack_group_id
    where lower(u.username) = lower(p_username) and u.is_active
  ) end
$$;

create function public.do_checkin() returns json
language plpgsql security definer set search_path = public as $$
declare v_user public.users;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select * into v_user from public.users where id = auth.uid() for update;
  perform public.require(v_user.last_checkin_at is null or v_user.last_checkin_at <= now() - interval '2 hours',
    'O próximo check-in ainda não foi liberado.');
  update public.users
     set checkin_points = checkin_points + 10, last_checkin_at = now()
   where id = auth.uid()
   returning * into v_user;
  return json_build_object('checkin_points', v_user.checkin_points,
                           'next_checkin_at', v_user.last_checkin_at + interval '2 hours');
end $$;

create function public.send_gift(p_receiver uuid, p_gift uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_cost integer; v_points integer;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_receiver <> auth.uid(), 'Escolha outra pessoa para receber o presente.');
  perform public.require(exists (select 1 from public.users where id = p_receiver and is_active), 'Perfil não encontrado.');
  select cost_points into v_cost from public.gifts_catalog where id = p_gift;
  perform public.require(v_cost is not null, 'Presente não encontrado.');
  update public.users set checkin_points = checkin_points - v_cost
   where id = auth.uid() and checkin_points >= v_cost
   returning checkin_points into v_points;
  perform public.require(v_points is not null, 'Você não tem pontos suficientes para esse presente.');
  insert into public.user_gifts (gift_id, sender_id, receiver_id) values (p_gift, auth.uid(), p_receiver);
  return v_points;
end $$;

create function public.birthdays_this_month()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, day integer, month integer)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role,
         extract(day from u.birth_date)::integer, extract(month from u.birth_date)::integer
  from public.users u
  where public.is_active_user() and u.is_active
    and extract(month from u.birth_date) = extract(month from (now() at time zone 'America/Sao_Paulo'))
  order by extract(day from u.birth_date), u.nickname
$$;

create function public.chat_conversations()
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
  where mine.rn = 1
  order by mine.created_at desc
$$;

-- ---------------------------------------------------------------------------
-- Módulo 4 — BOX (RN11, RN12, RN13)
-- ---------------------------------------------------------------------------
create function public.mark_box(p_box integer, p_x numeric, p_y numeric) returns void
language plpgsql security definer set search_path = public as $$
declare v_start timestamptz := public.current_cycle_start(); v_count integer;
begin
  perform public.require(public.is_member(), 'Essa área ainda não está liberada para você.');
  perform public.require(p_box between 1 and 20, 'Escolha um box de 1 a 20.');
  perform public.require(p_x between 0 and 100 and p_y between 0 and 100, 'Toque dentro do mapa.');
  -- Serializa marcações simultâneas para garantir o limite de 20 (CA-14).
  perform pg_advisory_xact_lock(hashtext('cycle_boxes'));
  select count(*) into v_count from public.cycle_boxes where cycle_started_at = v_start;
  perform public.require(v_count < 20, 'Os 20 boxes deste ciclo já foram encontrados.');
  perform public.require(not exists (select 1 from public.cycle_boxes where cycle_started_at = v_start and box_number = p_box),
    format('O box %s já foi marcado neste ciclo.', p_box));
  insert into public.cycle_boxes (box_number, coord_x, coord_y, found_by, cycle_period, cycle_started_at)
  values (p_box, round(p_x, 2), round(p_y, 2), auth.uid(),
          case when extract(hour from (v_start at time zone 'America/Sao_Paulo')) = 9
               then 'MORNING_09H'::public.cycle_period else 'NIGHT_21H'::public.cycle_period end,
          v_start);
end $$;

-- Virada: apaga as marcações de ciclos encerrados (chamada pelo pg_cron às 09:00 e 21:00).
create function public.purge_old_cycles() returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  delete from public.cycle_boxes where cycle_started_at < public.current_cycle_start();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Módulo 5 — Administração (RN14, RN15)
-- ---------------------------------------------------------------------------
create function public.admin_list_users(p_waitlist boolean)
returns table (id uuid, username varchar, nickname varchar, game_tag varchar, name varchar,
               role public.user_role, created_at timestamptz, blackjack_group_id uuid, group_name varchar,
               avatar_url text, server_mod_access boolean, server_mod_tier public.mod_tier)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.game_tag, u.name, u.role, u.created_at,
         u.blackjack_group_id, g.name, u.avatar_url, u.server_mod_access, u.server_mod_tier
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where public.is_staff() and u.is_active
    and ((p_waitlist and u.role = 'WAITLIST') or (not p_waitlist and u.role <> 'WAITLIST'))
  order by case u.role when 'LEADER' then 0 when 'ADMIN' then 1 when 'MODERATOR' then 2 else 3 end,
           u.created_at
$$;

create function public.promote_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder promove.');
  update public.users set role = 'ACTIVE_MEMBER', promoted_by = auth.uid(), promoted_at = now()
   where id = p_user and is_active and role = 'WAITLIST';
  perform public.require(found, 'Essa pessoa não está na Lista de Espera.');
end $$;

create function public.set_user_role(p_user uuid, p_role public.user_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder muda cargos.');
  perform public.require(p_role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN'), 'Escolha Membro, Moderador ou Admin.');
  perform public.require(p_user <> auth.uid(), 'Para deixar de ser Líder, passe a liderança.');
  update public.users set role = p_role
   where id = p_user and is_active and role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN');
  perform public.require(found, 'Só dá para mudar o cargo de quem já é membro.');
end $$;

create function public.demote_to_waitlist(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder rebaixa.');
  perform public.require(p_user <> auth.uid(), 'O Líder não pode se rebaixar.');
  update public.users
     set role = 'WAITLIST', server_mod_access = false, server_mod_tier = null, server_mod_granted_by = null
   where id = p_user and is_active and role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN');
  perform public.require(found, 'Essa pessoa não é membro.');
end $$;

create function public.deactivate_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder desativa o perfil de outra pessoa.');
  perform public.require(p_user <> auth.uid(), 'O Líder só desativa o próprio perfil depois de passar a liderança.');
  update public.users set is_active = false, deactivated_at = now(), deactivated_by = auth.uid()
   where id = p_user and is_active;
end $$;

create function public.transfer_leadership(p_user uuid, p_my_new_role public.user_role default 'ADMIN') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder passa a liderança.');
  perform public.require(p_user <> auth.uid(), 'Escolha outra pessoa.');
  perform public.require(p_my_new_role in ('ACTIVE_MEMBER', 'MODERATOR', 'ADMIN'), 'Escolha seu novo cargo.');
  perform public.require(exists (select 1 from public.users where id = p_user and is_active and role <> 'WAITLIST'),
    'A liderança só pode ir para um membro ativo.');
  -- Mesmo instante: as duas trocas na mesma transação; o índice único impede dois Líderes.
  update public.users set role = p_my_new_role where id = auth.uid();
  update public.users set role = 'LEADER' where id = p_user;
end $$;

create function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require(public.is_staff(), 'Só a staff cuida das equipes.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 1 and 50, 'Informe o nome da equipe.');
  insert into public.blackjack_groups (name, created_by) values (trim(p_name), auth.uid()) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Já existe uma equipe com esse nome.' using errcode = 'P0001';
end $$;

create function public.rename_group(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_staff(), 'Só a staff cuida das equipes.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 1 and 50, 'Informe o nome da equipe.');
  update public.blackjack_groups set name = trim(p_name) where id = p_group;
exception when unique_violation then
  raise exception 'Já existe uma equipe com esse nome.' using errcode = 'P0001';
end $$;

create function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_staff(), 'Só a staff cuida das equipes.');
  delete from public.blackjack_groups where id = p_group;
end $$;

create function public.set_user_group(p_user uuid, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_staff(), 'Só a staff muda a equipe de alguém.');
  update public.users set blackjack_group_id = p_group where id = p_user and is_active;
end $$;

-- ---------------------------------------------------------------------------
-- Módulo 6 — Moderação Servidor (RN18 a RN22)
-- ---------------------------------------------------------------------------
create function public.grant_mod_access(p_user uuid, p_tier public.mod_tier) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder dá acesso à Moderação Servidor.');
  perform public.require(p_tier is not null, 'Escolha o tier.');
  update public.users
     set server_mod_access = true, server_mod_tier = p_tier, server_mod_granted_by = auth.uid()
   where id = p_user and is_active and role <> 'WAITLIST';
  perform public.require(found, 'Quem está na Lista de Espera não recebe esse acesso.');
end $$;

create function public.revoke_mod_access(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_leader(), 'Só o Líder tira o acesso à Moderação Servidor.');
  update public.users
     set server_mod_access = false, server_mod_tier = null, server_mod_granted_by = null
   where id = p_user;
end $$;

create function public.update_article(p_article uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare v_old public.server_mod_articles;
begin
  perform public.require(public.has_mod_access(), 'Essa área não está liberada para você.');
  perform public.require(length(trim(coalesce(p_title, ''))) > 0, 'Informe o título.');
  perform public.require(length(trim(coalesce(p_body, ''))) > 0, 'O texto não pode ficar vazio.');
  select * into v_old from public.server_mod_articles where id = p_article for update;
  perform public.require(found, 'Página não encontrada.');
  insert into public.server_mod_article_revisions (article_id, title, body_md, edited_by, edited_at)
  values (v_old.id, v_old.title, v_old.body_md, v_old.updated_by, v_old.updated_at);
  update public.server_mod_articles
     set title = trim(p_title), body_md = p_body, updated_by = auth.uid(), updated_at = now()
   where id = p_article;
end $$;

create function public.restore_article_revision(p_revision uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_rev public.server_mod_article_revisions;
begin
  perform public.require(public.has_mod_access(), 'Essa área não está liberada para você.');
  select * into v_rev from public.server_mod_article_revisions where id = p_revision;
  perform public.require(found, 'Versão não encontrada.');
  perform public.update_article(v_rev.article_id, v_rev.title, v_rev.body_md);
end $$;

-- Limite de cada tier (RN21). Retorna o máximo de minutos de mute; null = sem limite no app.
create function public.tier_mute_limit(p_tier public.mod_tier) returns integer
language sql immutable as $$
  select case p_tier when 'TIER_0' then 180 when 'TIER_1' then 720 else null end
$$;

create function public.decide_case(
  p_case uuid, p_action public.case_action, p_mute_minutes integer,
  p_escalated_to public.escalation_target, p_followed_ai boolean, p_note text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_tier public.mod_tier; v_case public.server_mod_cases; v_limit integer;
begin
  perform public.require(public.has_mod_access(), 'Essa área não está liberada para você.');
  select server_mod_tier into v_tier from public.users where id = auth.uid();
  select * into v_case from public.server_mod_cases where id = p_case for update;
  perform public.require(found, 'Caso não encontrado.');
  perform public.require(v_case.status <> 'ARCHIVED', 'Este caso está arquivado.');
  perform public.require(p_action is not null, 'Escolha a decisão.');
  if v_case.conflict_of_interest and v_case.opened_by = auth.uid() then
    perform public.require(p_action = 'ESCALATED', 'Este caso envolve você. Registre como escalado.');
  end if;
  if p_action = 'MUTE' then
    perform public.require(p_mute_minutes is not null and p_mute_minutes > 0, 'Informe a duração do mute.');
    v_limit := public.tier_mute_limit(v_tier);
    perform public.require(v_limit is null or p_mute_minutes <= v_limit,
      format('Seu limite é mute de até %s h. Registre como escalado.', v_limit / 60));
  end if;
  if p_action = 'ESCALATED' then
    perform public.require(p_escalated_to is not null, 'Escolha para quem o caso foi escalado.');
  end if;
  update public.server_mod_cases
     set decision_action = p_action,
         decision_mute_minutes = case when p_action = 'MUTE' then p_mute_minutes end,
         escalated_to = case when p_action = 'ESCALATED' then p_escalated_to end,
         followed_ai = p_followed_ai,
         decision_note = nullif(trim(coalesce(p_note, '')), ''),
         decided_by = auth.uid(), decided_at = now(),
         status = case when p_action = 'ESCALATED' then 'ESCALATED'::public.case_status else 'DECIDED'::public.case_status end
   where id = p_case;
end $$;

create function public.archive_case(p_case uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_mod_access(), 'Essa área não está liberada para você.');
  update public.server_mod_cases set status = 'ARCHIVED' where id = p_case;
end $$;

-- ---------------------------------------------------------------------------
-- Armazenamento (Supabase Storage)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('mod-evidence', 'mod-evidence', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('mod-articles', 'mod-articles', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Prints: só quem tem acesso envia (na própria pasta) e lê (RN18, RN22).
create policy mod_evidence_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mod-evidence' and public.has_mod_access()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy mod_evidence_select on storage.objects for select to authenticated
  using (bucket_id = 'mod-evidence' and public.has_mod_access());

create policy mod_articles_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mod-articles' and public.has_mod_access());
create policy mod_articles_select on storage.objects for select to authenticated
  using (bucket_id = 'mod-articles' and public.has_mod_access());

-- ---------------------------------------------------------------------------
-- Tempo real (chat, BOX, Mural)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.chat_messages, public.cycle_boxes,
  public.events, public.event_attendances;

-- ---------------------------------------------------------------------------
-- Permissões das funções: nada para visitantes sem login
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.purge_old_cycles() from authenticated;
