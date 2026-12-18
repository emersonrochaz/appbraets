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
-- Conteúdo inicial da Consulta (RN19), vindo do documento "Sunday City — Central do Moderador".
-- As imagens do anúncio da 1.15 não vêm junto: dá para enviá-las em Editar, na própria página.

insert into public.gifts_catalog (name, emoji, cost_points) values
  ('Pirulito', '🍭', 10),
  ('Sorvete', '🍦', 10),
  ('Rosa', '🌹', 20),
  ('Peixe dourado', '🐟', 30),
  ('Troféu', '🏆', 50),
  ('Coroa', '👑', 100);

insert into public.server_mod_articles (slug, section, title, game_version, body_md, sort_order) values
  ('regras-do-servidor', 'SERVER_RULES', 'Regras do servidor', null, $md$**SUNDAY CITY — REGRAS DA COMUNIDADE**

*A cidade é grande, os moradores são muitos e cada um tem sua própria ideia do que é “manter a paz”. Por isso a Staff do Sunday City está aqui para lembrar as regras. Siga-as, e só vamos nos encontrar em circunstâncias agradáveis.*

Estas regras valem para todos os membros do servidor oficial do Sunday City no Discord, incluindo canais de texto, threads, posts de fórum, reações, nomes de usuário, apelidos, avatares, perfis do servidor, mídias compartilhadas e outras interações relacionadas ao servidor.

Tradução para o português do texto oficial, que está em inglês no Discord do Sunday City (copiado em 17/12/2026). Em caso de dúvida, vale o original.

## 1. Respeite os outros moradores

**1.1.** São proibidos insultos, ataques pessoais, humilhação, bullying, assédio, ameaças e comportamento discriminatório.

**1.2.** É proibido perseguir alguém repetidamente, incentivar outros a assediá-lo, fazer menções indesejadas, intimidar ou seguir deliberadamente um usuário pelos canais para provocá-lo ou incomodá-lo.

**1.3.** Discurso de ódio ou discriminação por raça, nacionalidade, religião, gênero, orientação sexual ou outras características pessoais são estritamente proibidos.

**1.4.** É proibido provocar discussões de propósito, trollar ou continuar um conflito depois que um moderador mandou parar.

**1.5.** Palavrões, linguagem vulgar e tentativas de disfarçar expressões ofensivas não são permitidos.

## 2. Mantenha os canais organizados

**2.1.** Respeite o propósito de cada canal, o idioma exigido e as instruções fixadas.

**2.2.** São proibidos spam, flood, excesso de CAPS LOCK, mensagens repetidas, spam de emojis ou reações e uso disruptivo de GIFs, figurinhas ou mídias.

**2.3.** É proibido divulgar outros servidores do Discord, redes sociais, canais, produtos ou serviços sem permissão da staff.

**2.4.** Evite reações e emojis ofensivos. O uso pode levar à perda temporária ou permanente da permissão de adicionar reações. Exemplos (entre outros): 🖕 💩 🍑 🍆

**2.5.** Discussões políticas, religiosas e outros temas muito polêmicos que possam gerar conflito sério devem ser evitados. A staff pode encerrar discussões que atrapalhem.

## 3. Proteja a privacidade e a segurança

**3.1.** Golpes, phishing, links maliciosos, roubo de contas e outras atividades fraudulentas são estritamente proibidos.

**3.2.** É proibido compartilhar, ameaçar compartilhar ou tentar obter informações privadas de outra pessoa sem permissão.

**3.3.** São proibidos se passar por outra pessoa, sorteios falsos, anúncios falsos da staff e tentativas de enganar outros membros.

**3.4.** É proibido incentivar ou organizar assédio por mensagens privadas, outros servidores ou plataformas externas.

As mensagens privadas fora do servidor não são monitoradas rotineiramente pela staff do Sunday City. Porém, provas confiáveis de assédio ou ameaças ligadas à comunidade podem ser consideradas ao decidir o acesso ao servidor. Ameaças graves e violações da plataforma também devem ser denunciadas ao Discord.

## 4. Mantenha o conteúdo adequado

**4.1.** São proibidos pornografia, conteúdo sexual explícito, violência gráfica, maus-tratos a animais e conteúdo excessivamente perturbador ou chocante.

**4.2.** São proibidos nomes de usuário, apelidos, avatares, conteúdo de perfil, emojis, figurinhas e outros materiais inadequados visíveis ou compartilhados no servidor.

**4.3.** É proibido conteúdo que incentive violência, automutilação ou atividades ilegais.

Violações graves podem resultar em banimento permanente imediato, sem aviso prévio.

## 5. Jogue limpo

**5.1.** É proibido compartilhar, divulgar, vender ou incentivar o uso de cheats, hacks, exploits ou programas não autorizados que deem vantagem injusta.

**5.2.** É proibido explorar bugs que quebram o jogo ou compartilhar instruções que permitam a outros abusar deles. Bugs inofensivos podem ser discutidos, desde que não deem vantagem injusta.

**5.3.** É proibido comprar, vender ou trocar contas do jogo ou itens do jogo em violação aos Termos de Serviço do jogo.

**5.4.** É proibido compartilhar informações confidenciais, vazamentos ou detalhes de atualizações não lançadas antes do anúncio oficial.

**5.5.** A staff pode pedir provas razoáveis ao investigar suspeita de trapaça ou violações graves. Nunca compartilhe senhas, códigos de login ou outras credenciais da conta.

## 6. Respeite a staff

**6.1.** Moderadores e administradores são responsáveis por manter a ordem. Siga as instruções deles quando estiverem aplicando as regras do servidor.

**6.2.** São proibidos insultos deliberados, assédio, ameaças, intimidação ou ataques direcionados contra ajudantes, moderadores, administradores ou desenvolvedores. Perseguir repetidamente membros da staff, incluindo tentar organizar assédio contra eles, pode resultar em banimento temporário ou permanente.

**6.3.** Discordâncias com decisões da moderação devem ser tratadas pelo processo de recurso. São proibidos assédio público, confrontos hostis ou tentativas de pressionar a staff a reverter uma decisão.

**6.4.** É proibido se passar por membros da staff, desenvolvedores ou outros usuários, ou espalhar acusações falsas de propósito para incitar assédio contra eles.

**6.5.** Não se passe por staff nem tente aplicar as regras por conta própria com ameaças, exposição pública ou assédio. Em vez disso, denuncie a violação.

**6.6.** Não mencione desenvolvedores ou membros da staff de forma repetida ou desnecessária. Use os canais certos quando precisar de ajuda.

Feedback respeitoso, críticas construtivas e perguntas educadas sobre as regras são bem-vindos. Apenas discordar não é uma violação.

## 7. Denuncie violações

**7.1.** Se presenciar uma violação, fale com um moderador ou use o canal ou sistema de denúncias indicado. Sempre que possível, inclua links das mensagens, prints ou outras provas.

**7.2.** Não revide, não provoque o infrator, não organize acusações públicas e não incentive outros a assediar o usuário denunciado.

**7.3.** São proibidos denúncias falsas, provas forjadas e uso indevido proposital do sistema de denúncias.

**7.4.** Respeite o sigilo das investigações. Não divulgue publicamente denúncias privadas ou conversas confidenciais da moderação para intimidar ou atingir outras pessoas.

## 8. Aplicação das regras e evasão de banimento

**8.1.** É proibido tentar fugir de um timeout, restrição ou banimento usando contas alternativas ou outros meios.

**8.2.** Violações repetidas ou tentativas deliberadas de atrapalhar a comunidade podem resultar em punições cada vez mais severas.

**8.3.** A staff pode agir contra comportamentos prejudiciais que não estejam descritos explicitamente nestas regras quando eles ameaçarem claramente a segurança da comunidade ou violarem as políticas do Discord. Essas decisões devem se basear em provas documentadas e nas circunstâncias do caso.

**8.4.** Todos os membros também devem cumprir os Termos de Serviço e as Diretrizes da Comunidade do Discord.

## Moderação e punições

De acordo com a gravidade, a frequência e as circunstâncias da violação, podem ser aplicadas as seguintes ações:

- **Advertência (Warning):** aviso oficial por violar uma regra.
- **Timeout:** restrição temporária de enviar mensagens ou interagir no servidor.
- **Restrição de canal:** remoção temporária ou permanente do acesso a canais ou funções específicas.
- **Banimento permanente:** remoção do servidor por tempo indeterminado.

**Diretrizes de punição**

| Nível | Punição |
|---|---|
| 🟢 Leve | Advertência ou timeout de até 24 horas |
| 🟡 Moderado | Timeout de 1 a 7 dias |
| 🟠 Grave | Timeout de até 28 dias ou banimento permanente |
| 🔴 Crítico | Banimento permanente imediato |

Violações repetidas podem levar a punições mais pesadas. Assédio grave, ameaças críveis, doxxing (exposição de dados pessoais), phishing, conteúdo malicioso ou ataques deliberados contra a staff ou membros podem resultar em banimento imediato.

Os moderadores podem remover conteúdo que viole as regras e aplicar restrições proporcionais sem advertência prévia, quando necessário para proteger a comunidade.

## Recursos (apelação)

Se você acredita que seu timeout ou banimento foi injusto, tem o direito de pedir uma revisão.

Como recorrer:

- Fale com a conta Sunday City por mensagem direta no Discord.
- Informe seu nome de usuário ou ID do Discord, o motivo da punição (se souber) e uma breve explicação de por que a decisão deve ser revista.
- Inclua qualquer prova que ajude a esclarecer a situação.
- Aguarde a revisão. A administração vai analisar as circunstâncias e dar uma decisão.

Se o recurso for negado, você pode enviar outro depois de 30 dias, salvo outra orientação da administração. Enviar um recurso não garante que a punição será retirada ou reduzida.

Assédio, ameaças, spam ou tentativas de pressionar a staff durante o recurso podem resultar em restrições adicionais.

*Mantenha a paz, respeite a cidade e aproveite o Sunday City!*
$md$, 1),
  ('regras-da-moderacao', 'MOD_RULES', 'Regras da moderação', null, $md$A moderação tem 4 tiers acima dos quais estão os CMs; cada tier só tem as permissões que precisa e escala o que passa do seu limite.

## Princípios gerais

- **Privilégio mínimo:** cada tier tem só as permissões necessárias para suas tarefas.
- **Transparência:** todas as ações são registradas.
- **Recursos:** qualquer usuário punido pode contestar a decisão com um tier superior. Prazo de análise: até 48 horas.
- **Separação de funções:** quem aplicou a punição não analisa sozinho o recurso.
- **Ordem das punições:** advertência → mute → ban (exceto casos graves).
- **Conflito de interesses:** ninguém trata denúncias contra si mesmo, amigos ou parentes.

## Os tiers em resumo

| Tier | Cargo | Mute | Ban | Outras funções |
|---|---|---|---|---|
| 0 | Server Helper (estagiário) | 1 a 3 h | Não pode | Advertências; apagar mensagens da ocorrência |
| 1 | Moderador Júnior | Até 12 h | Só com aprovação do Tier 2+ | Apagar qualquer mensagem que viole as regras; denúncias leves |
| 2 | Moderador | 12 h ou mais, quando necessário | Permanente só com aprovação do CM (exceto spammers e bots) | Supervisiona Tiers 0 e 1; recebe escalonamentos; casos discutíveis |
| 3 | Administrador / Head Mod | Sem limite (dentro do razoável) | Permanente com confirmação do CM (exceto spammers e bots) | Coordena a equipe, treina, configura bots e automod, reporta aos CMs |

## Regras de escalonamento

| De | Para | O que escalar |
|---|---|---|
| Tier 0 | Tier 1, 2 ou 3 | Tudo além de um mute de 3 h |
| Tier 1 | Tier 2 ou 3 | Mute acima de 12 h, ban, reincidência |
| Tier 2 | Tier 3 | Ban permanente (exceto spammers e bots), conflitos |
| Tier 3 | CM | Ban permanente (exceto spammers e bots), mudança de regras, conflitos na equipe |

## Casos especiais

- **Spammers e bots:** Tier 2+ pode dar ban permanente sem aprovação do CM, com registro e aviso obrigatórios no chat da moderação.
- **Evasão de punição:** ban permanente só via CM.
- **Conflito de interesses:** denúncias contra você, amigos ou parentes vão para um tier superior.

## Tier 1 — Moderador Júnior

Trabalha de forma independente dentro do regulamento; já passou pelo estágio.

- **Obrigações:** escalar tudo que passe de um mute de 12 h (reincidência, comportamento agressivo, suspeita de raid ou bot, conflitos entre membros); manter o registro de ações; ajudar nas denúncias leves.
- **Restrições:** ban só com aprovação do Tier 2+; não analisa recursos contra as próprias ações.
- **Para subir a Tier 2:** ativo e sem conflitos; 1 a 2 meses de trabalho constante após o estágio, sem erros graves; sabe quando advertir e quando punir na hora; explica decisões sem agressividade; recomendação de um curador ou moderador sênior.
- **Perde o cargo por:** erros frequentes de escalonamento; conflitos com a equipe; descuido nos registros; reclamações de jogadores por grosseria ou parcialidade; inatividade sem aviso.

## Tier 2 — Moderador

Controle completo da ordem e mentoria dos estagiários.

- **Obrigações:** supervisionar moderadores júniores e server helpers; tratar escalonamentos dos tiers abaixo; decidir casos discutíveis dentro dos seus limites; registrar todos os mutes, bans e motivos.
- **Ban permanente:** sempre com aprovação de um CM. Exceção: spammers e bots, com registro e aviso no chat da moderação.
- **Para subir a Administrador:** vaga aberta; 6+ meses como moderador; bom desempenho em crises (raids, violações em massa, assédio); sabe coordenar outros; confiança da equipe e dos admins.
- **Perde o cargo por:** esgotamento ou perda de interesse; conflitos com CMs ou admins; não conseguir coordenar a equipe; agir em segredo ou se recusar a registrar; abuso de autoridade, mesmo pequeno.

## Tier 3 — Administrador / Head Mod

Estratégia, coordenação, decisões finais e proteção da equipe.

- **Permissões extras:** gerenciar a lista da moderação (propor promoções e rebaixamentos); configurar bots e automoderação.
- **Obrigações:** coordenar toda a equipe; tratar escalonamentos; treinar server helpers e moderadores júniores; reportar aos CMs; decidir casos complexos; fiscalizar os limites dos tiers abaixo.
- **Restrições:** ban permanente só com confirmação do CM (exceto spammers e bots); não pode anular decisões de CMs ou desenvolvedores; não muda regras sozinho, só em discussão com os CMs; recursos contra as próprias decisões vão para os CMs.
- **Perde o cargo por:** esgotamento ou perda de interesse; perda de confiança dos CMs ou da equipe; exceder a autoridade com frequência; não coordenar a equipe numa crise; conflitos que atrapalhem a equipe.


## Punições: diretrizes oficiais

A punição segue os 4 níveis oficiais do servidor; reincidência pode subir o nível (regra 8.2).

| Nível | Punição oficial | Casos que as regras já indicam |
|---|---|---|
| 🟢 Leve | Advertência ou timeout de até 24 horas | A definir com a administração |
| 🟡 Moderado | Timeout de 1 a 7 dias | A definir com a administração |
| 🟠 Grave | Timeout de até 28 dias ou banimento permanente | Perseguir repetidamente membros da staff (6.2) |
| 🔴 Crítico | Banimento permanente imediato | Assédio grave, ameaças críveis, doxxing, phishing, conteúdo malicioso, ataques deliberados contra staff ou membros; violações graves de conteúdo (regra 4) |

Outras ações previstas: restrição de canal ou função, como perder a permissão de reagir por usar reações ofensivas (2.4). Quando necessário para proteger a comunidade, o moderador pode remover conteúdo e aplicar restrição proporcional sem advertência prévia.

**Limite do Tier 0:** só aplica advertência ou mute de 1 a 3 horas. Punições maiores e casos graves (insultos, assédio, NSFW, raid, evasão de punição) são escalados para moderadores e admins.

## Passo a passo de um atendimento

1. Receber a denúncia e pedir provas (print, vídeo, clipe)
2. Ouvir as duas partes antes de decidir
3. Conferir a regra violada e o histórico do jogador no log
4. Aplicar a punição dentro do limite do tier (advertência ou mute de 1 a 3 h) e informar o motivo ao jogador; acima disso, escalar
5. Registrar o caso no app (Casos) e o mute em #mute-warn-proofs
6. Escalar para um tier acima se for caso grave, envolver staff ou houver conflito de interesses

## Tier 0 — Server Helper (estágio)

**O que o Tier 0 pode fazer**

- Dar advertências aos jogadores
- Aplicar mute de 1 a 3 horas
- Apagar mensagens dentro de uma ocorrência

**O que o Tier 0 não pode fazer**

- Dar kick ou ban
- Aplicar mute acima de 3 horas
- Analisar recursos (apelações)
- Decidir sobre denúncias contra outros moderadores

**Obrigações do Tier 0**

- Registrar todo mute que eu aplicar em #mute-warn-proofs
- Escalar para moderadores e admins qualquer caso grave: insultos, assédio, NSFW, raid ou evasão de punição
- Não entrar em discussão pública com infratores

**O que tira do cargo**

- Abuso de permissões, mesmo pequeno
- Deixar de escalar um caso grave
- Conflitos com membros ou com a equipe
- Ficar inativo sem avisar
$md$, 2),
  ('atualizacao-1-15', 'GAME_UPDATE', 'Atualização 1.15 — Clubes e eventos', '1.15', $md$Consulta rápida para responder dúvidas dos jogadores, traduzida do anúncio oficial da staff. Os nomes dos recursos ficam em inglês, como aparecem no jogo.

## Resumo rápido

A grande novidade da 1.15 são os **Clubes**; o resto são eventos novos ou reformulados e melhorias.

| Novidade | O que o jogador precisa saber |
|---|---|
| Clubes | Liberam no nível 60. Só um clube por vez, até 30 membros. Medals não passam para outro clube. |
| Ilha do Clube | Só membros entram. Scooter sim, carro não. Sem Gather Together. |
| Fogueira do Clube | Só líder e admins iniciam. Mais gente no círculo = mais recompensa. Recarga de 3 dias. |
| Torneio semanal | Basta o clube ganhar 1 Medal. Grupos de 30 clubes. Recompensa pela posição do clube + nível do jogador. |
| Ranking mensal | Top 50 clubes. **Sem recompensas na 1.15**, só reconhecimento. |
| Lucky Catch | Evento de pesca do clube. Trocar de clube durante o evento pode fazer perder recompensas. |
| Sticker Book | Evento a partir do nível 30. Figurinhas em ordem fixa, cada vez mais caras. |
| Sistema Cozy | Pontuação de conforto do apartamento; sobe comprando na Cozy Shop e ganhando troféus. |
| Battle Passes | Novos em Loot Cove e Chef’s Quest, com trilha grátis, Premium e Premium+. |
| Meowpatra’s Tales | Acabaram as 12 tarefas; giros vencedores dão Event Points para a Prize Bar. |
| Daily Rewards | **Em teste**, só para alguns jogadores. Não prometer para todos nem dar data. |
| Power Up! | Pirâmide a partir do nível ~50. Tokens não usados expiram no fim do evento. |

## Clubes — desbloqueio, criação, entrada e convites

### Desbloqueio

- Liberam no **nível 60** (pode mudar). O marco aparece na Trophy Road.
- Surge o app **Clubs** no celular do jogo, com 30 clubes sugeridos, busca e filtros.
- O app tem as abas All, Invites e Rankings; quem já tem clube vê My Club, Applications, Tournament, Rankings e Rewards.

### Criar e gerenciar um clube

Para criar, o jogador precisa ter o nível exigido, não estar em outro clube, preencher o formulário e pagar uma pequena taxa.

- **Personalização:** nome e emblema; clube aberto (Open) ou por pedido (By request); nível mínimo; idioma; metas e interesses em tags (Cards, Newcomers, Mentoring, Matchmaking, Parties, Roleplay, Social, Tournaments, Veterans, Underdogs).
- O líder pode editar tudo depois de criar.
- **Mudar o nome custa Gems** e tem tempo de recarga.
- Se o líder **aumentar o nível mínimo**, quem já é membro e ficou abaixo **não é removido**.

### Entrar em um clube

O jogador entra se tiver o nível mínimo e o clube tiver vaga (máximo de 30 membros).

- **Clube aberto (Open):** entra na hora ao tocar em Join.
- **Clube por pedido (By request):** envia um pedido de entrada.

**P: Por que não consigo entrar no clube?**  
R: O clube pode estar cheio, ou você não tem o nível mínimo. Se as condições do clube mudaram enquanto você olhava, aparece um erro (“Can’t join”) ao tentar entrar.

**P: Posso estar em mais de um clube?**  
R: Não. Só um clube por vez.

### Convites

Só o **líder e os admins** do clube podem convidar.

- Só dá para convidar jogadores **online**.
- Membros comuns não enviam convites.
- Limite de **10 convites por dia**.
- Não dá para mandar um convite repetido enquanto o anterior do mesmo remetente estiver pendente.
- Se o convite for recusado, outro pode ser enviado depois de um tempo de recarga.

**Exceção importante:** quem aceita um convite direto entra na hora, **mesmo que o clube seja por pedido ou que o jogador não tenha o nível mínimo**. Só precisa haver vaga.

**P: Por que não consigo convidar meu amigo?**  
R: Seu amigo pode estar offline, você pode ter atingido o limite diário ou ainda há um convite seu pendente para ele.

## Clubes — atividades, saída, chat, ilha e fogueira

### Atividades do clube

- O nome do clube aparece ao lado do nome do jogador e no perfil.
- Membros do mesmo clube aparecem com uma cor especial no mundo do jogo e no chat geral.
- Os membros ganham **Medals** jogando; elas contam para as competições semanais (PvP entre clubes) e para o ranking mensal.

### Sair e desfazer um clube

- Qualquer jogador pode sair do seu clube.
- O clube é **desfeito automaticamente** quando o último membro sai.
- Se o líder for o último membro, ele recebe uma confirmação antes de o clube ser apagado.
- Segundo a tela do jogo, depois de desfazer um clube o jogador só pode criar outro após **30 minutos**.

### Chat do clube

Nova aba **Club** no chat do jogo, só para os membros.

- Tem os mesmos recursos das outras abas do chat.
- Guarda as últimas **50 mensagens**, como os outros chats.
- As mensagens ficam salvas entre sessões enquanto o jogador estiver no clube.
- **Pedir cartas ou recursos ainda não existe na 1.15**; está planejado para uma atualização futura.

**P: Minhas mensagens do chat do clube somem quando reinicio o jogo?** R: Não. O histórico fica salvo enquanto você for membro do clube.

**P: Posso pedir cartas ou recursos aos colegas de clube?**  
R: Ainda não. Está planejado para uma atualização futura, mas não vem na 1.15.

**P: Vejo as mensagens antigas depois de sair do clube?**  
R: Não. O histórico só fica disponível enquanto você está no clube.

### Ilha do Clube (Club Island)

Cada clube tem sua própria ilha, para até **30 jogadores**.

| Recurso | Na ilha |
|---|---|
| Pets | Permitidos e visíveis |
| Veículos | Scooter sim, **carro não** |
| Festas (parties) | Podem ser feitas |
| Ciclo de dia e noite | Sim |
| Gather Together | **Não funciona** |
| Navegação | Corrida automática até Fogueira, Área de Eventos, Bar e Cassino |
| Eventos | Na 1.15, só Pesca (Lucky Catch); um marcador indica o evento ativo |

**Como entrar:** pela entrada no mundo do jogo (Club Location, no píer) ou pelo botão de teleporte / Visit Club no app Clubs. Quem não tem clube não entra.

**Se o jogador sair ou for removido do clube estando na ilha:** aparece uma contagem regressiva e, ao fim dela, ele é levado de volta ao píer.

**P: Posso visitar a ilha sem entrar em um clube?** R: Não, só membros.

**P: Posso dirigir meu carro na ilha?** R: Não, só scooter.

**P: Dá para fazer festa na ilha?** R: Sim.

**P: Por que o Gather Together não funciona na ilha?** R: Esse recurso não está disponível nesse local.

### Fogueira do Clube (Club Bonfire / Campfire)

Atividade em grupo na Ilha do Clube, parecida com uma festa.

- **Só o líder e os admins** podem iniciar.
- Quanto mais jogadores dentro do círculo da fogueira, **maior a recompensa**.
- Quem iniciou a fogueira fica com um sinal de visto (✓) acima do apelido.
- Depois de concluída, a fogueira tem **recarga de 3 dias**.
- Cada membro tem a missão pessoal “Complete the Club Bonfire” no Journal (diário). Ela conclui quando o jogador recebe a recompensa de uma fogueira, fica marcada e volta depois da recarga.

**P: Qualquer membro pode iniciar a fogueira?** R: Não, só o líder e os admins.

**P: Com que frequência dá para fazer a fogueira?** R: Depois de concluída, há 3 dias de recarga.

**P: Como aumentar a recompensa?** R: Juntando mais membros dentro do círculo da fogueira.

**P: Onde acho a missão da fogueira?** R: No Journal (diário) do jogo.

## Clubes — torneios, ranking e Lucky Catch

Os membros ganham **Medals** jogando. Elas contam para o torneio semanal e para o ranking global mensal.

### Torneio semanal (aba Tournament)

- Medals vêm de PvP, PvE, atividades de LiveOps, Hustles, torneios e eventos do clube.
- A contribuição de cada membro aparece na lista de membros do clube.
- O clube precisa ganhar **pelo menos 1 Medal** para participar; não há inscrição separada.
- Os clubes disputam em **grupos de 30**, pelo total de Medals da semana.
- Medals ganhas depois do fechamento do resultado contam para a semana seguinte.
- **Recompensa:** depende da posição final do clube e do nível do jogador. Ao fim do torneio aparece o botão Claim Rewards.
- Quem ficar várias semanas sem entrar só recebe o resultado e a recompensa da última semana concluída.

### Ranking global mensal (aba Rankings)

- Mostra os **50 clubes** com mais Medals no mês.
- Reinicia uma vez por mês, algumas horas antes ou depois do reset do torneio semanal.
- O jogador sempre vê o total do próprio clube, mesmo fora do Top 50; clubes fora do Top 50 aparecem sem posição.
- Quem não tem clube pode navegar pelo ranking e pedir para entrar direto dali.
- **Na 1.15 não há recompensas no ranking mensal**, só reconhecimento.

**P: Como ganho Medals?** R: Participando de torneios, Hustles, atividades de eventos e eventos do clube.

**P: O clube precisa se inscrever no torneio semanal?** R: Não. Basta ganhar pelo menos 1 Medal.

**P: Quantos clubes disputam entre si?** R: Cada grupo do torneio semanal tem 30 clubes.

**P: O que define a recompensa semanal?** R: A posição final do clube e o seu nível de jogador.

**P: E as Medals ganhas depois do fim do torneio?** R: Contam para o torneio da semana seguinte.

**P: E se eu ficar semanas sem entrar?** R: Ao voltar, você só recebe o resultado e a recompensa da última semana concluída.

**P: Tem recompensa para o Top 50 global?** R: Não na 1.15. O ranking mensal é só reconhecimento por enquanto.

**P: Posso entrar em um clube pelo ranking?** R: Sim, se você ainda não tem clube.

**P: O que acontece com minhas Medals se eu trocar de clube?** R: Elas não são salvas nem transferidas. Você começa do zero no novo clube.

**P: Recebo a recompensa semanal sem ter ganhado nenhuma Medal?** R: Sim, desde que você seja membro do clube quando as recompensas forem distribuídas.

### Lucky Catch — evento de pesca do clube

Os jogadores ganham uma moeda do evento jogando normalmente, pescam e juntos desbloqueiam recompensas.

**Como participar:** pelo botão de teleporte na janela do evento (leva direto à área de pesca) ou indo à Ilha do Clube. Durante o evento aparece um widget especial no app Clubs.

**Como funciona a pesca (roda da fortuna):**

1. Escolha um multiplicador de aposta. Apostas maiores gastam mais moeda do evento e podem dar mais pontos.
2. Toque em Catch para girar a roda e lançar a vara.
3. Ganhe pontos conforme a raridade do peixe: Common, Uncommon, Rare, Epic ou Legendary.
4. Os pontos enchem a sua barra pessoal e a barra do clube.

Os multiplicadores disponíveis dependem de quanta moeda o jogador tem. Outros jogadores veem um aviso quando alguém pega um peixe Legendary ou faz muitos pontos com aposta alta.

**Três tipos de recompensa:**

- **Pessoais:** a barra pessoal libera recompensas na tela do evento; ao completar uma trilha, abre outra.
- **Marcos do clube:** todos os pontos dos membros enchem a barra do clube; as recompensas aparecem ao abrir a aba do evento depois que o marco é atingido.
- **Ranking de clubes:** os clubes competem pelo total de pontos; no fim, cada jogador recebe conforme a posição do clube. Recompensas de progresso não resgatadas também são entregues no fim.

**Atenção: trocar de clube durante o Lucky Catch**

- As contribuições para o evento não passam para o novo clube.
- Quem é removido do clube durante o evento perde as recompensas daquele clube que ainda não resgatou.
- Recompensas de clube já resgatadas não podem ser resgatadas de novo entrando em outro clube no mesmo evento.
- Ao entrar em um novo clube, o jogador não recebe os marcos que esse clube já desbloqueou, só os que ainda estavam bloqueados quando ele entrou.

**Dica para moderadores:** oriente os jogadores a resgatar as recompensas disponíveis antes de sair de um clube e lembre que trocar de clube durante o Lucky Catch pode fazer perder recompensas.

**P: Como consigo a moeda da pesca?** R: Participando de atividades no jogo principal.

**P: Onde fica o Lucky Catch?** R: Abra a janela do evento e use o botão de teleporte, ou vá à área de pesca da Ilha do Clube.

**P: Como pegar peixes melhores?** R: O resultado vem da roda da fortuna; cada setor é uma raridade com pontuação diferente.

**P: Para que serve o multiplicador?** R: Aumenta a moeda gasta por tentativa e os pontos que você pode ganhar.

**P: Meus pontos ajudam o clube?** R: Sim.

## Sticker Book, sistema Cozy e Battle Passes

### Sticker Book — evento por tempo limitado

Disponível a partir do **nível 30**. O jogador coleciona figurinhas para completar ilustrações e ganhar recompensas.

- A moeda do evento vem de atividades do jogo principal.
- A moeda desbloqueia figurinhas **em ordem fixa**; cada uma revela parte de uma ilustração.
- As figurinhas ficam **mais caras** conforme o jogador avança.
- Completar um conjunto dá recompensa e abre o próximo, com nova ilustração e custos maiores.

**P: Como ganho figurinhas?** R: Jogando e completando atividades elegíveis; elas dão a moeda do evento.

**P: Posso escolher qual figurinha desbloquear?** R: Não, a ordem é fixa.

**P: Por que as figurinhas estão ficando mais caras?** R: O custo aumenta conforme você avança no evento.

**P: O que acontece quando completo um conjunto?** R: Você recebe uma recompensa e passa ao próximo conjunto.

**P: Vai ter ilustrações novas?** R: Sim, com frequência, principalmente em temporadas temáticas e feriados.

### Sistema Cozy e Cozy Shop

Os apartamentos agora têm uma **pontuação de conforto (Cozy Score / Coziness)**, mostrada no canto superior direito quando o jogador está no apartamento.

- **Como aumentar:** gastando Cozy Coins na Cozy Shop e desbloqueando troféus novos.
- **Recompensas:** pelos Battle Passes por tempo limitado (trilha grátis e duas trilhas premium).
- **Cozy Shop:** mais móveis e decorações; **sem timer de rotação**; itens organizados por categoria; mostra o preço em Cozy Coins e os Cozy Points antes da compra.
- **Itens comprados somem da loja.** Se o jogador comprar tudo, aparece um aviso de que vem estoque novo.
- **Troféus** também aumentam a pontuação; as vitrines de troféus e veículos mostram quantos Cozy Points cada um dá.

**P: Como aumento a pontuação de conforto?** R: Gastando Cozy Coins na Cozy Shop e desbloqueando troféus novos.

**P: Onde vejo a pontuação?** R: No canto superior direito da tela, dentro do apartamento.

**P: O que ganho aumentando a pontuação?** R: Recompensas nos Battle Passes por tempo limitado, nas trilhas grátis e premium.

**P: Por que um item sumiu da Cozy Shop?** R: Itens comprados saem da loja.

**P: A Cozy Shop ainda tem timer de rotação?** R: Não. O timer foi removido e os itens agora ficam em categorias.

**P: Troféus contam para a pontuação?** R: Sim. Dá para ver quantos Cozy Points cada troféu ou veículo dá.

### Novos Battle Passes — Loot Cove e Chef’s Quest

- Ficam disponíveis quando o respectivo evento começa; a recompensa do primeiro nível já vem liberada.
- **Progresso:** em Loot Cove, gastando Pickaxes (picaretas); em Chef’s Quest, coletando Ingredients (ingredientes).
- **Três trilhas:** Free (grátis, para todos), Premium (paga) e Premium+ (trilha paga adicional).

**P: Quando os Battle Passes ficam disponíveis?** R: Quando o respectivo evento começar.

**P: Como subo de nível?** R: Gastando Pickaxes no Loot Cove ou coletando Ingredients no Chef’s Quest.

**P: Preciso comprar para ganhar recompensas?** R: Não. Todo Battle Pass tem uma trilha grátis; Premium e Premium+ dão recompensas extras.

**P: Dá para pegar alguma recompensa na hora?** R: Sim, a do primeiro nível, assim que o Battle Pass começa.

## Meowpatra, Daily Rewards, Power Up! e outras novidades

### Meowpatra’s Tales — evento reformulado

- O antigo sistema de **12 tarefas foi removido**.
- A barra de progresso antiga virou a **Prize Bar**, na parte de baixo da tela do caça-níquel.
- Ainda é preciso ter Meowpatra Chips para girar.
- Giros vencedores agora dão **Event Points**, não mais Meowpatra Chips. Os pontos enchem a Prize Bar e liberam recompensas por marco, como no Wheel Wonders.
- As recompensas dos marcos são creditadas automaticamente. Ao pegar a última, abre uma nova Prize Bar.
- **Pontos que sobram não passam para a próxima Prize Bar**: são perdidos.
- Os recursos do evento zeram quando o evento acaba ou um novo começa.
- **Bonus Game:** ativado por um símbolo próprio nos rolos. O jogo bônus continua igual (virar moedas para tentar Jackpots), mas agora os prêmios e Jackpots são calculados pela aposta atual.

**P: Cadê as 12 tarefas?** R: Foram removidas. Agora o progresso vem dos Event Points que enchem a Prize Bar.

**P: Por que não ganho mais Meowpatra Chips nos giros vencedores?** R: Agora eles dão Event Points, que liberam as recompensas dos marcos.

**P: Como ativo o Bonus Game?** R: Tirando o símbolo especial do Bonus Game nos rolos.

**P: Os Jackpots dependem da aposta?** R: Sim, são calculados pela aposta atual.

**P: O que acontece com os pontos que sobram ao completar a Prize Bar?** R: Não passam para a próxima; são perdidos.

**P: Meus pontos e Chips passam para o próximo evento?** R: Não. Os recursos zeram quando o evento acaba ou um novo começa.

### Daily Rewards (bônus de login) — EM TESTE

**Importante:** está sendo testado só com grupos selecionados de jogadores e **pode não aparecer para todos**. O teste pode durar um mês ou mais.

- Quem está no teste recebe uma recompensa por dia; a janela abre sozinha e só fecha depois de tocar em Collect.
- Reinicia todo dia às **15:00 UTC** (12:00 no horário de Brasília). O jogador tem 24 horas para resgatar.
- Perder um dia volta a sequência diária para o Dia 1.
- Uma barra separada conta até **28 recompensas** resgatadas e **não zera** quando o jogador perde um dia. Depois da 28ª, recomeça um novo ciclo. Tocar nos ícones de presente mostra as próximas recompensas.

**Orientações para moderadores:**

- Não anunciar o Daily Rewards como disponível para todos.
- Explicar que depende do grupo de teste.
- Não prometer data de lançamento nem duração do teste.
- Experiências diferentes entre jogadores são esperadas durante o teste.
- Se um jogador do teste relatar recompensa faltando ou progresso errado, encaminhar ao **Player Support** para análise da conta.

**P: Por que uns jogadores têm Daily Rewards e outros não?** R: Está em teste com grupos selecionados, então ainda não é para todos.

**P: Quando reinicia?** R: Todo dia às 15:00 UTC.

**P: E se eu perder um dia?** R: A sequência diária volta ao Dia 1, mas o progresso das 28 recompensas fica salvo.

**P: Posso fechar a janela sem resgatar?** R: Não, precisa resgatar para fechar.

**P: Quando vai ficar disponível para todos?** R: Não há data confirmada; o teste pode durar um mês ou mais.

**P: Posso entrar no teste?** R: Não há forma anunciada de entrar manualmente.

### Power Up! — Desafio da Pirâmide

Evento por tempo limitado a partir do **nível ~50** (pode mudar). O jogador gasta tokens para subir uma pirâmide até o Grand Prize.

- Tokens vêm de torneios, eventos e ofertas.
- Cada giro gasta tokens e uma luz para em uma casa aleatória; o jogador ganha o prêmio dela.
- Algumas casas fazem subir de andar. Andares mais altos têm prêmios melhores e menos casas.
- Chegar ao topo dá o prêmio final de graça e abre a próxima pirâmide, com prêmios melhores e giros mais caros.
- Uma barra compartilhada conta o total de tokens gastos e dá recompensas extras por marco.
- **Tokens não usados expiram no fim do evento.**

**P: Como consigo tokens?** R: Em torneios, eventos e ofertas especiais.

**P: Como subo de andar?** R: Caindo em uma das casas que fazem avançar.

**P: Posso escolher a casa?** R: Não, o resultado é aleatório.

**P: Os prêmios melhoram lá em cima?** R: Sim, e cada nova pirâmide tem prêmios mais valiosos.

**P: Por que os giros estão mais caros?** R: Cada nova pirâmide tem prêmios melhores, então o custo sobe.

**P: Posso guardar tokens para o próximo Power Up!?** R: Não, eles expiram no fim do evento.

### Conteúdo novo e outras melhorias

- **Skins e pet:** nova coleção de skins (Cows / Vacas), skin do Season Pass, oferta de skin e pet da temporada.
- **Tradução automática no chat** entre idiomas.
- **Detalhes novos na cidade**, como cartazes de gato desaparecido.
- **Oferta de móveis de Natal** para apartamentos e **nova oferta de Cozy Coins**.
- **Links de redes sociais** em Configurações: Facebook ou Telegram, conforme a moeda do jogador.
- **Conteúdo sazonal:** inverno, Natal, Ano-Novo e Dia dos Namorados, e a cidade decorada para o Natal.
- **Idioma polonês** adicionado ao jogo.
$md$, 3);
-- Virada automática do ciclo do BOX (RN13): 09:00 e 21:00 em Brasília = 12:00 e 00:00 UTC.
-- Brasília não tem horário de verão desde 2019. Mesmo sem o cron, o app só mostra o ciclo vigente.
-- Antes de rodar: Database › Extensions › habilite "pg_cron".
create extension if not exists pg_cron;

select cron.schedule('braets-virada-ciclo-box', '0 0,12 * * *', $$select public.purge_old_cycles()$$);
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
