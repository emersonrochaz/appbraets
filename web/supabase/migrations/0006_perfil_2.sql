-- =============================================================================
-- 0006 — Meu Perfil 2.0 (Fase 1)
-- Status de 24 h, bio, links, disponibilidade, contadores, visitas (1 a cada 24 h,
-- lista só para o dono), depoimentos com aprovação, presentes com mensagem,
-- favoritos e ocultos, denúncias, edição de perfil e exclusão de conta pela staff.
-- Pode rodar uma vez só. Não apaga dados.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Perfil: novos campos
-- ---------------------------------------------------------------------------
create type public.availability as enum ('ONLINE', 'AWAY', 'DND', 'INVISIBLE', 'PLAYING');

alter table public.users
  add column bio varchar(200),
  add column status_text varchar(60),
  add column status_expires_at timestamptz,
  add column instagram varchar(30),
  add column external_link varchar(200),
  add column availability public.availability not null default 'ONLINE',
  add column last_seen_at timestamptz,
  add column show_online boolean not null default true,
  add column show_birthday boolean not null default true,
  add column profile_visits_total integer not null default 0,
  add column visits_seen_at timestamptz not null default now(),
  add column username_changed_at timestamptz,
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.users (id);

alter table public.users
  add constraint users_instagram_format check (instagram is null or instagram ~ '^[A-Za-z0-9_.]{1,30}$'),
  add constraint users_link_format check (external_link is null or external_link ~* '^https?://');

-- ---------------------------------------------------------------------------
-- 2. Visitas: 1 por pessoa a cada 24 h no total; a lista guarda só a mais recente
-- ---------------------------------------------------------------------------
alter table public.profile_visits add column counted_at timestamptz;
update public.profile_visits set counted_at = visited_at;
alter table public.profile_visits alter column counted_at set not null, alter column counted_at set default now();

update public.users u
   set profile_visits_total = (select count(*) from public.profile_visits v where v.profile_id = u.id);

create or replace function public.visit_profile(p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_counted boolean;
begin
  if not public.is_active_user() or p_profile = auth.uid() then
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

-- A lista de visitantes é só do dono (RF-04): os 5 mais recentes, sem repetir pessoa.
drop function if exists public.profile_visitors(uuid);
create function public.my_visitors()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, visited_at timestamptz, is_new boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, v.visited_at,
         v.visited_at > me.visits_seen_at
  from public.profile_visits v
  join public.users me on me.id = auth.uid() and me.is_active
  join public.users u on u.id = v.visitor_id and u.is_active
  where v.profile_id = auth.uid()
  order by v.visited_at desc
  limit 5
$$;

create function public.mark_visits_seen() returns void
language sql security definer set search_path = public as $$
  update public.users set visits_seen_at = now() where id = auth.uid() and is_active
$$;

-- Ninguém lê a tabela de visitas direto: só pelas funções acima.
revoke all on public.profile_visits from authenticated;

-- ---------------------------------------------------------------------------
-- 3. Depoimentos com aprovação do dono (RF-09)
-- ---------------------------------------------------------------------------
create type public.testimonial_status as enum ('PENDING', 'APPROVED');

alter table public.testimonials
  add column status public.testimonial_status not null default 'PENDING',
  add column reviewed_at timestamptz;
-- Os que já existiam continuam publicados.
update public.testimonials set status = 'APPROVED', reviewed_at = created_at;

drop policy testimonials_select on public.testimonials;
create policy testimonials_select on public.testimonials for select to authenticated
  using (public.is_active_user() and (status = 'APPROVED' or target_id = auth.uid() or author_id = auth.uid()));

drop policy testimonials_insert on public.testimonials;
create policy testimonials_insert on public.testimonials for insert to authenticated
  with check (
    public.is_active_user()
    and author_id = auth.uid()
    and target_id <> auth.uid()
    and status = 'PENDING'
    and exists (select 1 from public.users u where u.id = target_id and u.is_active)
  );

-- Aceitar: só o dono do perfil. Recusar = apagar (policy de delete que já existe).
create function public.approve_testimonial(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.testimonials set status = 'APPROVED', reviewed_at = now()
   where id = p_id and target_id = auth.uid() and status = 'PENDING';
  perform public.require(found, 'Depoimento não encontrado.');
end $$;

-- O autor também pode retirar um depoimento que ainda espera aprovação.
drop policy testimonials_delete on public.testimonials;
create policy testimonials_delete on public.testimonials for delete to authenticated
  using (public.is_active_user() and (target_id = auth.uid() or (author_id = auth.uid() and status = 'PENDING')));

-- ---------------------------------------------------------------------------
-- 4. Presentes: mensagem, favoritos e ocultos (RF-08)
-- ---------------------------------------------------------------------------
alter table public.user_gifts
  add column message varchar(140),
  add column is_favorite boolean not null default false,
  add column is_hidden boolean not null default false;

drop policy user_gifts_select on public.user_gifts;
create policy user_gifts_select on public.user_gifts for select to authenticated
  using (public.is_active_user() and (not is_hidden or receiver_id = auth.uid() or sender_id = auth.uid()));

drop function if exists public.send_gift(uuid, uuid);
create function public.send_gift(p_receiver uuid, p_gift uuid, p_message text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_cost integer; v_points integer;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_receiver <> auth.uid(), 'Escolha outra pessoa para receber o presente.');
  perform public.require(exists (select 1 from public.users where id = p_receiver and is_active), 'Perfil não encontrado.');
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

create function public.set_gift_flags(p_id uuid, p_favorite boolean, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.user_gifts
     set is_favorite = coalesce(p_favorite, is_favorite), is_hidden = coalesce(p_hidden, is_hidden)
   where id = p_id and receiver_id = auth.uid();
  perform public.require(found, 'Presente não encontrado.');
end $$;

-- ---------------------------------------------------------------------------
-- 5. Denúncias (analisadas pelo Líder, Admins e Moderador SC)
-- ---------------------------------------------------------------------------
create type public.report_target as enum ('USER', 'TESTIMONIAL', 'POST', 'COMMENT');
create type public.report_status as enum ('OPEN', 'RESOLVED', 'DISMISSED');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users (id) default auth.uid(),
  target_type public.report_target not null,
  target_id uuid not null,
  target_user_id uuid references public.users (id),
  snapshot text,
  reason varchar(500) not null check (length(trim(reason)) between 3 and 500),
  status public.report_status not null default 'OPEN',
  resolution_note varchar(500),
  resolved_by uuid references public.users (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_open_idx on public.reports (created_at) where status = 'OPEN';
alter table public.reports enable row level security;

create function public.is_report_reviewer() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.me_role() in ('LEADER', 'ADMIN'), false) or public.has_mod_access()
$$;

create policy reports_select on public.reports for select to authenticated
  using (public.is_report_reviewer() or reporter_id = auth.uid());

-- Denunciar guarda uma cópia do conteúdo, para a análise não depender dele continuar existindo.
create function public.report_content(p_type public.report_target, p_target uuid, p_reason text) returns void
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
  else
    perform public.require(false, 'Esse tipo de denúncia ainda não está disponível.');
  end if;
  perform public.require(v_user is not null, 'Conteúdo não encontrado.');
  perform public.require(v_user <> auth.uid(), 'Você não pode denunciar a si mesmo.');
  insert into public.reports (reporter_id, target_type, target_id, target_user_id, snapshot, reason)
  values (auth.uid(), p_type, p_target, v_user, v_snapshot, trim(p_reason));
exception when unique_violation then
  raise exception 'Você já denunciou isso. A staff vai analisar.' using errcode = 'P0001';
end $$;

create function public.admin_list_reports(p_open boolean)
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
           else true end
  from public.reports r
  join public.users rep on rep.id = r.reporter_id
  left join public.users tu on tu.id = r.target_user_id
  left join public.users res on res.id = r.resolved_by
  where public.is_report_reviewer()
    and ((p_open and r.status = 'OPEN') or (not p_open and r.status <> 'OPEN'))
  order by r.created_at desc
  limit 100
$$;

-- Resolver: opcionalmente remove o depoimento denunciado.
create function public.resolve_report(p_id uuid, p_status public.report_status, p_note text, p_remove_content boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_report public.reports;
begin
  perform public.require(public.is_report_reviewer(), 'Só o Líder, os Admins e o Moderador SC analisam denúncias.');
  perform public.require(p_status in ('RESOLVED', 'DISMISSED'), 'Escolha como encerrar a denúncia.');
  select * into v_report from public.reports where id = p_id for update;
  perform public.require(found, 'Denúncia não encontrada.');
  if p_remove_content and v_report.target_type = 'TESTIMONIAL' then
    delete from public.testimonials where id = v_report.target_id;
  end if;
  update public.reports
     set status = p_status, resolution_note = nullif(trim(coalesce(p_note, '')), ''),
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = v_report.target_type and target_id = v_report.target_id and status = 'OPEN';
end $$;

-- ---------------------------------------------------------------------------
-- 6. Editar perfil, status e disponibilidade (RF-01, RF-02, RF-10, RF-12)
-- ---------------------------------------------------------------------------
create function public.update_my_profile(
  p_nickname text, p_username text, p_bio text, p_birth_date date,
  p_instagram text, p_game_tag text, p_external_link text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_me public.users; v_username text := trim(coalesce(p_username, ''));
        v_ig text := nullif(regexp_replace(trim(coalesce(p_instagram, '')), '^@', ''), '');
        v_link text := nullif(trim(coalesce(p_external_link, '')), '');
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select * into v_me from public.users where id = auth.uid() for update;
  perform public.require(length(trim(coalesce(p_nickname, ''))) between 1 and 50, 'Informe o nome de exibição (até 50 caracteres).');
  perform public.require(v_username ~ '^[A-Za-z0-9_.]{3,50}$', 'O @usuário usa de 3 a 50 letras, números, ponto ou sublinhado.');
  perform public.require(length(coalesce(p_bio, '')) <= 200, 'A biografia pode ter até 200 caracteres.');
  perform public.require(p_birth_date is not null and p_birth_date < current_date and p_birth_date > date '1900-01-01', 'Informe uma data de nascimento válida.');
  perform public.require(length(trim(coalesce(p_game_tag, ''))) between 1 and 50, 'Informe a sua TAG do Sunday City.');
  perform public.require(v_ig is null or v_ig ~ '^[A-Za-z0-9_.]{1,30}$', 'O Instagram usa só letras, números, ponto e sublinhado.');
  if v_link is not null and v_link !~* '^https?://' then
    v_link := 'https://' || v_link;
  end if;
  perform public.require(v_link is null or (length(v_link) <= 200 and v_link ~* '^https?://[^\s/]+\.[^\s]+'), 'Informe um link válido.');

  if lower(v_username) <> lower(v_me.username) then
    perform public.require(v_me.username_changed_at is null or v_me.username_changed_at <= now() - interval '30 days',
      format('Você trocou o @usuário há pouco. A próxima troca fica liberada em %s.',
             to_char((v_me.username_changed_at + interval '30 days') at time zone 'America/Sao_Paulo', 'DD/MM')));
  end if;

  update public.users
     set nickname = trim(p_nickname),
         username = v_username,
         username_changed_at = case when lower(v_username) <> lower(v_me.username) then now() else username_changed_at end,
         bio = nullif(trim(coalesce(p_bio, '')), ''),
         birth_date = p_birth_date,
         instagram = v_ig,
         game_tag = trim(p_game_tag),
         external_link = v_link
   where id = auth.uid();
exception when unique_violation then
  raise exception 'Esse @usuário, nome de exibição ou TAG já é de outra pessoa.' using errcode = 'P0001';
end $$;

create function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 2 and 100, 'Informe seu nome.');
  update public.users set name = trim(p_name) where id = auth.uid();
end $$;

create function public.set_status(p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(coalesce(p_text, '')) <= 60, 'O status pode ter até 60 caracteres.');
  update public.users
     set status_text = nullif(trim(coalesce(p_text, '')), ''),
         status_expires_at = case when nullif(trim(coalesce(p_text, '')), '') is null then null else now() + interval '24 hours' end
   where id = auth.uid();
end $$;

create function public.set_availability(p_value public.availability) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users set availability = p_value, last_seen_at = now() where id = auth.uid();
end $$;

create function public.set_privacy(p_show_online boolean, p_show_birthday boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set show_online = coalesce(p_show_online, show_online), show_birthday = coalesce(p_show_birthday, show_birthday)
   where id = auth.uid();
end $$;

-- Presença: o app avisa a cada poucos minutos que a pessoa está com ele aberto.
create function public.touch_presence() returns void
language sql security definer set search_path = public as $$
  update public.users set last_seen_at = now()
   where id = auth.uid() and is_active and (last_seen_at is null or last_seen_at < now() - interval '1 minute')
$$;

-- Disponibilidade que os outros veem: null quando escondida, invisível ou sem o app aberto há 10 min.
create function public.public_availability(u public.users) returns text
language sql stable as $$
  select case
    when not u.show_online or u.availability = 'INVISIBLE' then null
    when u.last_seen_at is null or u.last_seen_at < now() - interval '10 minutes' then 'OFFLINE'
    else u.availability::text
  end
$$;

-- ---------------------------------------------------------------------------
-- 7. Leitura do perfil
-- ---------------------------------------------------------------------------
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
    'username_changed_at', u.username_changed_at
  )
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where u.id = auth.uid()
$$;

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
      'posts_total', 0,
      'friends_total', 0,
      'pending_testimonials', case when u.id = auth.uid() then
        (select count(*) from public.testimonials t where t.target_id = u.id and t.status = 'PENDING') end
    )
    from public.users u
    left join public.blackjack_groups g on g.id = u.blackjack_group_id
    where lower(u.username) = lower(p_username) and u.is_active
  ) end
$$;

-- Aniversariantes respeitam a privacidade.
create or replace function public.birthdays_this_month()
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, day integer, month integer)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role,
         extract(day from u.birth_date)::integer, extract(month from u.birth_date)::integer
  from public.users u
  where public.is_active_user() and u.is_active and (u.show_birthday or u.id = auth.uid())
    and extract(month from u.birth_date) = extract(month from (now() at time zone 'America/Sao_Paulo'))
  order by extract(day from u.birth_date), u.nickname
$$;

-- ---------------------------------------------------------------------------
-- 8. Excluir conta: só o Líder, os Admins e o Moderador SC
-- A conta sai do app de vez (não pode ser reativada) e o login é bloqueado pelo
-- servidor do app. O histórico (depoimentos, presentes, mensagens) fica guardado.
-- Ninguém exclui o Líder nem um Moderador SC; Admin só exclui quem não é Admin.
-- ---------------------------------------------------------------------------
create function public.delete_user_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_target public.users;
begin
  perform public.require(public.has_leader_powers() or public.me_role() = 'ADMIN',
    'Só o Líder, os Admins e o Moderador SC excluem contas.');
  perform public.require(p_user <> auth.uid(), 'Você não pode excluir a própria conta.');
  select * into v_target from public.users where id = p_user for update;
  perform public.require(found and v_target.deleted_at is null, 'Conta não encontrada.');
  perform public.require(v_target.role <> 'LEADER' and not v_target.server_mod_access,
    'O Líder e o Moderador SC não podem ser excluídos.');
  perform public.require(v_target.role <> 'ADMIN' or public.has_leader_powers(),
    'Só o Líder e o Moderador SC excluem um Admin.');
  update public.users
     set is_active = false, deactivated_at = now(), deactivated_by = auth.uid(),
         deleted_at = now(), deleted_by = auth.uid(),
         blackjack_group_id = null, status_text = null, status_expires_at = null
   where id = p_user;
end $$;

create or replace function public.reactivate_self() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(not exists (select 1 from public.users where id = auth.uid() and deleted_at is not null),
    'Esta conta foi excluída pela staff e não pode ser reativada.');
  update public.users
     set is_active = true, deactivated_at = null, deactivated_by = null
   where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- 9. Fotos de perfil: apagar as fotos antigas da própria pasta
-- ---------------------------------------------------------------------------
drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.purge_old_cycles() from authenticated;
revoke execute on function public.public_availability(public.users) from authenticated;
