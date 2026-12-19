-- 0015: Mural 2.0 — eventos oficiais do Sunday City (Discord) dentro do Mural.
-- Só ACRESCENTA. Os eventos da família (events, event_attendances) não mudam.
--
-- Limite do Discord: a agenda completa de um servidor (GET /guilds/{id}/scheduled-events) só é
-- lida por um bot que esteja dentro do servidor. Sem bot, a API pública devolve um evento por vez
-- pelo convite do servidor (discord.gg/playsundaycity?event=<id>). Por isso os eventos entram por
-- link (staff importa no Mural) e, daí em diante, o app reconsulta cada um a cada 5 minutos.
-- Tudo o que vem do Discord é só leitura: o app nunca escreve no Discord.
--
-- Mudança em tabela existente (não destrutiva): notifications.actor_id passa a aceitar vazio
-- (avisos do Sunday City não têm uma pessoa como autora) e ganha official_event_id.
--
-- Para desfazer:
--   select cron.unschedule('braets-sunday-city');
--   drop function if exists public.toggle_official_reminder(text);
--   drop function if exists public.official_notify(text, public.notification_type, text);
--   drop function if exists public.claim_official_sync(integer);
--   drop table if exists public.official_event_reminders, public.official_events, public.official_sync_state;
--   (notifications: as linhas dos tipos OFFICIAL_* somem junto com official_events; actor_id pode
--    voltar a not null depois de apagar as linhas sem autor; my_notifications pode voltar à da 0009.)

-- ---------------------------------------------------------------------------
-- 1. Eventos oficiais (cópia local dos dados válidos mais recentes)
-- ---------------------------------------------------------------------------
create table if not exists public.official_events (
  id text primary key check (id ~ '^[0-9]{15,22}$'),        -- ID original do evento no Discord
  guild_id text not null,
  invite_code text not null default 'playsundaycity',
  name varchar(200) not null,
  description text,
  name_pt varchar(300),
  description_pt text,
  translated_hash text,                                        -- md5 do nome+descrição já traduzidos
  image_hash text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  entity_type smallint,                                        -- 1 palco, 2 canal de voz, 3 externo
  location text,
  status smallint not null check (status between 1 and 4),     -- 1 agendado, 2 ativo, 3 encerrado, 4 cancelado
  removed_at timestamptz,                                      -- sumiu do Discord (encerrado ou cancelado lá)
  user_count integer,
  recurrence jsonb,
  imported_by uuid references public.users (id) on delete set null,
  imported_at timestamptz not null default now(),
  synced_at timestamptz,                                       -- última leitura que deu certo
  sync_failed_at timestamptz,                                  -- última leitura que falhou
  sync_error text,
  reminded_at timestamptz                                      -- aviso "começa em breve" já enviado
);
create index if not exists official_events_starts_idx on public.official_events (starts_at);
alter table public.official_events enable row level security;
revoke all on public.official_events from anon, authenticated;
grant select on public.official_events to authenticated;
grant all on public.official_events to service_role;
drop policy if exists official_events_select on public.official_events;
create policy official_events_select on public.official_events for select to authenticated
  using (public.is_member());

-- Estado da sincronização (uma linha só).
create table if not exists public.official_sync_state (
  id smallint primary key default 1 check (id = 1),
  last_run_at timestamptz,
  last_ok_at timestamptz,
  last_error text
);
insert into public.official_sync_state (id) values (1) on conflict do nothing;
alter table public.official_sync_state enable row level security;
revoke all on public.official_sync_state from anon, authenticated;
grant select on public.official_sync_state to authenticated;
grant all on public.official_sync_state to service_role;
drop policy if exists official_sync_state_select on public.official_sync_state;
create policy official_sync_state_select on public.official_sync_state for select to authenticated
  using (public.is_member());

-- Só uma sincronização por vez e no máximo uma a cada p_seconds (cron e tela juntos).
create or replace function public.claim_official_sync(p_seconds integer) returns boolean
language sql security definer set search_path = public as $$
  with c as (
    update public.official_sync_state set last_run_at = now()
     where id = 1 and (last_run_at is null or last_run_at < now() - make_interval(secs => greatest(p_seconds, 30)))
    returning 1)
  select exists (select 1 from c)
$$;
revoke execute on function public.claim_official_sync(integer) from anon, authenticated, public;
grant execute on function public.claim_official_sync(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Lembretes ("Lembrar-me"): aviso pouco antes de começar e se o horário mudar ou cancelar.
-- ---------------------------------------------------------------------------
create table if not exists public.official_event_reminders (
  event_id text not null references public.official_events (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.official_event_reminders enable row level security;
revoke all on public.official_event_reminders from anon, authenticated;
grant select on public.official_event_reminders to authenticated;
grant all on public.official_event_reminders to service_role;
drop policy if exists official_reminders_own on public.official_event_reminders;
create policy official_reminders_own on public.official_event_reminders for select to authenticated
  using (user_id = auth.uid());

create or replace function public.toggle_official_reminder(p_event text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_member() and public.is_active_user(), 'Só membros usam o Mural.');
  perform public.require(exists (select 1 from public.official_events where id = p_event), 'Evento não encontrado.');
  delete from public.official_event_reminders where event_id = p_event and user_id = auth.uid();
  if found then
    return false;
  end if;
  insert into public.official_event_reminders (event_id, user_id) values (p_event, auth.uid());
  return true;
end $$;
revoke execute on function public.toggle_official_reminder(text) from anon, public;
grant execute on function public.toggle_official_reminder(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Notificações do Sunday City
-- ---------------------------------------------------------------------------
alter type public.notification_type add value if not exists 'OFFICIAL_EVENT_NEW';
alter type public.notification_type add value if not exists 'OFFICIAL_EVENT_CHANGED';
alter type public.notification_type add value if not exists 'OFFICIAL_EVENT_REMINDER';

alter table public.notifications alter column actor_id drop not null;
alter table public.notifications add column if not exists official_event_id text
  references public.official_events (id) on delete cascade;
-- Um aviso não lido por pessoa, tipo e evento oficial (o mais novo substitui).
create unique index if not exists notifications_official_unread_key on public.notifications (user_id, type, official_event_id)
  where read_at is null and official_event_id is not null;

-- Quem recebe: novo evento = todos os membros; mudança e lembrete = quem marcou "Lembrar-me".
-- Respeita quem desligou o tipo em Configurações. Só o servidor (service_role) chama.
create or replace function public.official_notify(p_event text, p_type public.notification_type, p_preview text)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.notifications (user_id, actor_id, type, official_event_id, preview)
  select u.id, null, p_type, p_event, left(p_preview, 140)
    from public.users u
   where u.is_active and u.role <> 'WAITLIST'
     and not (p_type::text = any (u.muted_notifications))
     and (p_type = 'OFFICIAL_EVENT_NEW'
          or exists (select 1 from public.official_event_reminders r where r.event_id = p_event and r.user_id = u.id))
  on conflict (user_id, type, official_event_id) where read_at is null and official_event_id is not null
  do update set created_at = now(), preview = excluded.preview;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.official_notify(text, public.notification_type, text) from anon, authenticated, public;
grant execute on function public.official_notify(text, public.notification_type, text) to service_role;

drop function if exists public.my_notifications(integer);
create function public.my_notifications(p_limit integer default 50)
returns table (id uuid, type public.notification_type, post_id uuid, conversation_id uuid, official_event_id text,
               preview text, created_at timestamptz, read boolean,
               actor_username varchar, actor_nickname varchar, actor_avatar_url text, actor_role public.user_role)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.post_id, n.conversation_id, n.official_event_id, n.preview, n.created_at, n.read_at is not null,
         a.username, a.nickname, a.avatar_url, a.role
  from public.notifications n
  left join public.users a on a.id = n.actor_id
  where n.user_id = auth.uid()
    and (n.actor_id is null or (a.is_active and not public.blocked_with(a.id)))
  order by n.created_at desc
  limit least(coalesce(p_limit, 50), 100)
$$;

create or replace function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'POST_TAG', 'GIFT', 'TESTIMONIAL', 'MESSAGE', 'CHAT_REPLY',
                                                     'CHAT_MENTION', 'GROUP_ADDED',
                                                     'OFFICIAL_EVENT_NEW', 'OFFICIAL_EVENT_CHANGED', 'OFFICIAL_EVENT_REMINDER')), '{}')
   where id = auth.uid();
end $$;

-- A tela do Mural atualiza sozinha quando a sincronização grava.
do $$ begin
  alter publication supabase_realtime add table public.official_events;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Sincronização a cada 5 minutos (pg_cron chama a rota do app com o CRON_SECRET)
-- Antes: Database › Extensions › habilite "pg_net" (o pg_cron já está ligado desde a 0003).
-- Depois de rodar este arquivo, rode UMA vez, trocando pelo valor do CRON_SECRET da Vercel:
--   select vault.create_secret('COLE_AQUI_O_CRON_SECRET', 'braets_cron_secret');
-- Sem esse segredo o agendamento não chama nada; o Mural ainda atualiza quando alguém abre a tela.
-- ---------------------------------------------------------------------------
create extension if not exists pg_net;
select cron.schedule('braets-sunday-city', '*/5 * * * *', $cron$
  select net.http_get(
           url := 'https://braets-phi.vercel.app/api/cron/sunday-city',
           headers := jsonb_build_object('Authorization',
             'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'braets_cron_secret' limit 1)),
           timeout_milliseconds := 60000)
   where exists (select 1 from vault.decrypted_secrets where name = 'braets_cron_secret')
$cron$);
