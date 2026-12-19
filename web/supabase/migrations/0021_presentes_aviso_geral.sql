-- =============================================================================
-- 0021 — Presentes 2.2: aviso para todo mundo
-- "Fulano enviou 💜 Coração Bræts para Ciclano" vai para todos os usuários ativos,
-- menos a Lista de Espera, quem enviou e quem recebeu (esse já ganha o aviso GIFT).
-- Pula quem bloqueou (ou foi bloqueado por) um dos dois e quem silenciou o tipo.
-- Se o presente for escondido depois, o aviso some da lista dos outros.
-- Rodar DEPOIS da 0020. Pode rodar de novo sem efeito.
-- O valor novo do enum só é usado dentro de funções plpgsql (resolvido na hora da
-- execução) ou comparado como texto, por isso cabe numa transação só.
-- =============================================================================

alter type public.notification_type add value if not exists 'GIFT_PUBLIC';

alter table public.notifications
  add column if not exists user_gift_id uuid references public.user_gifts (id) on delete cascade;

create or replace function public.trg_gift_broadcast() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_preview text;
begin
  select left(coalesce(g.emoji || ' ', '') || coalesce(new.name_snapshot, g.name), 140)
    into v_preview
    from public.gifts_catalog g where g.id = new.gift_id;

  insert into public.notifications (user_id, actor_id, type, user_gift_id, preview)
  select u.id, new.sender_id, 'GIFT_PUBLIC'::public.notification_type, new.id, v_preview
    from public.users u
   where u.is_active
     and u.role <> 'WAITLIST'
     and u.id not in (new.sender_id, new.receiver_id)
     and not ('GIFT_PUBLIC' = any (u.muted_notifications))
     and not exists (select 1 from public.user_blocks b
                      where (b.blocker_id = u.id and b.blocked_id in (new.sender_id, new.receiver_id))
                         or (b.blocked_id = u.id and b.blocker_id in (new.sender_id, new.receiver_id)))
  -- Vários presentes seguidos da mesma pessoa viram um aviso só (o mais recente) enquanto não for lido.
  on conflict (user_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid)) where read_at is null
  do update set created_at = now(), preview = excluded.preview, user_gift_id = excluded.user_gift_id;
  return null;
end $$;
revoke execute on function public.trg_gift_broadcast() from anon, authenticated, public;

drop trigger if exists gift_broadcast on public.user_gifts;
create trigger gift_broadcast after insert on public.user_gifts
  for each row execute function public.trg_gift_broadcast();

-- Presente escondido (pelo dono ou por denúncia): o aviso geral some para os outros,
-- inclusive do contador do sino.
create or replace function public.trg_gift_hidden_unbroadcast() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_hidden and not old.is_hidden then
    delete from public.notifications where user_gift_id = new.id and type::text = 'GIFT_PUBLIC';
  end if;
  return null;
end $$;
revoke execute on function public.trg_gift_hidden_unbroadcast() from anon, authenticated, public;

drop trigger if exists gift_hidden_unbroadcast on public.user_gifts;
create trigger gift_hidden_unbroadcast after update of is_hidden on public.user_gifts
  for each row execute function public.trg_gift_hidden_unbroadcast();

-- Lista de notificações: devolve quem recebeu o presente; some se o presente foi escondido
-- ou se quem lê bloqueou (ou foi bloqueado por) quem recebeu.
drop function if exists public.my_notifications(integer);
create function public.my_notifications(p_limit integer default 50)
returns table (id uuid, type public.notification_type, post_id uuid, conversation_id uuid, official_event_id text,
               preview text, created_at timestamptz, read boolean,
               actor_username varchar, actor_nickname varchar, actor_avatar_url text, actor_role public.user_role,
               gift_receiver_username varchar, gift_receiver_nickname varchar)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.post_id, n.conversation_id, n.official_event_id, n.preview, n.created_at, n.read_at is not null,
         a.username, a.nickname, a.avatar_url, a.role,
         r.username, r.nickname
  from public.notifications n
  left join public.users a on a.id = n.actor_id
  left join public.user_gifts ug on ug.id = n.user_gift_id
  left join public.users r on r.id = ug.receiver_id
  where n.user_id = auth.uid()
    and (n.actor_id is null or (a.is_active and not public.blocked_with(a.id)))
    and (n.type::text <> 'GIFT_PUBLIC'
         or (ug.id is not null and not ug.is_hidden and r.is_active and not public.blocked_with(r.id)))
  order by n.created_at desc
  limit least(coalesce(p_limit, 50), 100)
$$;
revoke execute on function public.my_notifications(integer) from anon, public;
grant execute on function public.my_notifications(integer) to authenticated;

-- Configurações: dá para silenciar os avisos de presentes entre outras pessoas.
create or replace function public.set_muted_notifications(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  update public.users
     set muted_notifications = coalesce((select array_agg(distinct t) from unnest(p_types) t
                                         where t in ('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'POST_LIKE', 'POST_COMMENT',
                                                     'COMMENT_LIKE', 'POST_TAG', 'GIFT', 'GIFT_PUBLIC', 'TESTIMONIAL', 'MESSAGE',
                                                     'CHAT_REPLY', 'CHAT_MENTION', 'GROUP_ADDED',
                                                     'OFFICIAL_EVENT_NEW', 'OFFICIAL_EVENT_CHANGED', 'OFFICIAL_EVENT_REMINDER')), '{}')
   where id = auth.uid();
end $$;
