-- =============================================================================
-- 0022 — Atalho do chat: total de MENSAGENS não lidas (não de conversas)
-- Mesmas regras da lista do chat: só conversas não arquivadas e não silenciadas,
-- mensagens de outras pessoas, não apagadas, sem as de sistema, depois da última
-- leitura e da limpeza da conversa, sem quem tem bloqueio. Conversa marcada como
-- "não lida" sem mensagem nova conta 1. Limite de 999 para a conta ser rápida.
-- Pode rodar de novo sem efeito.
-- =============================================================================

create or replace function public.chat_unread_messages() returns integer
language sql stable security definer set search_path = public as $$
  select least(coalesce(sum(greatest(x.n, case when x.marked_unread then 1 else 0 end)), 0), 999)::integer
  from (
    select cm.marked_unread,
           (select count(*) from (
              select 1 from public.chat_messages m
              where m.conversation_id = cm.conversation_id and m.created_at > cm.last_read_at
                and m.sender_id <> auth.uid() and m.deleted_at is null and m.kind::text <> 'SYSTEM'
                and (cm.cleared_at is null or m.created_at > cm.cleared_at)
                and not public.blocked_with(m.sender_id)
              limit 999) y) as n
    from public.conversation_members cm
    join public.conversations c on c.id = cm.conversation_id
    where cm.user_id = auth.uid() and public.is_active_user()
      and cm.archived_at is null and coalesce(cm.muted_until <= now(), true)
      and (cm.marked_unread or c.last_message_at > cm.last_read_at)
  ) x
$$;
revoke execute on function public.chat_unread_messages() from anon, public;
grant execute on function public.chat_unread_messages() to authenticated;
