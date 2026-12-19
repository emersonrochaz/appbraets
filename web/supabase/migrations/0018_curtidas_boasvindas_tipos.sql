-- =============================================================================
-- 0018 — Tipos de notificação novos: curtida em comentário e boas-vindas
-- Rodar SOZINHA e ANTES da 0019 (o Postgres só deixa usar um valor novo de enum
-- depois que a transação que o criou termina).
-- =============================================================================
alter type public.notification_type add value if not exists 'COMMENT_LIKE';
alter type public.notification_type add value if not exists 'WELCOME_BONUS';
