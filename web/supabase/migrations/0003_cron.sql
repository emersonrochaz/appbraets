-- Virada automática do ciclo do BOX (RN13): 09:00 e 21:00 em Brasília = 12:00 e 00:00 UTC.
-- Brasília não tem horário de verão desde 2019. Mesmo sem o cron, o app só mostra o ciclo vigente.
-- Antes de rodar: Database › Extensions › habilite "pg_cron".
create extension if not exists pg_cron;

select cron.schedule('braets-virada-ciclo-box', '0 0,12 * * *', $$select public.purge_old_cycles()$$);
