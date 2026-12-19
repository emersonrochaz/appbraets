-- 0014: limite de 4 integrantes por equipe BlackJack, validado no banco.
-- Só troca as duas funções que colocam alguém numa equipe (set_user_group e apply_group_changes)
-- e acrescenta blackjack_team_limit(). Nenhum dado é alterado: equipes que já tiverem mais de 4
-- continuam como estão (podem perder gente, só não recebem ninguém até ficarem abaixo do limite).
-- Conta quem está ativo e não está na Lista de Espera (os mesmos que aparecem em Gerenciar equipes).
--
-- Para desfazer: rodar de novo as definições de set_user_group e apply_group_changes da 0013 e
--   drop function if exists public.blackjack_team_limit();
--   drop function if exists public.check_group_limit(uuid);

create or replace function public.blackjack_team_limit() returns integer
language sql immutable as $$ select 4 $$;
grant execute on function public.blackjack_team_limit() to authenticated;

-- Recusa se a equipe passou do limite. Chamada depois de gravar, dentro da mesma transação:
-- o erro desfaz tudo o que a chamada fez.
create or replace function public.check_group_limit(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_count integer; v_name text;
begin
  if p_group is null then return; end if;
  select count(*) into v_count from public.users
   where blackjack_group_id = p_group and is_active and role <> 'WAITLIST';
  if v_count > public.blackjack_team_limit() then
    select name into v_name from public.blackjack_groups where id = p_group;
    raise exception 'A equipe % ficaria com % integrantes. O limite é % por equipe.',
      v_name, v_count, public.blackjack_team_limit() using errcode = 'P0001';
  end if;
end $$;
revoke execute on function public.check_group_limit(uuid) from anon, authenticated, public;

create or replace function public.set_user_group(p_user uuid, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_from uuid;
begin
  perform public.require(public.is_staff(), 'Só a staff muda a equipe de alguém.');
  -- Trava a equipe de destino: duas pessoas da staff colocando gente nela esperam uma à outra.
  if p_group is not null then
    perform 1 from public.blackjack_groups where id = p_group for update;
  end if;
  select blackjack_group_id into v_from from public.users where id = p_user and is_active for update;
  if not found then
    return;
  end if;
  update public.users set blackjack_group_id = p_group where id = p_user and is_active;
  if v_from is distinct from p_group then
    perform public.check_group_limit(p_group);
    perform public.log_group_change(gen_random_uuid(), p_user, v_from, p_group);
  end if;
end $$;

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
  v_targets uuid[] := '{}';
  v_g uuid;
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

  select coalesce(array_agg(distinct e->>'to'), '{}') into v_missing
    from jsonb_array_elements(p_changes) e
   where e->>'to' is not null
     and not exists (select 1 from public.blackjack_groups g where g.id = (e->>'to')::uuid);
  perform public.require(cardinality(v_missing) = 0, 'Uma das equipes de destino não existe mais. Atualize a tela.');

  -- Trava as equipes de destino (limite) e depois as pessoas do lote, sempre na mesma ordem.
  select coalesce(array_agg(distinct (e->>'to')::uuid), '{}') into v_targets
    from jsonb_array_elements(p_changes) e where e->>'to' is not null;
  perform 1 from public.blackjack_groups where id = any(v_targets) order by id for update;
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

  -- Confere o limite só depois de aplicar tudo (trocas entre equipes cheias valem). Se alguma
  -- equipe que recebeu gente passou de 4, o erro desfaz o lote inteiro.
  foreach v_g in array v_targets loop
    perform public.check_group_limit(v_g);
  end loop;

  return jsonb_build_object('applied', v_applied, 'already', v_already, 'batch', v_batch);
end $$;

revoke execute on function public.apply_group_changes(jsonb) from anon, public;
grant execute on function public.apply_group_changes(jsonb) to authenticated;
grant execute on function public.set_user_group(uuid, uuid) to authenticated;
