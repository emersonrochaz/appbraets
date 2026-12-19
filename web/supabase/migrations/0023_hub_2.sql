-- =============================================================================
-- 0023 — Bræts Hub 2.0 (página Início)
-- Só LEITURA: nada aqui dá, tira ou muda pontos, gemas ou preços.
-- * hub_summary(): check-ins de hoje, sequência de dias, últimos check-ins, missões do
--   dia (validadas pelo que aconteceu de verdade no banco) e posição no ranking do BOX.
-- * hub_box_ranking(): quem mais achou BOX no mês (fuso de São Paulo).
-- * hub_highlights(): destaques da comunidade (presentes públicos, quem entrou na
--   família, ciclos completos), respeitando presente escondido e bloqueio.
-- Tudo só para membros (mesma regra da Início). Pode rodar de novo sem efeito.
-- Para desfazer: drop function public.hub_summary(), public.hub_box_ranking(integer),
-- public.hub_highlights(integer).
-- =============================================================================

-- Dia "local" (São Paulo) de um instante.
create or replace function public.sp_day(p_at timestamptz) returns date
language sql immutable as $$
  select (p_at at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.hub_summary() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_today date := public.sp_day(now());
  v_month_start timestamptz := (date_trunc('month', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo';
  v_streak integer := 0;
  v_day date;
  v_days date[];
  v_rank json;
begin
  if not public.is_member() then
    return null;
  end if;

  -- Sequência: dias seguidos com pelo menos um check-in, terminando hoje ou ontem.
  select array_agg(d order by d desc) into v_days
    from (select distinct public.sp_day(created_at) d
            from public.points_ledger
           where user_id = v_me and reason = 'CHECKIN' and created_at > now() - interval '400 days') x;
  if v_days is not null and v_days[1] >= v_today - 1 then
    v_day := v_days[1];
    foreach v_day in array v_days loop
      exit when v_day <> v_days[1] - v_streak;
      v_streak := v_streak + 1;
    end loop;
  end if;

  -- Ranking do BOX no mês: posição entre quem achou pelo menos uma.
  with counts as (
    select b.found_by, count(*) n, max(b.created_at) last_at
      from public.cycle_boxes b
      join public.users u on u.id = b.found_by and u.is_active and u.role not in ('WAITLIST', 'ALLY')
     where b.created_at >= v_month_start
     group by b.found_by
  ), ranked as (
    select found_by, n, rank() over (order by n desc) pos, count(*) over () total from counts
  )
  select json_build_object('position', pos, 'found', n, 'participants', total) into v_rank
    from ranked where found_by = v_me;

  return json_build_object(
    'checkins_today', (select count(*) from public.points_ledger
                        where user_id = v_me and reason = 'CHECKIN' and public.sp_day(created_at) = v_today),
    'points_today', (select coalesce(sum(delta), 0) from public.points_ledger
                      where user_id = v_me and reason = 'CHECKIN' and public.sp_day(created_at) = v_today),
    'streak_days', v_streak,
    'last_checkins', coalesce((select json_agg(json_build_object('at', created_at, 'delta', delta) order by created_at desc) from (
                                 select created_at, delta from public.points_ledger
                                  where user_id = v_me and reason = 'CHECKIN'
                                  order by created_at desc limit 5) l), '[]'::json),
    'missions', json_build_object(
      'checkin', exists (select 1 from public.points_ledger
                          where user_id = v_me and reason = 'CHECKIN' and public.sp_day(created_at) = v_today),
      'box', exists (select 1 from public.cycle_boxes
                      where found_by = v_me and cycle_started_at = public.current_cycle_start()),
      'cycle_complete', (select count(*) = 20 from public.cycle_boxes where cycle_started_at = public.current_cycle_start()),
      'social', exists (select 1 from public.posts where author_id = v_me and public.sp_day(created_at) = v_today)
             or exists (select 1 from public.post_comments where author_id = v_me and public.sp_day(created_at) = v_today)
             or exists (select 1 from public.post_likes where user_id = v_me and public.sp_day(created_at) = v_today)
             or exists (select 1 from public.user_gifts where sender_id = v_me and public.sp_day(sent_at) = v_today)
    ),
    'box_rank', v_rank
  );
end $$;
revoke execute on function public.hub_summary() from anon, public;
grant execute on function public.hub_summary() to authenticated;

create or replace function public.hub_box_ranking(p_limit integer default 20)
returns table (pos integer, user_id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, found integer)
language sql stable security definer set search_path = public as $$
  with counts as (
    select b.found_by, count(*)::integer n, max(b.created_at) last_at
      from public.cycle_boxes b
      join public.users u on u.id = b.found_by and u.is_active and u.role not in ('WAITLIST', 'ALLY')
     where b.created_at >= (date_trunc('month', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo'
     group by b.found_by
  )
  select (rank() over (order by c.n desc))::integer, u.id, u.username, u.nickname, u.avatar_url, u.role, c.n
    from counts c join public.users u on u.id = c.found_by
   where public.is_member()
   order by c.n desc, c.last_at asc
   limit least(coalesce(p_limit, 20), 50)
$$;
revoke execute on function public.hub_box_ranking(integer) from anon, public;
grant execute on function public.hub_box_ranking(integer) to authenticated;

-- Destaques: só o que já é público no app.
--  GIFT   presente não escondido (o mesmo que o aviso geral da 0021 já anuncia)
--  JOINED quem foi aceito na família ou como aliado (data do bônus de boas-vindas,
--         sem o lote dado a todo mundo de uma vez na 0019)
--  CYCLE  ciclo do BOX com as 20 caixas achadas
create or replace function public.hub_highlights(p_limit integer default 6)
returns table (kind text, happened_at timestamptz, actor_username varchar, actor_nickname varchar, actor_avatar_url text,
               actor_role public.user_role, target_username varchar, target_nickname varchar,
               title text, rarity text, image text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'GIFT'::text, ug.sent_at, s.username, s.nickname, s.avatar_url, s.role, r.username, r.nickname,
           coalesce(ug.name_snapshot, g.name)::text, coalesce(ug.rarity_snapshot, g.rarity)::text, g.thumb_path
      from public.user_gifts ug
      join public.gifts_catalog g on g.id = ug.gift_id
      join public.users s on s.id = ug.sender_id and s.is_active and s.role <> 'WAITLIST'
      join public.users r on r.id = ug.receiver_id and r.is_active and r.role <> 'WAITLIST'
     where not ug.is_hidden and ug.sent_at > now() - interval '7 days'
       and not public.blocked_with(s.id) and not public.blocked_with(r.id)
    union all
    select 'JOINED', u.welcome_bonus_at, u.username, u.nickname, u.avatar_url, u.role, null, null,
           case when u.role = 'ALLY' then 'Aliado' else 'Membro' end, null, null
      from public.users u
     where u.is_active and u.role <> 'WAITLIST' and u.welcome_bonus_at > now() - interval '14 days'
       and not public.blocked_with(u.id)
       -- O bônus dado de uma vez a quem já estava no app (0019) tem o mesmo horário para todos:
       -- esse lote não é "entrada" de ninguém.
       and not exists (select 1 from public.users o where o.id <> u.id and o.welcome_bonus_at = u.welcome_bonus_at)
    union all
    select 'CYCLE', max(b.created_at), null, null, null, null, null, null,
           case when extract(hour from b.cycle_started_at at time zone 'America/Sao_Paulo') = 9 then 'manhã' else 'noite' end,
           null, null
      from public.cycle_boxes b
     where b.cycle_started_at > now() - interval '3 days'
     group by b.cycle_started_at
    having count(*) = 20
  ) h
  where public.is_member()
  order by 2 desc
  limit least(coalesce(p_limit, 6), 20)
$$;
revoke execute on function public.hub_highlights(integer) from anon, public;
grant execute on function public.hub_highlights(integer) to authenticated;
