-- 0024: Bræts BlackJack League & Assistant (PDF Braets_Blackjack_League_Especificacao_Claude.pdf).
--
-- Só ACRESCENTA tabelas e funções novas (prefixo league_). No que já existia, só duas mudanças:
--   * points_ledger.reason passa a aceitar LEAGUE_PRIZE (prêmio da Liga) e LEAGUE_ADJUST
--     (lançamento compensatório auditado). Nenhuma linha do extrato muda.
--   * notification_type ganha LEAGUE_PRIZE (aviso de prêmio creditado).
-- Equipes, integrantes, carteira (users.checkin_points + points_ledger), Feed e Presentes são
-- reaproveitados. Pontos competitivos ficam em league_score_events e NUNCA viram saldo: só o
-- prêmio aprovado na liquidação entra na carteira. Check-in continua 10 pontos por hora.
-- A Liga nasce DESLIGADA (league_config.enabled = false): só a administração vê até ligar.
--
-- Para desfazer (reversão):
--   select cron.unschedule('braets-liga-blackjack');
--   drop function if exists public.league_tick(), public.league_home(), public.league_ranking(uuid),
--     public.league_my_stats(), public.league_badges(uuid), public.league_hall(),
--     public.league_admin_overview(), public.league_save_config(jsonb), public.league_save_category(text, integer, integer, boolean),
--     public.league_save_season(uuid, text, timestamptz, timestamptz, text, integer, integer, integer, integer, integer),
--     public.league_season_action(uuid, text, text), public.league_adjust_score(uuid, uuid, uuid, integer, text),
--     public.league_grant_edu(uuid, uuid[], text), public.league_draw(uuid, text), public.league_settlement_preview(uuid),
--     public.league_settle(uuid, text), public.league_wallet_adjust(uuid, integer, text),
--     public.league_open_attempt(uuid, text, jsonb, jsonb), public.league_submit_attempt(uuid, jsonb),
--     public.assistant_log_round(uuid, text), public.league_standings(uuid), public.league_award(uuid, uuid, uuid, text, uuid, uuid, text),
--     public.league_check_team(uuid, uuid), public.league_check_badges(uuid, uuid), public.league_grant_badge(uuid, text, uuid, timestamptz),
--     public.league_post(uuid, text), public.league_log(uuid, text, jsonb), public.league_is_admin(), public.league_member_ok(uuid),
--     public.league_ref(text);
--   drop table if exists public.league_assistant_rounds, public.league_posts, public.league_achievements,
--     public.league_rewards, public.league_score_events, public.league_attempts, public.league_teams,
--     public.league_roster, public.league_audit, public.league_seasons, public.league_categories, public.league_config;
--   (o check de points_ledger pode ficar: só aceita mais motivos; o valor de enum não pode ser removido.)

alter type public.notification_type add value if not exists 'LEAGUE_PRIZE';

do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.points_ledger'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%reason%' loop
    execute format('alter table public.points_ledger drop constraint %I', c);
  end loop;
end $$;
alter table public.points_ledger add constraint points_ledger_reason_check
  check (reason in ('CHECKIN', 'GIFT_SENT', 'WELCOME_BONUS', 'ADJUST', 'LEAGUE_PRIZE', 'LEAGUE_ADJUST'));

-- ---------------------------------------------------------------------------
-- Configuração (uma linha). Valores sugeridos pelo PDF; a administração ajusta na tela.
-- ---------------------------------------------------------------------------
create table if not exists public.league_config (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,            -- feature flag: Liga visível para os membros
  live_tips boolean not null default false,          -- recomendações no Assistente em partida real
  timezone text not null default 'America/Manaus',   -- sugestão do PDF, a confirmar
  rules jsonb not null default '{}'::jsonb,          -- regras da mesa (lib/blackjack/engine.ts)
  min_team_size smallint not null default 2 check (min_team_size between 1 and 4),
  eligibility_min_days smallint not null default 2 check (eligibility_min_days between 1 and 7),
  daily_min_correct smallint not null default 3 check (daily_min_correct between 1 and 5),
  strategy_min_correct smallint not null default 8 check (strategy_min_correct between 1 and 10),
  team_mission_days smallint not null default 3 check (team_mission_days between 1 and 7),
  team_goal_pct smallint not null default 70 check (team_goal_pct between 1 and 100),
  master_accuracy smallint not null default 90 check (master_accuracy between 50 and 100),
  master_min_answers integer not null default 50 check (master_min_answers between 1 and 10000),
  elite_challenges integer not null default 30 check (elite_challenges between 1 and 10000),
  hall_titles smallint not null default 3 check (hall_titles between 1 and 50),
  title_days smallint not null default 7 check (title_days between 1 and 60),
  updated_by uuid references public.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.league_config (id) values (1) on conflict (id) do nothing;

-- Categorias de pontuação competitiva (tabela da seção 03 do PDF). Cada desafio cai em UMA
-- categoria; só somam categorias distintas e configuradas aqui.
create table if not exists public.league_categories (
  code text primary key,
  label text not null,
  points integer not null check (points between 0 and 1000),
  scope text not null check (scope in ('USER', 'TEAM')),
  period text not null check (period in ('DAY', 'SEASON')),
  max_per_period integer not null check (max_per_period between 1 and 100),
  active boolean not null default true,
  position smallint not null default 0
);
insert into public.league_categories (code, label, points, scope, period, max_per_period, position) values
  ('DAILY_CHALLENGE', 'Desafio diário concluído', 10, 'USER', 'DAY', 1, 1),
  ('SIMULATOR_DECISION', 'Decisão correta no simulador', 5, 'USER', 'DAY', 10, 2),
  ('STRATEGY_CHALLENGE', 'Desafio de estratégia', 30, 'USER', 'DAY', 1, 3),
  ('EDU_EVENT', 'Participação validada em evento educativo', 50, 'USER', 'SEASON', 1, 4),
  ('TEAM_MISSION', 'Missão coletiva', 100, 'TEAM', 'SEASON', 1, 5),
  ('TEAM_GOAL', 'Bônus de meta coletiva de participação', 150, 'TEAM', 'SEASON', 1, 6)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Temporadas: DRAFT → SCHEDULED → ACTIVE (roster congelado) → REVIEW (fechada) → SETTLED.
-- ---------------------------------------------------------------------------
create table if not exists public.league_seasons (
  id uuid primary key default gen_random_uuid(),
  name varchar(60) not null check (length(trim(name)) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SCHEDULED', 'ACTIVE', 'REVIEW', 'SETTLED', 'CANCELLED')),
  prize_first integer not null default 500 check (prize_first >= 0),
  prize_second integer not null default 300 check (prize_second >= 0),
  prize_third integer not null default 150 check (prize_third >= 0),
  prize_mvp integer not null default 100 check (prize_mvp >= 0),
  prize_cap integer not null default 1050 check (prize_cap between 0 and 1050),
  settings jsonb,                                    -- regras e categorias congeladas no início
  draw jsonb not null default '{}'::jsonb,           -- sorteio auditado de desempate
  result jsonb,                                      -- classificação congelada no fechamento
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  closed_at timestamptz,
  settled_at timestamptz,
  settled_by uuid references public.users (id) on delete set null,
  check (ends_at > starts_at and ends_at <= starts_at + interval '14 days'),
  check (prize_first + prize_second + prize_third + prize_mvp <= prize_cap)
);
create unique index if not exists league_one_running on public.league_seasons ((true)) where status in ('SCHEDULED', 'ACTIVE');
create index if not exists league_seasons_start_idx on public.league_seasons (starts_at desc);

create table if not exists public.league_roster (
  season_id uuid not null references public.league_seasons (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  group_id uuid not null,
  group_name varchar(50) not null,
  primary key (season_id, user_id)
);
create index if not exists league_roster_group_idx on public.league_roster (season_id, group_id);

create table if not exists public.league_teams (
  season_id uuid not null references public.league_seasons (id) on delete cascade,
  group_id uuid not null,
  name varchar(50) not null,
  roster_size integer not null,
  eligible boolean not null,
  primary key (season_id, group_id)
);

-- Tentativas de desafio. O gabarito (answers) só sai daqui depois da resposta.
create table if not exists public.league_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('DAILY', 'STRATEGY', 'SIMULATOR')),
  day date not null,
  season_id uuid references public.league_seasons (id) on delete set null,
  questions jsonb not null,
  answers jsonb not null,
  given jsonb,
  total smallint not null,
  correct smallint,
  passed boolean,
  status text not null default 'OPEN' check (status in ('OPEN', 'DONE', 'EXPIRED')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  finished_at timestamptz
);
create unique index if not exists league_attempts_one_per_day on public.league_attempts (user_id, kind, day) where kind in ('DAILY', 'STRATEGY');
create index if not exists league_attempts_user_idx on public.league_attempts (user_id, created_at desc);
create index if not exists league_attempts_season_idx on public.league_attempts (season_id, user_id);
create index if not exists league_attempts_open_idx on public.league_attempts (expires_at) where status = 'OPEN';

-- Pontos competitivos (nunca viram saldo). Time: user_id nulo. ADJUST = ajuste auditado.
create table if not exists public.league_score_events (
  id bigint generated always as identity primary key,
  season_id uuid not null references public.league_seasons (id) on delete cascade,
  user_id uuid references public.users (id) on delete cascade,
  group_id uuid not null,
  category text not null,
  points integer not null,
  day date not null,
  ref_id uuid,
  note text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists league_score_ref_key on public.league_score_events (category, ref_id) where ref_id is not null;
create index if not exists league_score_season_idx on public.league_score_events (season_id, group_id, user_id);

-- Prêmios creditados: uma linha por temporada + categoria + quem recebe (idempotência).
create table if not exists public.league_rewards (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.league_seasons (id),
  category text not null check (category in ('FIRST', 'SECOND', 'THIRD', 'MVP')),
  user_id uuid not null references public.users (id),
  group_id uuid,
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (season_id, category, user_id)
);

create table if not exists public.league_achievements (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  code text not null check (code in ('ROYALTY', 'CARD_MASTER', 'DIAMOND', 'TEAM_PLAYER', 'HALL_OF_FAME', 'BJ_ELITE')),
  season_id uuid references public.league_seasons (id) on delete set null,
  detail text,
  title_until timestamptz,
  awarded_at timestamptz not null default now()
);
create unique index if not exists league_achievements_key on public.league_achievements
  (user_id, code, coalesce(season_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.league_posts (
  season_id uuid not null references public.league_seasons (id) on delete cascade,
  kind text not null check (kind in ('START', 'RESULT')),
  post_id uuid,
  created_at timestamptz not null default now(),
  primary key (season_id, kind)
);

create table if not exists public.league_audit (
  id bigint generated always as identity primary key,
  season_id uuid references public.league_seasons (id) on delete set null,
  actor_id uuid references public.users (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists league_audit_at_idx on public.league_audit (created_at desc);

-- Rodadas do Assistente marcadas pela própria pessoa: só estatística pessoal, sem pontos.
create table if not exists public.league_assistant_rounds (
  id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  result text not null check (result in ('WIN', 'LOSS', 'PUSH', 'BLACKJACK', 'SURRENDER')),
  created_at timestamptz not null default now()
);
create index if not exists league_assistant_user_idx on public.league_assistant_rounds (user_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['league_config', 'league_categories', 'league_seasons', 'league_roster', 'league_teams',
                           'league_attempts', 'league_score_events', 'league_rewards', 'league_achievements',
                           'league_posts', 'league_audit', 'league_assistant_rounds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
-- Administrador autorizado da Liga: Líder, Admin e Moderador SC (o Moderador comum não liquida prêmio).
create or replace function public.league_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() in ('LEADER', 'ADMIN'), false) or public.has_leader_powers()
$$;

-- Membro que pode jogar a Liga (sem Aliado, sem Lista de Espera, conta ativa).
create or replace function public.league_member_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users u where u.id = p_user and u.is_active and u.deleted_at is null
                  and u.role not in ('WAITLIST', 'ALLY'))
$$;

-- Chave estável (uuid) para idempotência de lançamentos que não nascem de uma tentativa.
create or replace function public.league_ref(p_text text) returns uuid
language sql immutable as $$ select md5(p_text)::uuid $$;

create or replace function public.league_log(p_season uuid, p_action text, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.league_audit (season_id, actor_id, action, details) values (p_season, auth.uid(), p_action, coalesce(p_details, '{}'::jsonb))
$$;

create or replace function public.league_grant_badge(p_user uuid, p_code text, p_season uuid, p_until timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.league_achievements (user_id, code, season_id, title_until,
    detail)
  values (p_user, p_code, p_season, p_until, (select name from public.league_seasons where id = p_season))
  on conflict do nothing;
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Pontuação: limites por categoria/período, trava por pessoa (ou equipe) e chave única.
-- Devolve os pontos lançados (0 = limite atingido, temporada fora do ar ou repetição).
-- ---------------------------------------------------------------------------
create or replace function public.league_award(p_season uuid, p_user uuid, p_group uuid, p_category text,
                                               p_ref uuid, p_actor uuid, p_note text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  c jsonb;
  v_day date;
  v_count integer;
  v_points integer;
begin
  select * into s from public.league_seasons where id = p_season;
  if not found or s.status <> 'ACTIVE' or now() < s.starts_at or now() >= s.ends_at then
    return 0;
  end if;
  c := s.settings->'categories'->p_category;
  if c is null or not coalesce((c->>'active')::boolean, false) then
    return 0;
  end if;
  v_points := (c->>'points')::integer;
  if v_points <= 0 or (c->>'scope' = 'TEAM') <> (p_user is null) then
    return 0;
  end if;
  v_day := (now() at time zone s.timezone)::date;
  perform pg_advisory_xact_lock(hashtextextended('league:' || p_season::text || ':' || coalesce(p_user, p_group)::text, 0));
  if c->>'scope' = 'TEAM' then
    select count(*) into v_count from public.league_score_events
     where season_id = p_season and group_id = p_group and user_id is null and category = p_category;
  elsif c->>'period' = 'DAY' then
    select count(*) into v_count from public.league_score_events
     where season_id = p_season and user_id = p_user and category = p_category and day = v_day;
  else
    select count(*) into v_count from public.league_score_events
     where season_id = p_season and user_id = p_user and category = p_category;
  end if;
  if v_count >= (c->>'max')::integer then
    return 0;
  end if;
  insert into public.league_score_events (season_id, user_id, group_id, category, points, day, ref_id, note, created_by)
  values (p_season, p_user, p_group, p_category, v_points, v_day, p_ref, p_note, p_actor)
  on conflict do nothing;
  if not found then
    return 0;
  end if;
  return v_points;
end $$;

-- Missão coletiva e meta de participação da equipe (conferidas a cada desafio e no relógio).
create or replace function public.league_check_team(p_season uuid, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  t public.league_teams;
  v_mission_days integer;
  v_goal_pct integer;
  v_days integer;
  v_ok boolean;
  v_member_days integer;
begin
  select * into s from public.league_seasons where id = p_season;
  select * into t from public.league_teams where season_id = p_season and group_id = p_group;
  if s.status <> 'ACTIVE' or t.group_id is null or not t.eligible then
    return;
  end if;
  v_mission_days := coalesce((s.settings->>'team_mission_days')::integer, 3);
  v_goal_pct := coalesce((s.settings->>'team_goal_pct')::integer, 70);
  v_days := greatest(1, ceil(extract(epoch from (s.ends_at - s.starts_at)) / 86400.0)::integer);

  -- Missão: todo o roster concluiu desafios (diário ou estratégia) em N dias diferentes.
  select bool_and(coalesce(d.n, 0) >= v_mission_days) into v_ok
    from public.league_roster r
    left join lateral (select count(distinct a.day) n from public.league_attempts a
                        where a.season_id = p_season and a.user_id = r.user_id and a.kind in ('DAILY', 'STRATEGY')
                          and a.status = 'DONE' and a.passed and a.finished_at < s.ends_at) d on true
   where r.season_id = p_season and r.group_id = p_group;
  if coalesce(v_ok, false) then
    if public.league_award(p_season, null, p_group, 'TEAM_MISSION', public.league_ref(p_season::text || p_group::text || 'TEAM_MISSION'),
                           null, 'Todo o roster concluiu desafios em ' || v_mission_days || ' dias') > 0 then
      perform public.league_grant_badge(r.user_id, 'TEAM_PLAYER', p_season, null)
         from public.league_roster r where r.season_id = p_season and r.group_id = p_group;
    end if;
  end if;

  -- Meta de participação: pessoa-dia com desafio concluído ≥ X% de (roster × dias da temporada).
  select count(distinct (a.user_id, a.day)) into v_member_days
    from public.league_attempts a join public.league_roster r on r.season_id = p_season and r.user_id = a.user_id and r.group_id = p_group
   where a.season_id = p_season and a.kind in ('DAILY', 'STRATEGY') and a.status = 'DONE' and a.passed and a.finished_at < s.ends_at;
  if v_member_days >= ceil(t.roster_size * v_days * v_goal_pct / 100.0) then
    perform public.league_award(p_season, null, p_group, 'TEAM_GOAL', public.league_ref(p_season::text || p_group::text || 'TEAM_GOAL'),
                                null, 'Meta de ' || v_goal_pct || '% de participação');
  end if;
end $$;

-- Conquistas que não dependem da liquidação (Blackjack Elite).
create or replace function public.league_check_badges(p_user uuid, p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_goal integer;
begin
  select elite_challenges into v_goal from public.league_config where id = 1;
  if (select count(*) from public.league_attempts where user_id = p_user and kind in ('DAILY', 'STRATEGY') and status = 'DONE' and passed) >= v_goal then
    perform public.league_grant_badge(p_user, 'BJ_ELITE', null, null);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Publicação automática no Feed (posts/curtidas/comentários de sempre). Uma por temporada e tipo.
-- A arte é um arquivo do app (caminho começando com "/"); o ?t= deixa o caminho único.
-- ---------------------------------------------------------------------------
create or replace function public.league_post(p_season uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v_author uuid;
  v_post uuid := gen_random_uuid();
  v_caption text;
  v_res jsonb;
  v_line text;
  v_teams text;
begin
  select * into s from public.league_seasons where id = p_season;
  v_author := case when p_kind = 'RESULT' then coalesce(s.settled_by, s.created_by) else s.created_by end;
  if not public.league_member_ok(v_author) then
    select id into v_author from public.users where role = 'LEADER' and is_active and deleted_at is null limit 1;
  end if;
  if v_author is null then
    return;
  end if;
  insert into public.league_posts (season_id, kind) values (p_season, p_kind) on conflict do nothing;
  if not found then
    return;
  end if;

  if p_kind = 'START' then
    select string_agg(name || ' (' || roster_size || ')', ', ' order by name) into v_teams
      from public.league_teams where season_id = p_season and eligible;
    v_caption := '🃏 Começou a ' || s.name || ' da Liga BlackJack Bræts! Vai até '
      || to_char(s.ends_at at time zone s.timezone, 'DD/MM "às" HH24"h"MI') || '. '
      || 'Desafios grátis e validados no app: nada de aposta. Prêmios em pontos Bræts: 1º ' || s.prize_first
      || ', 2º ' || s.prize_second || ', 3º ' || s.prize_third || ' e MVP ' || s.prize_mvp || '. '
      || coalesce('Equipes: ' || v_teams || '.', '');
  else
    v_res := public.league_standings(p_season);
    select string_agg(
             case (t->>'position')::integer when 1 then '🥇' when 2 then '🥈' else '🥉' end || ' ' || (t->>'name')
             || ' (índice ' || replace(t->>'index', '.', ',') || ')', ' · ' order by (t->>'position')::integer)
      into v_line
      from jsonb_array_elements(v_res->'teams') t
     where (t->>'position')::integer <= 3 and (t->>'index')::numeric > 0;
    v_caption := '🏆 Resultado oficial da ' || s.name || ' da Liga BlackJack Bræts: '
      || coalesce(v_line, 'sem equipe pontuando nesta temporada') || '.'
      || coalesce(' 💎 MVP: ' || (v_res->'mvp'->>'nickname') || ' (' || (v_res->'mvp'->>'points') || ' pts).', '')
      || ' Parabéns a todos que jogaram!';
  end if;

  insert into public.posts (id, author_id, caption, visibility) values (v_post, v_author, left(v_caption, 1000), 'ALL');
  insert into public.post_media (post_id, storage_path, position, width, height)
  values (v_post, '/liga/' || case when p_kind = 'START' then 'inicio' else 'resultado' end || '.svg?t=' || p_season::text, 0, 1080, 1080);
  update public.league_posts set post_id = v_post where season_id = p_season and kind = p_kind;
end $$;

-- ---------------------------------------------------------------------------
-- Relógio: SCHEDULED → ACTIVE (congela roster, regras e categorias) e ACTIVE → REVIEW.
-- Roda pelo pg_cron a cada 5 min e também quando alguém abre a Liga.
-- ---------------------------------------------------------------------------
create or replace function public.league_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  c public.league_config;
  g record;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('league_tick', 0)) then
    return;
  end if;
  select * into c from public.league_config where id = 1;

  for s in select * from public.league_seasons where status = 'SCHEDULED' and starts_at <= now() for update loop
    insert into public.league_roster (season_id, user_id, group_id, group_name)
    select s.id, u.id, g2.id, g2.name
      from public.users u join public.blackjack_groups g2 on g2.id = u.blackjack_group_id
     where u.is_active and u.deleted_at is null and u.role not in ('WAITLIST', 'ALLY')
    on conflict do nothing;
    insert into public.league_teams (season_id, group_id, name, roster_size, eligible)
    select s.id, r.group_id, min(r.group_name), count(*), count(*) >= c.min_team_size
      from public.league_roster r where r.season_id = s.id group by r.group_id
    on conflict do nothing;
    update public.league_seasons
       set status = 'ACTIVE', activated_at = now(),
           settings = jsonb_build_object(
             'min_team_size', c.min_team_size, 'eligibility_min_days', c.eligibility_min_days,
             'daily_min_correct', c.daily_min_correct, 'strategy_min_correct', c.strategy_min_correct,
             'team_mission_days', c.team_mission_days, 'team_goal_pct', c.team_goal_pct,
             'master_accuracy', c.master_accuracy, 'master_min_answers', c.master_min_answers,
             'title_days', c.title_days, 'hall_titles', c.hall_titles, 'rules', c.rules,
             'categories', (select jsonb_object_agg(code, jsonb_build_object('label', label, 'points', points, 'scope', scope,
                                                     'period', period, 'max', max_per_period, 'active', active))
                              from public.league_categories))
     where id = s.id;
    insert into public.league_audit (season_id, action, details)
    values (s.id, 'SEASON_ACTIVE', jsonb_build_object('roster', (select count(*) from public.league_roster where season_id = s.id)));
    perform public.league_post(s.id, 'START');
  end loop;

  -- Confere de novo as metas das equipes (cobre respostas que chegaram ao mesmo tempo).
  for g in select t.season_id, t.group_id from public.league_teams t join public.league_seasons s2 on s2.id = t.season_id
            where s2.status = 'ACTIVE' and t.eligible and now() < s2.ends_at loop
    perform public.league_check_team(g.season_id, g.group_id);
  end loop;

  for s in select * from public.league_seasons where status = 'ACTIVE' and ends_at <= now() for update loop
    update public.league_seasons set status = 'REVIEW', closed_at = now() where id = s.id;
    update public.league_seasons set result = public.league_standings(s.id) where id = s.id;
    insert into public.league_audit (season_id, action) values (s.id, 'SEASON_CLOSED');
  end loop;

  update public.league_attempts set status = 'EXPIRED', correct = 0, passed = false, finished_at = now()
   where status = 'OPEN' and expires_at < now() - interval '1 minute';
end $$;

-- ---------------------------------------------------------------------------
-- Classificação (calculada sempre no servidor). Índice normalizado = média individual do
-- roster congelado (inativos contam no divisor) + bônus coletivos. Desempate: taxa de
-- conclusão, acerto e sorteio auditado. Também monta o plano de prêmios com divisão inteira.
-- ---------------------------------------------------------------------------
create or replace function public.league_standings(p_season uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.league_seasons;
  v_days integer;
  v_min_days integer;
  v_members jsonb;
  v_teams jsonb;
  v_mvp jsonb;
  v_plan jsonb;
  v_need_team boolean;
  v_need_mvp boolean;
begin
  select * into s from public.league_seasons where id = p_season;
  if not found then
    return null;
  end if;
  v_days := greatest(1, ceil(extract(epoch from (least(coalesce(s.closed_at, now()), s.ends_at) - s.starts_at)) / 86400.0)::integer);
  v_min_days := coalesce((s.settings->>'eligibility_min_days')::integer, 2);

  if to_regclass('pg_temp._lg_m') is null then
    create temp table _lg_m (user_id uuid, group_id uuid, username text, nickname text, avatar_url text, role text,
    active boolean, points integer, passed integer, days integer, correct integer, answered integer, eligible boolean,
    completion numeric, accuracy numeric, draw integer) on commit drop;
  end if;
  truncate _lg_m;
  insert into _lg_m
  select r.user_id, r.group_id, u.username, u.nickname, u.avatar_url, u.role::text, u.is_active and u.deleted_at is null,
         coalesce(ev.points, 0), coalesce(at.passed, 0), coalesce(at.days, 0), coalesce(at.correct, 0), coalesce(at.answered, 0),
         false, 0, 0, (s.draw->'mvp'->>r.user_id::text)::integer
    from public.league_roster r
    join public.users u on u.id = r.user_id
    left join lateral (select sum(e.points)::integer points from public.league_score_events e
                        where e.season_id = s.id and e.user_id = r.user_id) ev on true
    left join lateral (select count(*) filter (where a.status = 'DONE' and a.passed and a.kind <> 'SIMULATOR')::integer passed,
                              count(distinct a.day) filter (where a.status = 'DONE' and a.kind <> 'SIMULATOR')::integer days,
                              coalesce(sum(a.correct), 0)::integer correct,
                              coalesce(sum(a.total), 0)::integer answered
                         from public.league_attempts a
                        where a.season_id = s.id and a.user_id = r.user_id and a.status in ('DONE', 'EXPIRED')
                          and coalesce(a.finished_at, a.expires_at) < s.ends_at) at on true
   where r.season_id = s.id;
  update _lg_m set eligible = active and days >= v_min_days,
                   completion = round(passed::numeric / (v_days * 2), 4),
                   accuracy = case when answered > 0 then round(correct::numeric / answered, 4) else 0 end;

  with t as (
    select lt.group_id, lt.name, lt.roster_size, lt.eligible,
           coalesce(sum(m.points), 0)::integer indiv,
           coalesce(sum(m.passed), 0)::integer passed,
           coalesce(sum(m.correct), 0)::integer correct,
           coalesce(sum(m.answered), 0)::integer answered,
           (select coalesce(sum(e.points), 0) from public.league_score_events e
             where e.season_id = s.id and e.user_id is null and e.group_id = lt.group_id)::integer bonus
      from public.league_teams lt left join _lg_m m on m.group_id = lt.group_id
     where lt.season_id = s.id
     group by lt.group_id, lt.name, lt.roster_size, lt.eligible
  ), t2 as (
    select t.*, t.indiv + t.bonus raw_total,
           round(t.indiv::numeric / greatest(t.roster_size, 1), 2) + t.bonus idx,
           round(t.passed::numeric / (greatest(t.roster_size, 1) * v_days * 2), 4) completion,
           case when t.answered > 0 then round(t.correct::numeric / t.answered, 4) else 0 end accuracy,
           (s.draw->'team'->>t.group_id::text)::integer draw
      from t
  ), t3 as (
    select t2.*,
           case when t2.eligible then row_number() over (order by t2.eligible desc, t2.idx desc, t2.completion desc, t2.accuracy desc,
                                                          t2.draw nulls last, t2.name, t2.group_id) end pos,
           count(*) over (partition by t2.eligible, t2.idx, t2.completion, t2.accuracy, t2.draw) > 1 tied
      from t2
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', group_id, 'name', name, 'roster_size', roster_size, 'eligible', eligible,
           'individual', indiv, 'bonus', bonus, 'raw_total', raw_total, 'index', idx,
           'completion', completion, 'accuracy', accuracy, 'position', pos, 'tied', tied and eligible and idx > 0,
           'draw', draw) order by pos nulls last, name), '[]'::jsonb),
         coalesce(bool_or(tied and eligible and idx > 0 and pos <= 3), false)
    into v_teams, v_need_team
    from t3;

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', user_id, 'group_id', group_id, 'username', username, 'nickname', nickname, 'avatar_url', avatar_url,
           'role', role, 'active', active, 'points', points, 'passed', passed, 'days', days, 'accuracy', accuracy,
           'completion', completion, 'answered', answered, 'eligible', eligible) order by points desc, nickname), '[]'::jsonb)
    into v_members from _lg_m;

  -- MVP: maior pontuação individual entre quem é elegível; mesmos critérios de desempate.
  with c as (
    select m.*, row_number() over (order by points desc, completion desc, accuracy desc, draw nulls last, nickname, user_id) rn,
           count(*) over (partition by points, completion, accuracy, draw) > 1 tied
      from _lg_m m where eligible and points > 0
  )
  select (select jsonb_build_object('user_id', user_id, 'username', username, 'nickname', nickname, 'avatar_url', avatar_url,
                                    'role', role, 'points', points, 'group_id', group_id, 'tied', tied) from c where rn = 1),
         coalesce((select tied from c where rn = 1), false)
    into v_mvp, v_need_mvp;

  -- Plano de prêmios: pote da equipe dividido em partes inteiras entre os elegíveis; a sobra
  -- de 1 ponto vai para os primeiros pela ordem estável do ID. Sem elegível, nada é emitido.
  with pots as (
    select (t->>'group_id')::uuid group_id, t->>'name' team, (t->>'position')::integer pos,
           case (t->>'position')::integer when 1 then 'FIRST' when 2 then 'SECOND' else 'THIRD' end category,
           case (t->>'position')::integer when 1 then s.prize_first when 2 then s.prize_second else s.prize_third end amount
      from jsonb_array_elements(v_teams) t
     where (t->>'position')::integer <= 3 and (t->>'index')::numeric > 0
  ), rec as (
    select p.*, m.user_id, m.nickname,
           row_number() over (partition by p.category order by m.user_id) rn,
           count(*) over (partition by p.category) n
      from pots p join _lg_m m on m.group_id = p.group_id and m.eligible
  ), lines as (
    select category, pos, group_id, team, amount, n,
           jsonb_agg(jsonb_build_object('user_id', user_id, 'nickname', nickname,
                                        'amount', amount / n + case when rn <= amount % n then 1 else 0 end) order by rn) recipients
      from rec where amount > 0 group by category, pos, group_id, team, amount, n
  )
  select coalesce(jsonb_agg(jsonb_build_object('category', category, 'group_id', group_id, 'team', team, 'amount', amount,
                                               'recipients', recipients) order by pos), '[]'::jsonb)
    into v_plan from lines;
  if v_mvp is not null and s.prize_mvp > 0 then
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('category', 'MVP', 'group_id', v_mvp->'group_id', 'team', null,
      'amount', s.prize_mvp, 'recipients', jsonb_build_array(jsonb_build_object('user_id', v_mvp->'user_id',
      'nickname', v_mvp->'nickname', 'amount', s.prize_mvp))));
  end if;

  return jsonb_build_object(
    'season', jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
                                 'timezone', s.timezone, 'prize_first', s.prize_first, 'prize_second', s.prize_second,
                                 'prize_third', s.prize_third, 'prize_mvp', s.prize_mvp, 'prize_cap', s.prize_cap,
                                 'min_team_size', s.settings->'min_team_size', 'eligibility_min_days', v_min_days),
    'days', v_days, 'teams', v_teams, 'members', v_members, 'mvp', v_mvp, 'plan', v_plan,
    'plan_total', (select coalesce(sum((r->>'amount')::integer), 0) from jsonb_array_elements(v_plan) p, jsonb_array_elements(p->'recipients') r),
    'needs_draw', jsonb_build_object('team', v_need_team, 'mvp', v_need_mvp),
    'hash', md5(v_plan::text));
end $$;

-- ---------------------------------------------------------------------------
-- Desafios grátis. O servidor do app gera as questões com o motor (lib/blackjack/engine.ts) e
-- grava gabarito aqui pela chave de serviço; a tela recebe só as questões. A resposta é
-- conferida aqui, uma vez só (tentativa única, trava, prazo). Abrir de novo devolve a mesma.
-- ---------------------------------------------------------------------------
create or replace function public.league_attempt_view(a public.league_attempts) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', a.id, 'kind', a.kind, 'status', a.status, 'day', a.day, 'questions', a.questions,
    'expires_at', a.expires_at, 'total', a.total, 'correct', a.correct, 'passed', a.passed, 'given', a.given,
    'answers', case when a.status = 'OPEN' then null else a.answers end, 'season_id', a.season_id)
$$;

create or replace function public.league_open_attempt(p_user uuid, p_kind text, p_questions jsonb, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.league_config;
  s public.league_seasons;
  a public.league_attempts;
  v_day date;
  v_size integer := case p_kind when 'DAILY' then 5 when 'STRATEGY' then 10 when 'SIMULATOR' then 1 end;
  v_season uuid;
begin
  perform public.require(public.league_member_ok(p_user), 'Só membros da Família jogam a Liga.');
  perform public.require(v_size is not null, 'Desafio inválido.');
  -- Liga desligada (feature flag): só a administração testa.
  perform public.require((select enabled from public.league_config where id = 1) or exists (
      select 1 from public.users where id = p_user and (role in ('LEADER', 'ADMIN') or server_mod_access)),
    'A Liga ainda não abriu.');
  perform public.league_tick();
  select * into c from public.league_config where id = 1;
  select * into s from public.league_seasons where status = 'ACTIVE' and now() >= starts_at and now() < ends_at limit 1;
  v_day := (now() at time zone coalesce(s.timezone, c.timezone))::date;
  if s.id is not null and exists (select 1 from public.league_roster where season_id = s.id and user_id = p_user) then
    v_season := s.id;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('league-open:' || p_user::text, 0));

  if p_kind = 'SIMULATOR' then
    select * into a from public.league_attempts where user_id = p_user and kind = 'SIMULATOR' and status = 'OPEN'
     order by created_at desc limit 1 for update;
  else
    select * into a from public.league_attempts where user_id = p_user and kind = p_kind and day = v_day for update;
  end if;
  if found then
    if a.status = 'OPEN' and a.expires_at < now() then
      update public.league_attempts set status = 'EXPIRED', correct = 0, passed = false, finished_at = now()
       where id = a.id returning * into a;
    end if;
    if p_kind <> 'SIMULATOR' or a.status = 'OPEN' then
      return public.league_attempt_view(a) || jsonb_build_object('existing', true);
    end if;
  end if;

  if p_kind = 'SIMULATOR' then
    perform public.require((select count(*) from public.league_attempts where user_id = p_user and kind = 'SIMULATOR'
                             and created_at > now() - interval '1 hour') < 120,
      'Muitas mãos seguidas. Respire um pouco e volte daqui a alguns minutos.');
  end if;
  perform public.require(jsonb_typeof(p_questions) = 'array' and jsonb_array_length(p_questions) = v_size
                         and jsonb_typeof(p_answers) = 'array' and jsonb_array_length(p_answers) = v_size
                         and not exists (select 1 from jsonb_array_elements(p_answers) x where jsonb_typeof(x) <> 'string'),
    'Desafio mal formado.');

  insert into public.league_attempts (user_id, kind, day, season_id, questions, answers, total, expires_at)
  values (p_user, p_kind, v_day, v_season, p_questions, p_answers, v_size,
          now() + case p_kind when 'DAILY' then interval '15 minutes' when 'STRATEGY' then interval '20 minutes' else interval '3 minutes' end)
  returning * into a;
  return public.league_attempt_view(a) || jsonb_build_object('existing', false);
end $$;

create or replace function public.league_submit_attempt(p_attempt uuid, p_given jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.league_attempts;
  s public.league_seasons;
  c public.league_config;
  v_correct integer := 0;
  v_min integer;
  v_group uuid;
  v_points integer := 0;
  v_why text;
  i integer;
begin
  perform public.require(public.league_member_ok(auth.uid()), 'Só membros da Família jogam a Liga.');
  select * into a from public.league_attempts where id = p_attempt and user_id = auth.uid() for update;
  perform public.require(found, 'Desafio não encontrado.');
  if a.status <> 'OPEN' then
    return public.league_attempt_view(a) || jsonb_build_object('repeat', true, 'points', 0);
  end if;
  if now() > a.expires_at + interval '30 seconds' then
    update public.league_attempts set status = 'EXPIRED', correct = 0, passed = false, finished_at = now()
     where id = a.id returning * into a;
    return public.league_attempt_view(a) || jsonb_build_object('points', 0, 'why', 'EXPIRED');
  end if;
  perform public.require(jsonb_typeof(p_given) = 'array' and jsonb_array_length(p_given) = a.total,
    'Responda todas as perguntas.');
  for i in 0 .. a.total - 1 loop
    if p_given->>i is not null and p_given->>i = a.answers->>i then
      v_correct := v_correct + 1;
    end if;
  end loop;

  select * into s from public.league_seasons where id = a.season_id;
  select * into c from public.league_config where id = 1;
  v_min := case a.kind
    when 'DAILY' then coalesce((s.settings->>'daily_min_correct')::integer, c.daily_min_correct)
    when 'STRATEGY' then coalesce((s.settings->>'strategy_min_correct')::integer, c.strategy_min_correct)
    else 1 end;
  update public.league_attempts
     set given = p_given, correct = v_correct, passed = v_correct >= v_min, status = 'DONE', finished_at = now()
   where id = a.id returning * into a;

  if a.season_id is null then
    v_why := 'NO_SEASON';
  elsif not a.passed then
    v_why := 'NOT_PASSED';
  else
    select group_id into v_group from public.league_roster where season_id = a.season_id and user_id = auth.uid();
    v_points := public.league_award(a.season_id, auth.uid(), v_group,
      case a.kind when 'DAILY' then 'DAILY_CHALLENGE' when 'STRATEGY' then 'STRATEGY_CHALLENGE' else 'SIMULATOR_DECISION' end,
      a.id, null, null);
    if v_points = 0 then
      v_why := 'LIMIT_OR_CLOSED';
    end if;
    perform public.league_check_team(a.season_id, v_group);
  end if;
  perform public.league_check_badges(auth.uid(), a.season_id);
  return public.league_attempt_view(a) || jsonb_build_object('points', v_points, 'why', v_why, 'min', v_min);
end $$;

-- Rodada do Assistente (autodeclarada): só estatística pessoal.
create or replace function public.assistant_log_round(p_id uuid, p_result text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_member(), 'Só membros usam o Assistente.');
  perform public.require(p_result in ('WIN', 'LOSS', 'PUSH', 'BLACKJACK', 'SURRENDER'), 'Resultado inválido.');
  perform public.require((select count(*) from public.league_assistant_rounds where user_id = auth.uid()
                           and created_at > now() - interval '1 day') < 600, 'Limite de rodadas do dia atingido.');
  insert into public.league_assistant_rounds (id, user_id, result) values (p_id, auth.uid(), p_result) on conflict (id) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Leituras dos membros
-- ---------------------------------------------------------------------------
create or replace function public.league_current_season() returns public.league_seasons
language sql stable security definer set search_path = public as $$
  select * from public.league_seasons where status in ('ACTIVE', 'SCHEDULED', 'REVIEW', 'SETTLED')
   order by (status = 'ACTIVE') desc, (status = 'SCHEDULED') desc, starts_at desc limit 1
$$;

create or replace function public.league_home() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.league_config;
  s public.league_seasons;
  v_admin boolean := public.league_is_admin();
  v_tz text;
  v_day date;
  v_st jsonb;
  v_me jsonb;
  v_team jsonb;
  v_my public.league_roster;
  v_cats jsonb;
begin
  if not public.is_member() then
    return null;
  end if;
  perform public.league_tick();
  select * into c from public.league_config where id = 1;
  if not c.enabled and not v_admin then
    return jsonb_build_object('visible', false, 'enabled', false, 'live_tips', c.live_tips, 'rules', c.rules);
  end if;
  s := public.league_current_season();
  v_tz := case when s.status = 'ACTIVE' then s.timezone else c.timezone end;
  v_day := (now() at time zone v_tz)::date;
  select * into v_my from public.league_roster where season_id = s.id and user_id = auth.uid();
  if s.status in ('ACTIVE', 'REVIEW', 'SETTLED') then
    v_st := public.league_standings(s.id);
    select t into v_team from jsonb_array_elements(v_st->'teams') t where (t->>'group_id')::uuid = v_my.group_id;
    select m into v_me from jsonb_array_elements(v_st->'members') m where (m->>'user_id')::uuid = auth.uid();
  end if;
  v_cats := case when s.status = 'ACTIVE' then s.settings->'categories' else
    (select jsonb_object_agg(code, jsonb_build_object('label', label, 'points', points, 'scope', scope, 'period', period,
                                                      'max', max_per_period, 'active', active)) from public.league_categories) end;

  return jsonb_build_object(
    'visible', true, 'enabled', c.enabled, 'is_admin', v_admin, 'live_tips', c.live_tips,
    'rules', case when s.status = 'ACTIVE' then coalesce(s.settings->'rules', c.rules) else c.rules end,
    'timezone', v_tz, 'today', v_day, 'categories', v_cats,
    'daily_min', coalesce(case when s.status = 'ACTIVE' then (s.settings->>'daily_min_correct')::integer end, c.daily_min_correct),
    'strategy_min', coalesce(case when s.status = 'ACTIVE' then (s.settings->>'strategy_min_correct')::integer end, c.strategy_min_correct),
    'season', case when s.id is null then null else jsonb_build_object(
      'id', s.id, 'name', s.name, 'status', s.status, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'timezone', s.timezone,
      'prize_first', s.prize_first, 'prize_second', s.prize_second, 'prize_third', s.prize_third, 'prize_mvp', s.prize_mvp,
      'prize_cap', s.prize_cap, 'teams', jsonb_array_length(coalesce(v_st->'teams', '[]'::jsonb)),
      'min_team_size', coalesce((s.settings->>'min_team_size')::integer, c.min_team_size),
      'eligibility_min_days', coalesce((s.settings->>'eligibility_min_days')::integer, c.eligibility_min_days)) end,
    'me', jsonb_build_object('in_roster', v_my.user_id is not null, 'group_id', v_my.group_id, 'group_name', v_my.group_name,
      'points', coalesce((v_me->>'points')::integer, 0), 'days', coalesce((v_me->>'days')::integer, 0),
      'eligible', coalesce((v_me->>'eligible')::boolean, false), 'accuracy', v_me->'accuracy'),
    'team', v_team,
    'mvp', v_st->'mvp',
    'daily', (select public.league_attempt_view(a) - 'questions' - 'answers' - 'given' from public.league_attempts a
               where a.user_id = auth.uid() and a.kind = 'DAILY' and a.day = v_day),
    'strategy', (select public.league_attempt_view(a) - 'questions' - 'answers' - 'given' from public.league_attempts a
                  where a.user_id = auth.uid() and a.kind = 'STRATEGY' and a.day = v_day),
    'sim_points_today', (select coalesce(sum(points), 0) from public.league_score_events
                          where season_id = s.id and user_id = auth.uid() and category = 'SIMULATOR_DECISION' and day = v_day),
    'sim_correct_today', (select count(*) from public.league_attempts where user_id = auth.uid() and kind = 'SIMULATOR'
                           and day = v_day and status = 'DONE' and passed),
    'sim_done_today', (select count(*) from public.league_attempts where user_id = auth.uid() and kind = 'SIMULATOR'
                        and day = v_day and status <> 'OPEN'));
end $$;

create or replace function public.league_ranking(p_season uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v jsonb;
begin
  if not public.is_member() then
    return null;
  end if;
  perform public.require((select enabled from public.league_config where id = 1) or public.league_is_admin(), 'A Liga ainda não abriu.');
  perform public.league_tick();
  if p_season is null then
    s := public.league_current_season();
  else
    select * into s from public.league_seasons where id = p_season and status in ('ACTIVE', 'REVIEW', 'SETTLED');
  end if;
  if s.id is null then
    v := jsonb_build_object('season', null);
  elsif s.status = 'SCHEDULED' then
    v := jsonb_build_object('season', jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status, 'starts_at', s.starts_at,
      'ends_at', s.ends_at, 'timezone', s.timezone, 'prize_first', s.prize_first, 'prize_second', s.prize_second,
      'prize_third', s.prize_third, 'prize_mvp', s.prize_mvp), 'teams', '[]'::jsonb, 'members', '[]'::jsonb);
  else
    v := public.league_standings(s.id);
    if not public.league_is_admin() then
      v := v - 'hash';
    end if;
  end if;
  return v || jsonb_build_object('me', auth.uid(), 'seasons',
    (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'status', status, 'starts_at', starts_at) order by starts_at desc), '[]'::jsonb)
       from public.league_seasons where status in ('ACTIVE', 'REVIEW', 'SETTLED')));
end $$;

create or replace function public.league_my_stats() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then
    return null;
  end if;
  return jsonb_build_object(
    'by_kind', (select coalesce(jsonb_object_agg(kind, x), '{}'::jsonb) from (
       select kind, jsonb_build_object('done', count(*) filter (where status = 'DONE'),
                                       'passed', count(*) filter (where passed),
                                       'expired', count(*) filter (where status = 'EXPIRED'),
                                       'correct', coalesce(sum(correct), 0), 'answered', coalesce(sum(total) filter (where status <> 'OPEN'), 0)) x
         from public.league_attempts where user_id = auth.uid() group by kind) k),
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'day', day, 'status', status, 'correct', correct,
                                                           'total', total, 'passed', passed, 'at', created_at) order by created_at desc), '[]'::jsonb)
                 from (select * from public.league_attempts where user_id = auth.uid() and status <> 'OPEN' order by created_at desc limit 20) r),
    'seasons', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', s.id, 'name', s.name, 'status', s.status, 'starts_at', s.starts_at, 'team', r.group_name,
                   'points', (select coalesce(sum(points), 0) from public.league_score_events e where e.season_id = s.id and e.user_id = auth.uid()),
                   'position', (select (t->>'position')::integer from jsonb_array_elements(s.result->'teams') t where (t->>'group_id')::uuid = r.group_id),
                   'prize', (select coalesce(sum(amount), 0) from public.league_rewards w where w.season_id = s.id and w.user_id = auth.uid()))
                 order by s.starts_at desc), '[]'::jsonb)
                  from public.league_roster r join public.league_seasons s on s.id = r.season_id
                 where r.user_id = auth.uid() and s.status <> 'CANCELLED'),
    'prizes_total', (select coalesce(sum(amount), 0) from public.league_rewards where user_id = auth.uid()),
    'assistant', (select jsonb_build_object('rounds', count(*), 'wins', count(*) filter (where result = 'WIN'),
                                            'blackjacks', count(*) filter (where result = 'BLACKJACK'),
                                            'losses', count(*) filter (where result = 'LOSS'),
                                            'pushes', count(*) filter (where result = 'PUSH'),
                                            'surrenders', count(*) filter (where result = 'SURRENDER'))
                    from public.league_assistant_rounds where user_id = auth.uid()));
end $$;

-- Conquistas de alguém (perfil e tela de Conquistas). Sem valor monetário, nunca vendidas.
create or replace function public.league_badges(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_active_user() then coalesce((
    select jsonb_agg(jsonb_build_object('code', a.code, 'season', a.detail, 'awarded_at', a.awarded_at, 'title_until', a.title_until,
                              'title_active', coalesce(a.title_until > now(), false))
           order by a.awarded_at desc)
      from public.league_achievements a where a.user_id = coalesce(p_user, auth.uid())), '[]'::jsonb) end
$$;

create or replace function public.league_hall() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_member() then jsonb_build_object(
    'seasons', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'ends_at', s.ends_at,
        'champion', (select t->>'name' from jsonb_array_elements(s.result->'teams') t
                      where (t->>'position')::integer = 1 and (t->>'index')::numeric > 0),
        'mvp', s.result->'mvp'->>'nickname',
        'mvp_username', s.result->'mvp'->>'username') order by s.ends_at desc)
      from public.league_seasons s where s.status = 'SETTLED'), '[]'::jsonb),
    'legends', coalesce((select jsonb_agg(jsonb_build_object('username', u.username, 'nickname', u.nickname, 'avatar_url', u.avatar_url,
        'role', u.role, 'titles', (select count(*) from public.league_achievements r where r.user_id = u.id and r.code = 'ROYALTY'))
        order by u.nickname)
      from public.users u where u.is_active and exists (select 1 from public.league_achievements h where h.user_id = u.id and h.code = 'HALL_OF_FAME')), '[]'::jsonb))
  end
$$;

-- ---------------------------------------------------------------------------
-- Administração (Líder, Admin, Moderador SC). Tudo auditado em league_audit.
-- ---------------------------------------------------------------------------
create or replace function public.league_admin_overview() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.league_tick();
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.league_config c where id = 1),
    'categories', (select jsonb_agg(to_jsonb(k) order by position) from public.league_categories k),
    'seasons', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status, 'starts_at', s.starts_at,
                  'ends_at', s.ends_at, 'timezone', s.timezone, 'prize_first', s.prize_first, 'prize_second', s.prize_second,
                  'prize_third', s.prize_third, 'prize_mvp', s.prize_mvp, 'prize_cap', s.prize_cap,
                  'roster', (select count(*) from public.league_roster r where r.season_id = s.id),
                  'paid', (select coalesce(sum(amount), 0) from public.league_rewards w where w.season_id = s.id))
                  order by s.starts_at desc), '[]'::jsonb) from public.league_seasons s),
    'audit', (select coalesce(jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action, 'details', a.details,
                 'actor', u.nickname, 'season', s.name) order by a.created_at desc), '[]'::jsonb)
                from (select * from public.league_audit order by created_at desc limit 60) a
                left join public.users u on u.id = a.actor_id left join public.league_seasons s on s.id = a.season_id),
    'economy', jsonb_build_object(
      'league_total', (select coalesce(sum(delta), 0) from public.points_ledger where reason in ('LEAGUE_PRIZE', 'LEAGUE_ADJUST')),
      'league_30d', (select coalesce(sum(delta), 0) from public.points_ledger where reason in ('LEAGUE_PRIZE', 'LEAGUE_ADJUST') and created_at > now() - interval '30 days'),
      'checkin_30d', (select coalesce(sum(delta), 0) from public.points_ledger where reason = 'CHECKIN' and created_at > now() - interval '30 days'),
      'spent_30d', (select coalesce(-sum(delta), 0) from public.points_ledger where reason = 'GIFT_SENT' and created_at > now() - interval '30 days'),
      'avg_balance', (select round(avg(checkin_points)) from public.users where is_active and deleted_at is null and role not in ('WAITLIST', 'ALLY'))));
end $$;

create or replace function public.league_save_config(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
  v_tz text := p->>'timezone';
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.require(v_tz is null or exists (select 1 from pg_timezone_names where name = v_tz), 'Fuso horário inválido.');
  perform public.require(p->'rules' is null or jsonb_typeof(p->'rules') = 'object', 'Regras inválidas.');
  select to_jsonb(c) into v_old from public.league_config c where id = 1 for update;
  update public.league_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    live_tips = coalesce((p->>'live_tips')::boolean, live_tips),
    timezone = coalesce(v_tz, timezone),
    rules = coalesce(p->'rules', rules),
    min_team_size = coalesce((p->>'min_team_size')::smallint, min_team_size),
    eligibility_min_days = coalesce((p->>'eligibility_min_days')::smallint, eligibility_min_days),
    daily_min_correct = coalesce((p->>'daily_min_correct')::smallint, daily_min_correct),
    strategy_min_correct = coalesce((p->>'strategy_min_correct')::smallint, strategy_min_correct),
    team_mission_days = coalesce((p->>'team_mission_days')::smallint, team_mission_days),
    team_goal_pct = coalesce((p->>'team_goal_pct')::smallint, team_goal_pct),
    master_accuracy = coalesce((p->>'master_accuracy')::smallint, master_accuracy),
    master_min_answers = coalesce((p->>'master_min_answers')::integer, master_min_answers),
    elite_challenges = coalesce((p->>'elite_challenges')::integer, elite_challenges),
    hall_titles = coalesce((p->>'hall_titles')::smallint, hall_titles),
    title_days = coalesce((p->>'title_days')::smallint, title_days),
    updated_by = auth.uid(), updated_at = now()
   where id = 1;
  perform public.league_log(null, 'CONFIG', jsonb_build_object('before', v_old - 'updated_at' - 'updated_by', 'changes', p));
end $$;

-- Pontos e limites valem para as temporadas que começarem depois (as ativas usam o retrato do início).
create or replace function public.league_save_category(p_code text, p_points integer, p_max integer, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_old jsonb;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  select to_jsonb(k) into v_old from public.league_categories k where code = p_code for update;
  perform public.require(v_old is not null, 'Categoria não encontrada.');
  update public.league_categories set points = p_points, max_per_period = p_max, active = p_active where code = p_code;
  perform public.league_log(null, 'CATEGORY', jsonb_build_object('code', p_code, 'before', v_old,
    'after', jsonb_build_object('points', p_points, 'max', p_max, 'active', p_active)));
end $$;

create or replace function public.league_save_season(p_id uuid, p_name text, p_starts timestamptz, p_ends timestamptz, p_tz text,
  p_first integer, p_second integer, p_third integer, p_mvp integer, p_cap integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v_id uuid := p_id;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 1 and 60, 'Dê um nome à temporada (até 60 letras).');
  perform public.require(p_ends > p_starts and p_ends <= p_starts + interval '14 days', 'A temporada vai de 1 a 14 dias (o padrão é uma semana).');
  perform public.require(p_ends > now(), 'O fim da temporada já passou.');
  perform public.require(exists (select 1 from pg_timezone_names where name = p_tz), 'Fuso horário inválido.');
  perform public.require(least(p_first, p_second, p_third, p_mvp) >= 0 and p_cap between 0 and 1050
                         and p_first + p_second + p_third + p_mvp <= p_cap,
    'A soma dos prêmios precisa caber no teto (no máximo 1.050 pontos).');
  perform public.require(not exists (select 1 from public.league_seasons x where x.id is distinct from p_id and x.status <> 'CANCELLED'
                                       and tstzrange(x.starts_at, x.ends_at) && tstzrange(p_starts, p_ends)),
    'Já existe uma temporada nesse período.');
  if p_id is null then
    insert into public.league_seasons (name, starts_at, ends_at, timezone, prize_first, prize_second, prize_third, prize_mvp, prize_cap, created_by)
    values (trim(p_name), p_starts, p_ends, p_tz, p_first, p_second, p_third, p_mvp, p_cap, auth.uid()) returning id into v_id;
    perform public.league_log(v_id, 'SEASON_CREATED', jsonb_build_object('name', p_name, 'starts_at', p_starts, 'ends_at', p_ends,
      'timezone', p_tz, 'prizes', jsonb_build_array(p_first, p_second, p_third, p_mvp), 'cap', p_cap));
  else
    select * into s from public.league_seasons where id = p_id for update;
    perform public.require(found and s.status in ('DRAFT', 'SCHEDULED'), 'Só dá para editar temporada antes de começar.');
    update public.league_seasons set name = trim(p_name), starts_at = p_starts, ends_at = p_ends, timezone = p_tz,
      prize_first = p_first, prize_second = p_second, prize_third = p_third, prize_mvp = p_mvp, prize_cap = p_cap
     where id = p_id;
    perform public.league_log(p_id, 'SEASON_EDITED', jsonb_build_object(
      'before', jsonb_build_object('name', s.name, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'timezone', s.timezone,
                                   'prizes', jsonb_build_array(s.prize_first, s.prize_second, s.prize_third, s.prize_mvp), 'cap', s.prize_cap),
      'after', jsonb_build_object('name', p_name, 'starts_at', p_starts, 'ends_at', p_ends, 'timezone', p_tz,
                                  'prizes', jsonb_build_array(p_first, p_second, p_third, p_mvp), 'cap', p_cap)));
  end if;
  return v_id;
end $$;

-- SCHEDULE (rascunho → agendada), UNSCHEDULE (agendada → rascunho), CANCEL (com motivo; sem prêmios).
create or replace function public.league_season_action(p_id uuid, p_action text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.league_seasons;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  select * into s from public.league_seasons where id = p_id for update;
  perform public.require(found, 'Temporada não encontrada.');
  if p_action = 'SCHEDULE' then
    perform public.require(s.status = 'DRAFT', 'Só um rascunho pode ser agendado.');
    perform public.require(s.ends_at > now(), 'O fim da temporada já passou.');
    perform public.require(not exists (select 1 from public.league_seasons where status in ('SCHEDULED', 'ACTIVE')),
      'Já há uma temporada agendada ou em andamento.');
    update public.league_seasons set status = 'SCHEDULED' where id = p_id;
  elsif p_action = 'UNSCHEDULE' then
    perform public.require(s.status = 'SCHEDULED', 'A temporada não está agendada.');
    update public.league_seasons set status = 'DRAFT' where id = p_id;
  elsif p_action = 'CANCEL' then
    perform public.require(s.status in ('DRAFT', 'SCHEDULED', 'ACTIVE', 'REVIEW'), 'Essa temporada não pode mais ser cancelada.');
    perform public.require(length(trim(coalesce(p_reason, ''))) >= 10, 'Explique o motivo (pelo menos 10 letras).');
    update public.league_seasons set status = 'CANCELLED', closed_at = coalesce(closed_at, now()) where id = p_id;
  else
    raise exception 'Ação inválida.' using errcode = 'P0001';
  end if;
  perform public.league_log(p_id, 'SEASON_' || p_action, jsonb_build_object('from', s.status, 'reason', p_reason));
  perform public.league_tick();
end $$;

-- Ajuste de pontos competitivos (pessoa do roster ou equipe), com motivo. Nunca mexe no saldo.
create or replace function public.league_adjust_score(p_season uuid, p_user uuid, p_group uuid, p_points integer, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v_group uuid := p_group;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  select * into s from public.league_seasons where id = p_season for update;
  perform public.require(found and s.status in ('ACTIVE', 'REVIEW'), 'Ajustes só com a temporada em andamento ou em revisão.');
  perform public.require(length(trim(coalesce(p_reason, ''))) >= 10, 'Explique o motivo (pelo menos 10 letras).');
  perform public.require(p_points <> 0 and p_points between -500 and 500, 'O ajuste vai de -500 a 500 pontos.');
  if p_user is not null then
    select group_id into v_group from public.league_roster where season_id = p_season and user_id = p_user;
    perform public.require(v_group is not null, 'Essa pessoa não está no roster congelado da temporada.');
  else
    perform public.require(exists (select 1 from public.league_teams where season_id = p_season and group_id = p_group),
      'Equipe fora da temporada.');
  end if;
  insert into public.league_score_events (season_id, user_id, group_id, category, points, day, note, created_by)
  values (p_season, p_user, v_group, 'ADJUST', p_points, (now() at time zone s.timezone)::date, trim(p_reason), auth.uid());
  perform public.league_log(p_season, 'SCORE_ADJUST', jsonb_build_object('user', p_user, 'group', v_group, 'points', p_points, 'reason', p_reason));
  if s.status = 'REVIEW' then
    update public.league_seasons set result = public.league_standings(p_season) where id = p_season;
  end if;
end $$;

-- Participação validada em evento educativo (1 por temporada por pessoa, pela categoria EDU_EVENT).
create or replace function public.league_grant_edu(p_season uuid, p_users uuid[], p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_group uuid;
  v_ok integer := 0;
  v_skip integer := 0;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.require(length(trim(coalesce(p_reason, ''))) >= 10, 'Descreva o evento e a evidência (pelo menos 10 letras).');
  perform public.require(coalesce(array_length(p_users, 1), 0) between 1 and 200, 'Escolha quem participou.');
  perform public.require(exists (select 1 from public.league_seasons where id = p_season and status = 'ACTIVE' and now() < ends_at),
    'Só com a temporada em andamento.');
  foreach v_user in array p_users loop
    select group_id into v_group from public.league_roster where season_id = p_season and user_id = v_user;
    if v_group is not null and public.league_award(p_season, v_user, v_group, 'EDU_EVENT',
         public.league_ref(p_season::text || v_user::text || 'EDU_EVENT'), auth.uid(), trim(p_reason)) > 0 then
      v_ok := v_ok + 1;
      perform public.league_check_team(p_season, v_group);
    else
      v_skip := v_skip + 1;
    end if;
  end loop;
  perform public.league_log(p_season, 'EDU_EVENT', jsonb_build_object('users', p_users, 'granted', v_ok, 'skipped', v_skip, 'reason', p_reason));
  return jsonb_build_object('granted', v_ok, 'skipped', v_skip);
end $$;

-- Sorteio auditado para empate que sobra depois de conclusão e acerto. Uma vez por empate.
create or replace function public.league_draw(p_season uuid, p_target text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v jsonb;
  v_ids text[];
  v_map jsonb := '{}'::jsonb;
  v_base integer;
  i integer;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  select * into s from public.league_seasons where id = p_season for update;
  perform public.require(found and s.status = 'REVIEW', 'O sorteio é feito com a temporada fechada, antes de liquidar.');
  v := public.league_standings(p_season);
  if p_target = 'TEAM' then
    select array_agg(t2->>'group_id' order by random()) into v_ids
      from jsonb_array_elements(v->'teams') t2
     where (t2->>'tied')::boolean and (t2->>'draw') is null
       and exists (select 1 from jsonb_array_elements(v->'teams') k
                    where (k->>'tied')::boolean and (k->>'position')::integer <= 3
                      and k->'index' = t2->'index' and k->'completion' = t2->'completion' and k->'accuracy' = t2->'accuracy');
  elsif p_target = 'MVP' then
    select array_agg(m->>'user_id' order by random()) into v_ids
      from jsonb_array_elements(v->'members') m
     where (m->>'eligible')::boolean and (m->>'points')::integer > 0 and (s.draw->'mvp'->>(m->>'user_id')) is null
       and m->'points' = v->'mvp'->'points'
       and exists (select 1 from jsonb_array_elements(v->'members') top
                    where top->>'user_id' = v->'mvp'->>'user_id' and top->'completion' = m->'completion' and top->'accuracy' = m->'accuracy');
    perform public.require((v->'mvp'->>'tied')::boolean, 'Não há empate de MVP para sortear.');
  else
    raise exception 'Sorteio inválido.' using errcode = 'P0001';
  end if;
  perform public.require(coalesce(array_length(v_ids, 1), 0) >= 2, 'Não há empate para sortear.');
  v_base := coalesce((select max(value::integer) from jsonb_each_text(coalesce(s.draw->lower(p_target), '{}'::jsonb))), 0);
  for i in 1 .. array_length(v_ids, 1) loop
    v_map := v_map || jsonb_build_object(v_ids[i], v_base + i);
  end loop;
  update public.league_seasons
     set draw = jsonb_set(draw, array[lower(p_target)], coalesce(draw->lower(p_target), '{}'::jsonb) || v_map)
   where id = p_season;
  update public.league_seasons set result = public.league_standings(p_season) where id = p_season;
  perform public.league_log(p_season, 'DRAW_' || p_target, jsonb_build_object('order', to_jsonb(v_ids)));
  return v_map;
end $$;

create or replace function public.league_settlement_preview(p_season uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.league_tick();
  return public.league_standings(p_season) || jsonb_build_object('rewards',
    (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'category', w.category, 'user_id', w.user_id, 'nickname', u.nickname,
                                                  'amount', w.amount, 'at', w.created_at) order by w.category, u.nickname), '[]'::jsonb)
       from public.league_rewards w join public.users u on u.id = w.user_id where w.season_id = p_season));
end $$;

-- Liquidação: confere a prévia aprovada (hash), credita na carteira de uma vez (tudo ou nada),
-- com chave única por temporada + categoria + pessoa. Repetir não paga de novo.
create or replace function public.league_settle(p_season uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.league_seasons;
  v jsonb;
  v_line jsonb;
  v_rec jsonb;
  v_reward uuid;
  v_bal integer;
  v_paid integer := 0;
  v_count integer := 0;
  v_label text;
  v_until timestamptz;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  select * into s from public.league_seasons where id = p_season for update;
  perform public.require(found, 'Temporada não encontrada.');
  if s.status = 'SETTLED' then
    return jsonb_build_object('already', true, 'paid', (select coalesce(sum(amount), 0) from public.league_rewards where season_id = p_season));
  end if;
  perform public.require(s.status = 'REVIEW', 'A temporada precisa estar fechada (em revisão) para liquidar.');
  v := public.league_standings(p_season);
  perform public.require(not (v->'needs_draw'->>'team')::boolean and not (v->'needs_draw'->>'mvp')::boolean,
    'Há empate sem desempate. Faça o sorteio auditado antes de liquidar.');
  perform public.require(v->>'hash' = p_hash, 'A classificação mudou desde a prévia. Revise de novo antes de aprovar.');
  perform public.require((v->>'plan_total')::integer <= s.prize_cap and (v->>'plan_total')::integer <= 1050,
    'O total passa do teto da temporada.');
  v_until := now() + make_interval(days => coalesce((s.settings->>'title_days')::integer, 7));

  for v_line in select * from jsonb_array_elements(v->'plan') loop
    v_label := case v_line->>'category' when 'FIRST' then '1º lugar' when 'SECOND' then '2º lugar' when 'THIRD' then '3º lugar' else 'MVP' end;
    for v_rec in select * from jsonb_array_elements(v_line->'recipients') loop
      v_reward := null;
      insert into public.league_rewards (season_id, category, user_id, group_id, amount)
      values (p_season, v_line->>'category', (v_rec->>'user_id')::uuid, nullif(v_line->>'group_id', '')::uuid, (v_rec->>'amount')::integer)
      on conflict do nothing returning id into v_reward;
      if v_reward is not null and (v_rec->>'amount')::integer > 0 then
        update public.users set checkin_points = checkin_points + (v_rec->>'amount')::integer
         where id = (v_rec->>'user_id')::uuid and is_active and deleted_at is null returning checkin_points into v_bal;
        if not found then
          raise exception 'Não foi possível creditar %. Nada foi pago; atualize a prévia.', v_rec->>'nickname' using errcode = 'P0001';
        end if;
        insert into public.points_ledger (user_id, delta, balance_after, reason, ref_id)
        values ((v_rec->>'user_id')::uuid, (v_rec->>'amount')::integer, v_bal, 'LEAGUE_PRIZE', v_reward);
        insert into public.notifications (user_id, actor_id, type, preview)
        values ((v_rec->>'user_id')::uuid, null, 'LEAGUE_PRIZE',
                left('Você ganhou ' || (v_rec->>'amount') || ' pontos Bræts na ' || s.name || ' (' || v_label || ')!', 140));
        v_paid := v_paid + (v_rec->>'amount')::integer;
        v_count := v_count + 1;
      end if;
      if v_line->>'category' = 'FIRST' then
        perform public.league_grant_badge((v_rec->>'user_id')::uuid, 'ROYALTY', p_season, v_until);
      elsif v_line->>'category' = 'MVP' then
        perform public.league_grant_badge((v_rec->>'user_id')::uuid, 'DIAMOND', p_season, v_until);
      end if;
    end loop;
  end loop;

  -- Mestre das Cartas: meta de acerto na temporada (com mínimo de respostas).
  perform public.league_grant_badge((m->>'user_id')::uuid, 'CARD_MASTER', p_season, null)
     from jsonb_array_elements(v->'members') m
    where (m->>'answered')::integer >= coalesce((s.settings->>'master_min_answers')::integer, 50)
      and (m->>'accuracy')::numeric * 100 >= coalesce((s.settings->>'master_accuracy')::integer, 90);
  -- Hall da Fama: N títulos de equipe campeã.
  perform public.league_grant_badge(a.user_id, 'HALL_OF_FAME', null, null)
     from public.league_achievements a where a.code = 'ROYALTY'
    group by a.user_id having count(*) >= coalesce((s.settings->>'hall_titles')::integer, 3);

  update public.league_seasons set status = 'SETTLED', settled_at = now(), settled_by = auth.uid(), result = v where id = p_season;
  perform public.league_log(p_season, 'SETTLED', jsonb_build_object('paid', v_paid, 'rewards', v_count, 'plan', v->'plan', 'hash', p_hash));
  perform public.league_post(p_season, 'RESULT');
  return jsonb_build_object('already', false, 'paid', v_paid, 'rewards', v_count);
end $$;

-- Correção depois de liquidar: lançamento compensatório auditado na carteira (nunca apaga o prêmio).
create or replace function public.league_wallet_adjust(p_reward uuid, p_delta integer, p_reason text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  w public.league_rewards;
  v_bal integer;
begin
  perform public.require(public.league_is_admin(), 'Só a administração da Liga.');
  perform public.require(length(trim(coalesce(p_reason, ''))) >= 10, 'Explique o motivo (pelo menos 10 letras).');
  perform public.require(p_delta <> 0 and abs(p_delta) <= 1050, 'Ajuste de -1.050 a 1.050 pontos.');
  select * into w from public.league_rewards where id = p_reward;
  perform public.require(found, 'Prêmio não encontrado.');
  select checkin_points into v_bal from public.users where id = w.user_id for update;
  perform public.require(v_bal + p_delta >= 0, 'O saldo da pessoa ficaria negativo.');
  update public.users set checkin_points = checkin_points + p_delta where id = w.user_id returning checkin_points into v_bal;
  insert into public.points_ledger (user_id, delta, balance_after, reason, ref_id) values (w.user_id, p_delta, v_bal, 'LEAGUE_ADJUST', w.id);
  perform public.league_log(w.season_id, 'WALLET_ADJUST', jsonb_build_object('reward', w.id, 'user', w.user_id, 'delta', p_delta, 'reason', p_reason));
  return v_bal;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões das funções
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'league_ref(text)', 'league_log(uuid, text, jsonb)', 'league_grant_badge(uuid, text, uuid, timestamptz)',
    'league_award(uuid, uuid, uuid, text, uuid, uuid, text)', 'league_check_team(uuid, uuid)', 'league_check_badges(uuid, uuid)',
    'league_post(uuid, text)', 'league_tick()', 'league_standings(uuid)', 'league_attempt_view(public.league_attempts)',
    'league_open_attempt(uuid, text, jsonb, jsonb)', 'league_current_season()', 'league_member_ok(uuid)'] loop
    execute format('revoke execute on function public.%s from anon, authenticated, public', f);
  end loop;
  foreach f in array array[
    'league_is_admin()', 'league_submit_attempt(uuid, jsonb)', 'assistant_log_round(uuid, text)', 'league_home()',
    'league_ranking(uuid)', 'league_my_stats()', 'league_badges(uuid)', 'league_hall()', 'league_admin_overview()',
    'league_save_config(jsonb)', 'league_save_category(text, integer, integer, boolean)',
    'league_save_season(uuid, text, timestamptz, timestamptz, text, integer, integer, integer, integer, integer)',
    'league_season_action(uuid, text, text)', 'league_adjust_score(uuid, uuid, uuid, integer, text)',
    'league_grant_edu(uuid, uuid[], text)', 'league_draw(uuid, text)', 'league_settlement_preview(uuid)',
    'league_settle(uuid, text)', 'league_wallet_adjust(uuid, integer, text)'] loop
    execute format('revoke execute on function public.%s from anon, public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.league_open_attempt(uuid, text, jsonb, jsonb) to service_role;

-- Relógio da Liga a cada 5 minutos (abre e fecha temporadas no horário mesmo sem ninguém no app).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'braets-liga-blackjack';
    perform cron.schedule('braets-liga-blackjack', '*/5 * * * *', 'select public.league_tick()');
  end if;
end $$;
