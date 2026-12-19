-- 0013: Eventos 2.0 — planejamento das equipes BlackJack em lote.
-- Só ACRESCENTA: nenhuma tabela, coluna ou dado existente é apagado ou alterado. As equipes
-- continuam em blackjack_groups e o vínculo continua em users.blackjack_group_id.
--
-- Para desfazer (reversão), rodar:
--   drop function if exists public.apply_group_changes(jsonb);
--   drop function if exists public.group_change_log(integer);
--   drop function if exists public.log_group_change(uuid, uuid, uuid, uuid);
--   drop table if exists public.blackjack_group_changes;
--   e recriar set_user_group como na 0001 (sem a linha do histórico).

-- ---------------------------------------------------------------------------
-- Histórico: quem mudou, quando, equipe anterior e nova. Nomes das equipes ficam guardados
-- para o histórico continuar legível se a equipe for apagada.
-- ---------------------------------------------------------------------------
create table if not exists public.blackjack_group_changes (
  id bigint generated always as identity primary key,
  batch_id uuid not null,
  user_id uuid not null references public.users(id) on delete cascade,
  from_group uuid references public.blackjack_groups(id) on delete set null,
  to_group uuid references public.blackjack_groups(id) on delete set null,
  from_name varchar(50),
  to_name varchar(50),
  changed_by uuid references public.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists blackjack_group_changes_at_idx on public.blackjack_group_changes (changed_at desc);
alter table public.blackjack_group_changes enable row level security;
revoke all on public.blackjack_group_changes from anon, authenticated;

create or replace function public.log_group_change(p_batch uuid, p_user uuid, p_from uuid, p_to uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.blackjack_group_changes (batch_id, user_id, from_group, to_group, from_name, to_name, changed_by)
  values (p_batch, p_user, p_from, p_to,
          (select name from public.blackjack_groups where id = p_from),
          (select name from public.blackjack_groups where id = p_to),
          auth.uid())
$$;
revoke execute on function public.log_group_change(uuid, uuid, uuid, uuid) from anon, authenticated, public;

-- A troca individual (menu ⋯ em Admin → Membros) segue igual e agora entra no histórico.
create or replace function public.set_user_group(p_user uuid, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_from uuid;
begin
  perform public.require(public.is_staff(), 'Só a staff muda a equipe de alguém.');
  select blackjack_group_id into v_from from public.users where id = p_user and is_active for update;
  if not found then
    return;
  end if;
  update public.users set blackjack_group_id = p_group where id = p_user and is_active;
  if v_from is distinct from p_group then
    perform public.log_group_change(gen_random_uuid(), p_user, v_from, p_group);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Alterações em lote. p_changes = [{"user": uuid, "from": uuid|null, "to": uuid|null}, ...]
--   from = equipe que a tela mostrava quando o rascunho foi montado (detecta conflito)
--   to   = equipe nova (null = remover da equipe)
-- Tudo ou nada (uma transação). Se outra pessoa da staff mudou alguém do lote nesse meio
-- tempo, nada é gravado e a mensagem diz quem. Repetir o mesmo envio não duplica: quem já
-- está na equipe de destino é só contado como "já estava".
-- ---------------------------------------------------------------------------
create or replace function public.apply_group_changes(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid := gen_random_uuid();
  v_item jsonb;
  v_user uuid;
  v_from uuid;
  v_to uuid;
  v_now uuid;
  v_nick text;
  v_active boolean;
  v_conflicts text[] := '{}';
  v_missing text[] := '{}';
  v_applied integer := 0;
  v_already integer := 0;
begin
  perform public.require(public.is_staff(), 'Só a staff muda a equipe de alguém.');
  perform public.require(jsonb_typeof(p_changes) = 'array' and jsonb_array_length(p_changes) between 1 and 500,
    'Envie de 1 a 500 alterações por vez.');
  perform public.require(
    (select count(*) from jsonb_array_elements(p_changes)) =
    (select count(distinct e->>'user') from jsonb_array_elements(p_changes) e),
    'A mesma pessoa aparece duas vezes nas alterações.');

  -- Equipes de destino precisam existir (as já cadastradas).
  select coalesce(array_agg(distinct e->>'to'), '{}') into v_missing
    from jsonb_array_elements(p_changes) e
   where e->>'to' is not null
     and not exists (select 1 from public.blackjack_groups g where g.id = (e->>'to')::uuid);
  perform public.require(cardinality(v_missing) = 0, 'Uma das equipes de destino não existe mais. Atualize a tela.');

  -- Trava as pessoas do lote (duas pessoas da staff salvando juntas esperam uma à outra).
  perform 1 from public.users
   where id in (select (e->>'user')::uuid from jsonb_array_elements(p_changes) e)
   order by id for update;

  for v_item in select * from jsonb_array_elements(p_changes) loop
    v_user := (v_item->>'user')::uuid;
    v_from := nullif(v_item->>'from', '')::uuid;
    v_to := nullif(v_item->>'to', '')::uuid;
    select blackjack_group_id, nickname, is_active into v_now, v_nick, v_active from public.users where id = v_user;
    if not found or not v_active then
      v_conflicts := v_conflicts || coalesce(v_nick, 'uma pessoa que saiu do app');
    elsif v_now is not distinct from v_to then
      v_already := v_already + 1;
    elsif v_now is distinct from v_from then
      v_conflicts := v_conflicts || v_nick;
    end if;
  end loop;

  if cardinality(v_conflicts) > 0 then
    raise exception 'Outra pessoa da staff mudou % enquanto você planejava. Atualize a tela e revise antes de salvar.',
      array_to_string(v_conflicts[1:5], ', ') || case when cardinality(v_conflicts) > 5 then format(' e mais %s', cardinality(v_conflicts) - 5) else '' end
      using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_changes) loop
    v_user := (v_item->>'user')::uuid;
    v_to := nullif(v_item->>'to', '')::uuid;
    select blackjack_group_id into v_now from public.users where id = v_user;
    if v_now is distinct from v_to then
      update public.users set blackjack_group_id = v_to where id = v_user;
      perform public.log_group_change(v_batch, v_user, v_now, v_to);
      v_applied := v_applied + 1;
    end if;
  end loop;

  return jsonb_build_object('applied', v_applied, 'already', v_already, 'batch', v_batch);
end $$;

-- Últimas mudanças (staff): para conferir o que foi feito e por quem.
create or replace function public.group_change_log(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.changed_at desc), '[]'::jsonb) from (
    select c.changed_at, c.batch_id, u.nickname as user_nickname, a.nickname as by_nickname,
           coalesce(c.from_name, (select name from public.blackjack_groups where id = c.from_group)) as from_name,
           coalesce(c.to_name, (select name from public.blackjack_groups where id = c.to_group)) as to_name
      from public.blackjack_group_changes c
      join public.users u on u.id = c.user_id
      left join public.users a on a.id = c.changed_by
     where public.is_staff()
     order by c.changed_at desc, c.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200)) x
$$;

revoke execute on function public.apply_group_changes(jsonb) from anon, public;
revoke execute on function public.group_change_log(integer) from anon, public;
grant execute on function public.apply_group_changes(jsonb) to authenticated;
grant execute on function public.group_change_log(integer) to authenticated;
grant execute on function public.set_user_group(uuid, uuid) to authenticated;
