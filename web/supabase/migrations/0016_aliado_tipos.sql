-- =============================================================================
-- 0016 — Tipos novos para o cargo Aliado e o grupo GERAL
-- Rodar SOZINHA e ANTES da 0017: o Postgres só deixa usar um valor novo de enum
-- depois que a transação que o criou termina.
-- =============================================================================

-- Aliado: não é membro da Família Braets, mas usa a Social normalmente.
alter type public.user_role add value if not exists 'ALLY' before 'WAITLIST';

-- GERAL: grupo do sistema com todo mundo do app, menos a Lista de Espera.
alter type public.conversation_kind add value if not exists 'GENERAL' after 'FAMILY';
