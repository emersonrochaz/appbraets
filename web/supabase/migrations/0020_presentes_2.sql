-- =============================================================================
-- 0020 — Bræts Gifts 2.2: catálogo de 80 presentes, raridades, loja e cartão no chat
-- Pode rodar mais de uma vez (o catálogo é gravado pelo código do presente).
--
-- * Quatro classes (Amizade, Se conhecendo, Namoro, Casamento) e cinco raridades
--   com preço fixo: Comum 50, Incomum 120, Raro 300, Épico 750, Lendário 1.500.
-- * Casamento fica bloqueado no banco (sem preço, enabled = false,
--   purchase_mode = REAL_MONEY_FUTURE): nenhuma chamada consegue comprar.
-- * Os 6 presentes antigos saem da loja, mas continuam nos perfis de quem recebeu.
-- * Envio com chave de idempotência, trava da carteira, preço gravado no recibo e
--   extrato de pontos (points_ledger).
-- * Check-in continua dando 10 pontos, agora a cada 60 minutos.
-- * Cartão do presente no chat (mensagem GIFT, sem nova cobrança) e denúncia de presente.
-- =============================================================================

alter type public.message_kind add value if not exists 'GIFT';
alter type public.report_target add value if not exists 'GIFT';
-- Os valores novos só valem depois desta transação: abaixo, quando aparecem em
-- funções, são comparados como texto ou usados só na hora de rodar (plpgsql).

-- ---------------------------------------------------------------------------
-- 1. Catálogo
-- ---------------------------------------------------------------------------
alter table public.gifts_catalog
  add column if not exists code varchar(10),
  add column if not exists category text not null default 'CLASSICO',
  add column if not exists rarity text not null default 'COMUM',
  add column if not exists enabled boolean not null default true,
  add column if not exists purchase_mode text not null default 'POINTS',
  add column if not exists asset_path text,
  add column if not exists thumb_path text,
  add column if not exists animation_path text,
  add column if not exists audio_path text,
  add column if not exists version integer not null default 1,
  add column if not exists sort_order integer not null default 0,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.gifts_catalog alter column cost_points drop not null;
create unique index if not exists gifts_catalog_code_key on public.gifts_catalog (code) where code is not null;

alter table public.gifts_catalog drop constraint if exists gifts_category_check;
alter table public.gifts_catalog add constraint gifts_category_check
  check (category in ('CLASSICO', 'AMIZADE', 'SE_CONHECENDO', 'NAMORO', 'CASAMENTO'));
alter table public.gifts_catalog drop constraint if exists gifts_rarity_check;
alter table public.gifts_catalog add constraint gifts_rarity_check
  check (rarity in ('COMUM', 'INCOMUM', 'RARO', 'EPICO', 'LENDARIO'));
alter table public.gifts_catalog drop constraint if exists gifts_purchase_mode_check;
alter table public.gifts_catalog add constraint gifts_purchase_mode_check
  check (purchase_mode in ('POINTS', 'REAL_MONEY_FUTURE'));
-- Comprável com pontos precisa de preço; Casamento nunca é comprável nesta versão.
alter table public.gifts_catalog drop constraint if exists gifts_points_price_check;
alter table public.gifts_catalog add constraint gifts_points_price_check
  check (purchase_mode <> 'POINTS' or cost_points is not null);
alter table public.gifts_catalog drop constraint if exists gifts_casamento_locked;
alter table public.gifts_catalog add constraint gifts_casamento_locked
  check (category <> 'CASAMENTO' or (not enabled and purchase_mode = 'REAL_MONEY_FUTURE' and cost_points is null));

-- Preço de cada raridade (fonte única para conferir o catálogo).
create or replace function public.gift_rarity_price(p_rarity text) returns integer
language sql immutable as $$
  select case p_rarity when 'COMUM' then 50 when 'INCOMUM' then 120 when 'RARO' then 300
                       when 'EPICO' then 750 when 'LENDARIO' then 1500 end
$$;
alter table public.gifts_catalog drop constraint if exists gifts_price_matches_rarity;
alter table public.gifts_catalog add constraint gifts_price_matches_rarity
  check (category = 'CLASSICO' or cost_points is null or cost_points = public.gift_rarity_price(rarity));

-- Registro das mudanças no catálogo (quem, quando, antes e depois).
create table if not exists public.gift_catalog_changes (
  id bigint generated always as identity primary key,
  gift_id uuid not null references public.gifts_catalog (id),
  changed_by uuid references public.users (id),
  old_row jsonb,
  new_row jsonb,
  changed_at timestamptz not null default now()
);
alter table public.gift_catalog_changes enable row level security;
revoke all on public.gift_catalog_changes from anon, authenticated;
grant all on public.gift_catalog_changes to service_role;

create or replace function public.trg_gift_catalog_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) - 'updated_at' - 'version' = to_jsonb(old) - 'updated_at' - 'version' then
      return new;
    end if;
    new.updated_at := now();
    new.version := old.version + 1;
  end if;
  insert into public.gift_catalog_changes (gift_id, changed_by, old_row, new_row)
  values (new.id, auth.uid(), case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;
revoke execute on function public.trg_gift_catalog_audit() from anon, authenticated, public;
drop trigger if exists gift_catalog_audit on public.gifts_catalog;
create trigger gift_catalog_audit before update on public.gifts_catalog
  for each row execute function public.trg_gift_catalog_audit();
drop trigger if exists gift_catalog_audit_insert on public.gifts_catalog;
create trigger gift_catalog_audit_insert after insert on public.gifts_catalog
  for each row execute function public.trg_gift_catalog_audit();

-- Os 6 presentes antigos saem da loja (o histórico de quem recebeu fica).
update public.gifts_catalog set enabled = false where code is null and category = 'CLASSICO' and enabled;

-- Os 80 presentes. IDs estáveis (code); gravar de novo só muda o que estiver diferente.
insert into public.gifts_catalog
  (code, name, emoji, cost_points, category, rarity, enabled, purchase_mode, asset_path, thumb_path, sort_order)
values
  ('AMI-01', 'Abraço de Amigo', '💜', 50, 'AMIZADE', 'COMUM', true, 'POINTS', '/presentes/ami-01.webp', '/presentes/mini/ami-01.webp', 1),
  ('AMI-02', 'Café com Resenha', '💜', 50, 'AMIZADE', 'COMUM', true, 'POINTS', '/presentes/ami-02.webp', '/presentes/mini/ami-02.webp', 2),
  ('AMI-03', 'Pizza da Galera', '💜', 50, 'AMIZADE', 'COMUM', true, 'POINTS', '/presentes/ami-03.webp', '/presentes/mini/ami-03.webp', 3),
  ('AMI-04', 'Macaco da Resenha', '💜', 50, 'AMIZADE', 'COMUM', true, 'POINTS', '/presentes/ami-04.webp', '/presentes/mini/ami-04.webp', 4),
  ('AMI-05', 'Chocolate da Amizade', '💜', 120, 'AMIZADE', 'INCOMUM', true, 'POINTS', '/presentes/ami-05.webp', '/presentes/mini/ami-05.webp', 5),
  ('AMI-06', 'Brinde à Parceria', '💜', 120, 'AMIZADE', 'INCOMUM', true, 'POINTS', '/presentes/ami-06.webp', '/presentes/mini/ami-06.webp', 6),
  ('AMI-07', 'Dupla Gamer', '💜', 120, 'AMIZADE', 'INCOMUM', true, 'POINTS', '/presentes/ami-07.webp', '/presentes/mini/ami-07.webp', 7),
  ('AMI-08', 'Amuleto da Sorte', '💜', 120, 'AMIZADE', 'INCOMUM', true, 'POINTS', '/presentes/ami-08.webp', '/presentes/mini/ami-08.webp', 8),
  ('AMI-09', 'Ursinho da Amizade', '💜', 300, 'AMIZADE', 'RARO', true, 'POINTS', '/presentes/ami-09.webp', '/presentes/mini/ami-09.webp', 9),
  ('AMI-10', 'Parceiro de Todas', '💜', 300, 'AMIZADE', 'RARO', true, 'POINTS', '/presentes/ami-10.webp', '/presentes/mini/ami-10.webp', 10),
  ('AMI-11', 'Troféu da Lealdade', '💜', 300, 'AMIZADE', 'RARO', true, 'POINTS', '/presentes/ami-11.webp', '/presentes/mini/ami-11.webp', 11),
  ('AMI-12', 'Headset da Parceria', '💜', 300, 'AMIZADE', 'RARO', true, 'POINTS', '/presentes/ami-12.webp', '/presentes/mini/ami-12.webp', 12),
  ('AMI-13', 'Coração Bræts', '💜', 750, 'AMIZADE', 'EPICO', true, 'POINTS', '/presentes/ami-13.webp', '/presentes/mini/ami-13.webp', 13),
  ('AMI-14', 'Memórias de Sunday City', '💜', 750, 'AMIZADE', 'EPICO', true, 'POINTS', '/presentes/ami-14.webp', '/presentes/mini/ami-14.webp', 14),
  ('AMI-15', 'Festa dos Parceiros', '💜', 750, 'AMIZADE', 'EPICO', true, 'POINTS', '/presentes/ami-15.webp', '/presentes/mini/ami-15.webp', 15),
  ('AMI-16', 'Fogueira Bræts', '💜', 750, 'AMIZADE', 'EPICO', true, 'POINTS', '/presentes/ami-16.webp', '/presentes/mini/ami-16.webp', 16),
  ('AMI-17', 'Amigo de Ouro', '💜', 1500, 'AMIZADE', 'LENDARIO', true, 'POINTS', '/presentes/ami-17.webp', '/presentes/mini/ami-17.webp', 17),
  ('AMI-18', 'Resenha na Praia', '💜', 1500, 'AMIZADE', 'LENDARIO', true, 'POINTS', '/presentes/ami-18.webp', '/presentes/mini/ami-18.webp', 18),
  ('AMI-19', 'Coroa da Lealdade', '💜', 1500, 'AMIZADE', 'LENDARIO', true, 'POINTS', '/presentes/ami-19.webp', '/presentes/mini/ami-19.webp', 19),
  ('AMI-20', 'Amizade Infinita', '💜', 1500, 'AMIZADE', 'LENDARIO', true, 'POINTS', '/presentes/ami-20.webp', '/presentes/mini/ami-20.webp', 20),
  ('CON-01', 'Troca de Olhares', '💗', 50, 'SE_CONHECENDO', 'COMUM', true, 'POINTS', '/presentes/con-01.webp', '/presentes/mini/con-01.webp', 21),
  ('CON-02', 'Doce Interesse', '💗', 50, 'SE_CONHECENDO', 'COMUM', true, 'POINTS', '/presentes/con-02.webp', '/presentes/mini/con-02.webp', 22),
  ('CON-03', 'Primeiro Encanto', '💗', 50, 'SE_CONHECENDO', 'COMUM', true, 'POINTS', '/presentes/con-03.webp', '/presentes/mini/con-03.webp', 23),
  ('CON-04', 'Café a Dois', '💗', 50, 'SE_CONHECENDO', 'COMUM', true, 'POINTS', '/presentes/con-04.webp', '/presentes/mini/con-04.webp', 24),
  ('CON-05', 'Rosa da Conquista', '💗', 120, 'SE_CONHECENDO', 'INCOMUM', true, 'POINTS', '/presentes/con-05.webp', '/presentes/mini/con-05.webp', 25),
  ('CON-06', 'Admirador Secreto', '💗', 120, 'SE_CONHECENDO', 'INCOMUM', true, 'POINTS', '/presentes/con-06.webp', '/presentes/mini/con-06.webp', 26),
  ('CON-07', 'Borboletas no Estômago', '💗', 120, 'SE_CONHECENDO', 'INCOMUM', true, 'POINTS', '/presentes/con-07.webp', '/presentes/mini/con-07.webp', 27),
  ('CON-08', 'Doce Tentação', '💗', 120, 'SE_CONHECENDO', 'INCOMUM', true, 'POINTS', '/presentes/con-08.webp', '/presentes/mini/con-08.webp', 28),
  ('CON-09', 'Beijo de Encanto', '💗', 300, 'SE_CONHECENDO', 'RARO', true, 'POINTS', '/presentes/con-09.webp', '/presentes/mini/con-09.webp', 29),
  ('CON-10', 'Flechada do Cupido', '💗', 300, 'SE_CONHECENDO', 'RARO', true, 'POINTS', '/presentes/con-10.webp', '/presentes/mini/con-10.webp', 30),
  ('CON-11', 'Surpresa do Coração', '💗', 300, 'SE_CONHECENDO', 'RARO', true, 'POINTS', '/presentes/con-11.webp', '/presentes/mini/con-11.webp', 31),
  ('CON-12', 'Primeira Foto Juntos', '💗', 300, 'SE_CONHECENDO', 'RARO', true, 'POINTS', '/presentes/con-12.webp', '/presentes/mini/con-12.webp', 32),
  ('CON-13', 'Encontro ao Luar', '💗', 750, 'SE_CONHECENDO', 'EPICO', true, 'POINTS', '/presentes/con-13.webp', '/presentes/mini/con-13.webp', 33),
  ('CON-14', 'Flores para Você', '💗', 750, 'SE_CONHECENDO', 'EPICO', true, 'POINTS', '/presentes/con-14.webp', '/presentes/mini/con-14.webp', 34),
  ('CON-15', 'Chave do Meu Coração', '💗', 750, 'SE_CONHECENDO', 'EPICO', true, 'POINTS', '/presentes/con-15.webp', '/presentes/mini/con-15.webp', 35),
  ('CON-16', 'Pássaros Apaixonados', '💗', 750, 'SE_CONHECENDO', 'EPICO', true, 'POINTS', '/presentes/con-16.webp', '/presentes/mini/con-16.webp', 36),
  ('CON-17', 'Atração Irresistível', '💗', 1500, 'SE_CONHECENDO', 'LENDARIO', true, 'POINTS', '/presentes/con-17.webp', '/presentes/mini/con-17.webp', 37),
  ('CON-18', 'Estrela do Destino', '💗', 1500, 'SE_CONHECENDO', 'LENDARIO', true, 'POINTS', '/presentes/con-18.webp', '/presentes/mini/con-18.webp', 38),
  ('CON-19', 'Voo dos Sonhos', '💗', 1500, 'SE_CONHECENDO', 'LENDARIO', true, 'POINTS', '/presentes/con-19.webp', '/presentes/mini/con-19.webp', 39),
  ('CON-20', 'Chama do Primeiro Amor', '💗', 1500, 'SE_CONHECENDO', 'LENDARIO', true, 'POINTS', '/presentes/con-20.webp', '/presentes/mini/con-20.webp', 40),
  ('NAM-01', 'Meu Grande Amor', '❤️', 50, 'NAMORO', 'COMUM', true, 'POINTS', '/presentes/nam-01.webp', '/presentes/mini/nam-01.webp', 41),
  ('NAM-02', 'Beijo Inesquecível', '❤️', 50, 'NAMORO', 'COMUM', true, 'POINTS', '/presentes/nam-02.webp', '/presentes/mini/nam-02.webp', 42),
  ('NAM-03', 'Ursinho Apaixonado', '❤️', 50, 'NAMORO', 'COMUM', true, 'POINTS', '/presentes/nam-03.webp', '/presentes/mini/nam-03.webp', 43),
  ('NAM-04', 'Presente da Paixão', '❤️', 50, 'NAMORO', 'COMUM', true, 'POINTS', '/presentes/nam-04.webp', '/presentes/mini/nam-04.webp', 44),
  ('NAM-05', 'Brinde ao Amor', '❤️', 120, 'NAMORO', 'INCOMUM', true, 'POINTS', '/presentes/nam-05.webp', '/presentes/mini/nam-05.webp', 45),
  ('NAM-06', 'Corações Conectados', '❤️', 120, 'NAMORO', 'INCOMUM', true, 'POINTS', '/presentes/nam-06.webp', '/presentes/mini/nam-06.webp', 46),
  ('NAM-07', 'Jantar Romântico', '❤️', 120, 'NAMORO', 'INCOMUM', true, 'POINTS', '/presentes/nam-07.webp', '/presentes/mini/nam-07.webp', 47),
  ('NAM-08', 'Nosso Pôr do Sol', '❤️', 120, 'NAMORO', 'INCOMUM', true, 'POINTS', '/presentes/nam-08.webp', '/presentes/mini/nam-08.webp', 48),
  ('NAM-09', 'Aliança de Compromisso', '❤️', 300, 'NAMORO', 'RARO', true, 'POINTS', '/presentes/nam-09.webp', '/presentes/mini/nam-09.webp', 49),
  ('NAM-10', 'Buquê da Paixão', '❤️', 300, 'NAMORO', 'RARO', true, 'POINTS', '/presentes/nam-10.webp', '/presentes/mini/nam-10.webp', 50),
  ('NAM-11', 'Voo a Dois', '❤️', 300, 'NAMORO', 'RARO', true, 'POINTS', '/presentes/nam-11.webp', '/presentes/mini/nam-11.webp', 51),
  ('NAM-12', 'Perfume do Amor', '❤️', 300, 'NAMORO', 'RARO', true, 'POINTS', '/presentes/nam-12.webp', '/presentes/mini/nam-12.webp', 52),
  ('NAM-13', 'Meu Mundo é Você', '❤️', 750, 'NAMORO', 'EPICO', true, 'POINTS', '/presentes/nam-13.webp', '/presentes/mini/nam-13.webp', 53),
  ('NAM-14', 'Almas Gêmeas', '❤️', 750, 'NAMORO', 'EPICO', true, 'POINTS', '/presentes/nam-14.webp', '/presentes/mini/nam-14.webp', 54),
  ('NAM-15', 'Explosão de Amor', '❤️', 750, 'NAMORO', 'EPICO', true, 'POINTS', '/presentes/nam-15.webp', '/presentes/mini/nam-15.webp', 55),
  ('NAM-16', 'Iate dos Apaixonados', '❤️', 750, 'NAMORO', 'EPICO', true, 'POINTS', '/presentes/nam-16.webp', '/presentes/mini/nam-16.webp', 56),
  ('NAM-17', 'Amor Precioso', '❤️', 1500, 'NAMORO', 'LENDARIO', true, 'POINTS', '/presentes/nam-17.webp', '/presentes/mini/nam-17.webp', 57),
  ('NAM-18', 'Memória de Nós Dois', '❤️', 1500, 'NAMORO', 'LENDARIO', true, 'POINTS', '/presentes/nam-18.webp', '/presentes/mini/nam-18.webp', 58),
  ('NAM-19', 'Melodia dos Apaixonados', '❤️', 1500, 'NAMORO', 'LENDARIO', true, 'POINTS', '/presentes/nam-19.webp', '/presentes/mini/nam-19.webp', 59),
  ('NAM-20', 'Amor Sem Limites', '❤️', 1500, 'NAMORO', 'LENDARIO', true, 'POINTS', '/presentes/nam-20.webp', '/presentes/mini/nam-20.webp', 60),
  ('CAS-01', 'Tesouro do Amor', '💍', null, 'CASAMENTO', 'COMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-01.webp', '/presentes/mini/cas-01.webp', 61),
  ('CAS-02', 'Brinde à Eternidade', '💍', null, 'CASAMENTO', 'COMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-02.webp', '/presentes/mini/cas-02.webp', 62),
  ('CAS-03', 'Pombas da União', '💍', null, 'CASAMENTO', 'COMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-03.webp', '/presentes/mini/cas-03.webp', 63),
  ('CAS-04', 'Bolo dos Noivos', '💍', null, 'CASAMENTO', 'COMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-04.webp', '/presentes/mini/cas-04.webp', 64),
  ('CAS-05', 'Buquê Imperial', '💍', null, 'CASAMENTO', 'INCOMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-05.webp', '/presentes/mini/cas-05.webp', 65),
  ('CAS-06', 'Carruagem dos Sonhos', '💍', null, 'CASAMENTO', 'INCOMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-06.webp', '/presentes/mini/cas-06.webp', 66),
  ('CAS-07', 'Suíte Nupcial', '💍', null, 'CASAMENTO', 'INCOMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-07.webp', '/presentes/mini/cas-07.webp', 67),
  ('CAS-08', 'Árvore da Eternidade', '💍', null, 'CASAMENTO', 'INCOMUM', false, 'REAL_MONEY_FUTURE', '/presentes/cas-08.webp', '/presentes/mini/cas-08.webp', 68),
  ('CAS-09', 'Alianças Eternas', '💍', null, 'CASAMENTO', 'RARO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-09.webp', '/presentes/mini/cas-09.webp', 69),
  ('CAS-10', 'Limousine dos Noivos', '💍', null, 'CASAMENTO', 'RARO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-10.webp', '/presentes/mini/cas-10.webp', 70),
  ('CAS-11', 'Coração de Cristal', '💍', null, 'CASAMENTO', 'RARO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-11.webp', '/presentes/mini/cas-11.webp', 71),
  ('CAS-12', 'Mil Rosas Eternas', '💍', null, 'CASAMENTO', 'RARO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-12.webp', '/presentes/mini/cas-12.webp', 72),
  ('CAS-13', 'Lua de Mel dos Sonhos', '💍', null, 'CASAMENTO', 'EPICO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-13.webp', '/presentes/mini/cas-13.webp', 73),
  ('CAS-14', 'Paraíso a Dois', '💍', null, 'CASAMENTO', 'EPICO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-14.webp', '/presentes/mini/cas-14.webp', 74),
  ('CAS-15', 'Castelo dos Sonhos', '💍', null, 'CASAMENTO', 'EPICO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-15.webp', '/presentes/mini/cas-15.webp', 75),
  ('CAS-16', 'Diamante Imperial', '💍', null, 'CASAMENTO', 'EPICO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-16.webp', '/presentes/mini/cas-16.webp', 76),
  ('CAS-17', 'Casamento Real', '💍', null, 'CASAMENTO', 'LENDARIO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-17.webp', '/presentes/mini/cas-17.webp', 77),
  ('CAS-18', 'Universo de Amor', '💍', null, 'CASAMENTO', 'LENDARIO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-18.webp', '/presentes/mini/cas-18.webp', 78),
  ('CAS-19', 'Iate Real', '💍', null, 'CASAMENTO', 'LENDARIO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-19.webp', '/presentes/mini/cas-19.webp', 79),
  ('CAS-20', 'Até que a Eternidade nos Una', '💍', null, 'CASAMENTO', 'LENDARIO', false, 'REAL_MONEY_FUTURE', '/presentes/cas-20.webp', '/presentes/mini/cas-20.webp', 80)
on conflict (code) where code is not null do update set
  name = excluded.name, emoji = excluded.emoji, cost_points = excluded.cost_points,
  category = excluded.category, rarity = excluded.rarity, enabled = excluded.enabled,
  purchase_mode = excluded.purchase_mode, asset_path = excluded.asset_path,
  thumb_path = excluded.thumb_path, sort_order = excluded.sort_order
where (gifts_catalog.name, gifts_catalog.emoji, gifts_catalog.cost_points, gifts_catalog.category, gifts_catalog.rarity,
       gifts_catalog.enabled, gifts_catalog.purchase_mode, gifts_catalog.asset_path, gifts_catalog.thumb_path, gifts_catalog.sort_order)
  is distinct from
      (excluded.name, excluded.emoji, excluded.cost_points, excluded.category, excluded.rarity,
       excluded.enabled, excluded.purchase_mode, excluded.asset_path, excluded.thumb_path, excluded.sort_order);

-- ---------------------------------------------------------------------------
-- 2. Recibos e extrato de pontos
-- ---------------------------------------------------------------------------
alter table public.user_gifts
  add column if not exists price_snapshot integer,
  add column if not exists rarity_snapshot text,
  add column if not exists category_snapshot text,
  add column if not exists name_snapshot varchar(60),
  add column if not exists idempotency_key uuid;
create unique index if not exists user_gifts_idempotency_key
  on public.user_gifts (sender_id, idempotency_key) where idempotency_key is not null;
create index if not exists user_gifts_sender_idx on public.user_gifts (sender_id, sent_at desc);

-- Presentes antigos: o recibo ganha o preço e o nome de hoje (não muda mais depois).
update public.user_gifts ug
   set price_snapshot = g.cost_points, rarity_snapshot = g.rarity, category_snapshot = g.category, name_snapshot = g.name
  from public.gifts_catalog g
 where g.id = ug.gift_id and ug.price_snapshot is null;

-- Recibo não se edita: só favoritar/ocultar (dono) e moderação mexem.
create or replace function public.trg_user_gifts_receipt() returns trigger
language plpgsql as $$
begin
  if (new.gift_id, new.sender_id, new.receiver_id, new.sent_at, new.price_snapshot, new.rarity_snapshot,
      new.category_snapshot, new.name_snapshot, new.idempotency_key)
     is distinct from
     (old.gift_id, old.sender_id, old.receiver_id, old.sent_at, old.price_snapshot, old.rarity_snapshot,
      old.category_snapshot, old.name_snapshot, old.idempotency_key) then
    raise exception 'O recibo de um presente não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists user_gifts_receipt on public.user_gifts;
create trigger user_gifts_receipt before update on public.user_gifts
  for each row execute function public.trg_user_gifts_receipt();

create table if not exists public.points_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id),
  delta integer not null,
  balance_after integer not null,
  reason text not null check (reason in ('CHECKIN', 'GIFT_SENT', 'WELCOME_BONUS', 'ADJUST')),
  ref_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
alter table public.points_ledger enable row level security;
revoke all on public.points_ledger from anon, authenticated;
grant select on public.points_ledger to authenticated;
grant all on public.points_ledger to service_role;
drop policy if exists points_ledger_select on public.points_ledger;
create policy points_ledger_select on public.points_ledger for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. Check-in: 10 pontos a cada 60 minutos (relógio do servidor)
-- ---------------------------------------------------------------------------
create or replace function public.checkin_interval() returns interval
language sql immutable as $$ select interval '60 minutes' $$;

create or replace function public.do_checkin() returns json
language plpgsql security definer set search_path = public as $$
declare v_user public.users;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  -- A trava na linha impede dois check-ins ao mesmo tempo.
  select * into v_user from public.users where id = auth.uid() for update;
  perform public.require(v_user.last_checkin_at is null or v_user.last_checkin_at <= now() - public.checkin_interval(),
    'O próximo check-in ainda não foi liberado.');
  update public.users
     set checkin_points = checkin_points + 10, last_checkin_at = now()
   where id = auth.uid()
   returning * into v_user;
  insert into public.points_ledger (user_id, delta, balance_after, reason) values (v_user.id, 10, v_user.checkin_points, 'CHECKIN');
  return json_build_object('checkin_points', v_user.checkin_points,
                           'next_checkin_at', v_user.last_checkin_at + public.checkin_interval());
end $$;

-- A preferência de confirmação de leitura aparece no perfil de quem está logado.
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
    'next_checkin_at', case when u.last_checkin_at is null then null else u.last_checkin_at + public.checkin_interval() end,
    'blackjack_group_id', u.blackjack_group_id, 'group_name', g.name,
    'server_mod_access', u.server_mod_access and u.role <> 'WAITLIST',
    'server_mod_tier', u.server_mod_tier,
    'bio', u.bio, 'instagram', u.instagram, 'external_link', u.external_link,
    'status_text', case when u.status_expires_at > now() then u.status_text end,
    'status_expires_at', case when u.status_expires_at > now() then u.status_expires_at end,
    'availability', u.availability, 'show_online', u.show_online, 'show_birthday', u.show_birthday,
    'username_changed_at', u.username_changed_at,
    'profile_audience', u.profile_audience, 'friends_list_visibility', u.friends_list_visibility,
    'status_visibility', u.status_visibility, 'messages_from', u.messages_from,
    'allow_gifts', u.allow_gifts, 'allow_testimonials', u.allow_testimonials,
    'muted_notifications', u.muted_notifications,
    'unread_notifications', (select count(*) from public.notifications n where n.user_id = u.id and n.read_at is null),
    'read_receipts', u.read_receipts,
    'unread_chats', (select count(*) from public.conversation_members cm
                     join public.conversations c on c.id = cm.conversation_id
                     where cm.user_id = u.id and cm.archived_at is null and coalesce(cm.muted_until <= now(), true)
                       and (cm.marked_unread or c.last_message_at > cm.last_read_at))
  )
  from public.users u
  left join public.blackjack_groups g on g.id = u.blackjack_group_id
  where u.id = auth.uid()
$$;


-- Boas-vindas também entram no extrato.
create or replace function public.grant_welcome_bonus(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_points integer;
begin
  update public.users
     set checkin_points = checkin_points + public.welcome_bonus_points(), welcome_bonus_at = now()
   where id = p_user and welcome_bonus_at is null and is_active and role <> 'WAITLIST' and deleted_at is null
   returning checkin_points into v_points;
  if v_points is null then
    return false;
  end if;
  insert into public.points_ledger (user_id, delta, balance_after, reason)
  values (p_user, public.welcome_bonus_points(), v_points, 'WELCOME_BONUS');
  insert into public.notifications (user_id, actor_id, type, preview)
  values (p_user, null, 'WELCOME_BONUS',
          'Você ganhou ' || public.welcome_bonus_points() || ' pontos de boas-vindas! Use para mandar presentes na Social.');
  return true;
end $$;
revoke execute on function public.grant_welcome_bonus(uuid) from anon, authenticated, public;
grant execute on function public.grant_welcome_bonus(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Enviar presente
-- ---------------------------------------------------------------------------
drop function if exists public.send_gift(uuid, uuid, text);
drop function if exists public.send_gift(uuid, uuid, text, uuid);
create function public.send_gift(p_receiver uuid, p_gift uuid, p_message text default null, p_idempotency uuid default null)
returns json
language plpgsql security definer set search_path = public as $$
declare v_g public.gifts_catalog; v_ug public.user_gifts; v_points integer; v_msg text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  -- Trava a carteira de quem manda: envios ao mesmo tempo passam um de cada vez.
  select checkin_points into v_points from public.users where id = auth.uid() for update;

  -- Mesmo envio repetido (rede caiu, toque duplo): devolve o recibo que já existe, sem cobrar.
  if p_idempotency is not null then
    select * into v_ug from public.user_gifts where sender_id = auth.uid() and idempotency_key = p_idempotency;
    if found then
      return json_build_object('user_gift_id', v_ug.id, 'points', v_points, 'duplicate', true,
                               'price', v_ug.price_snapshot, 'name', v_ug.name_snapshot, 'sent_at', v_ug.sent_at);
    end if;
  end if;

  perform public.require(p_receiver is not null and p_receiver <> auth.uid(), 'Escolha outra pessoa para receber o presente.');
  perform public.require(exists (select 1 from public.users where id = p_receiver and is_active and role <> 'WAITLIST')
                         and not public.blocked_with(p_receiver), 'Perfil não encontrado.');
  perform public.require((select allow_gifts from public.users where id = p_receiver), 'Essa pessoa não está recebendo presentes.');
  v_msg := nullif(trim(coalesce(p_message, '')), '');
  perform public.require(length(coalesce(v_msg, '')) <= 140, 'A mensagem pode ter até 140 caracteres.');

  select * into v_g from public.gifts_catalog where id = p_gift;
  perform public.require(found, 'Presente não encontrado.');
  perform public.require(v_g.category <> 'CASAMENTO', 'Os presentes de Casamento ainda não estão disponíveis.');
  perform public.require(v_g.enabled and v_g.purchase_mode = 'POINTS' and v_g.cost_points is not null,
    'Esse presente não está disponível na loja.');
  perform public.require((select count(*) from public.user_gifts where sender_id = auth.uid()
                          and sent_at > now() - interval '1 minute') < 10,
    'Calma! Você mandou muitos presentes seguidos. Espere um pouco.');
  perform public.require(v_points >= v_g.cost_points, 'Você não tem pontos suficientes para esse presente.');

  update public.users set checkin_points = checkin_points - v_g.cost_points
   where id = auth.uid() returning checkin_points into v_points;
  insert into public.user_gifts (gift_id, sender_id, receiver_id, message, price_snapshot, rarity_snapshot,
                                 category_snapshot, name_snapshot, idempotency_key)
  values (v_g.id, auth.uid(), p_receiver, v_msg, v_g.cost_points, v_g.rarity, v_g.category, v_g.name, p_idempotency)
  returning * into v_ug;
  insert into public.points_ledger (user_id, delta, balance_after, reason, ref_id)
  values (auth.uid(), -v_g.cost_points, v_points, 'GIFT_SENT', v_ug.id);
  return json_build_object('user_gift_id', v_ug.id, 'points', v_points, 'duplicate', false,
                           'price', v_ug.price_snapshot, 'name', v_ug.name_snapshot, 'sent_at', v_ug.sent_at);
end $$;
revoke execute on function public.send_gift(uuid, uuid, text, uuid) from anon, public;
grant execute on function public.send_gift(uuid, uuid, text, uuid) to authenticated;

-- Presentes que eu mandei (recibos).
create or replace function public.my_sent_gifts(p_limit integer default 50)
returns table (id uuid, sent_at timestamptz, price integer, rarity text, category text, name text, message text,
               code text, thumb_path text, receiver_username varchar, receiver_nickname varchar, receiver_avatar_url text)
language sql stable security definer set search_path = public as $$
  select ug.id, ug.sent_at, ug.price_snapshot, ug.rarity_snapshot, ug.category_snapshot,
         coalesce(ug.name_snapshot, g.name)::text, ug.message::text, g.code::text, g.thumb_path,
         u.username, u.nickname, u.avatar_url
  from public.user_gifts ug
  join public.gifts_catalog g on g.id = ug.gift_id
  join public.users u on u.id = ug.receiver_id
  where ug.sender_id = auth.uid() and public.is_active_user()
  order by ug.sent_at desc
  limit least(coalesce(p_limit, 50), 100)
$$;
revoke execute on function public.my_sent_gifts(integer) from anon, public;
grant execute on function public.my_sent_gifts(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Cartão do presente no chat (quem mandou ou quem recebeu; não cobra de novo)
-- ---------------------------------------------------------------------------
create or replace function public.share_gift_card(p_user_gift uuid, p_client_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_ug public.user_gifts; v_g public.gifts_catalog; v_other uuid; v_conv uuid;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select * into v_ug from public.user_gifts where id = p_user_gift and auth.uid() in (sender_id, receiver_id);
  perform public.require(found, 'Presente não encontrado.');
  select * into v_g from public.gifts_catalog where id = v_ug.gift_id;
  v_other := case when v_ug.sender_id = auth.uid() then v_ug.receiver_id else v_ug.sender_id end;
  v_conv := public.get_or_create_direct(v_other);
  perform public.require(v_conv is not null, 'Não dá para conversar com essa pessoa agora.');
  perform public.post_message(v_conv, p_client_id, 'GIFT', null, null,
    jsonb_build_object(
      'user_gift_id', v_ug.id, 'code', v_g.code, 'name', coalesce(v_ug.name_snapshot, v_g.name),
      'rarity', v_ug.rarity_snapshot, 'category', v_ug.category_snapshot,
      'image', coalesce(v_g.asset_path, ''), 'thumb', coalesce(v_g.thumb_path, ''), 'emoji', v_g.emoji,
      'message', v_ug.message, 'sent_at', v_ug.sent_at,
      'sender_id', v_ug.sender_id, 'receiver_id', v_ug.receiver_id,
      'sender_nickname', (select nickname from public.users where id = v_ug.sender_id),
      'receiver_nickname', (select nickname from public.users where id = v_ug.receiver_id)),
    false);
  return v_conv;
end $$;
revoke execute on function public.share_gift_card(uuid, uuid) from anon, public;
grant execute on function public.share_gift_card(uuid, uuid) to authenticated;

create or replace function public.chat_preview(m public.chat_messages) returns text
language sql immutable as $$
  select case
    when m.deleted_at is not null then 'Mensagem apagada'
    when m.kind = 'TEXT' then left(m.content, 120)
    when m.kind = 'IMAGE' then '📷 ' || coalesce(left(m.content, 100), 'Foto')
    when m.kind = 'VIDEO' then '🎬 ' || coalesce(left(m.content, 100), 'Vídeo')
    when m.kind = 'FILE' then '📄 ' || coalesce(m.metadata->>'name', 'Documento')
    when m.kind = 'VOICE' then '🎤 Mensagem de voz'
    when m.kind = 'GIF' then 'GIF'
    when m.kind = 'STICKER' then case when (m.metadata->>'has_audio')::boolean then '🔊 Figurinha sonora' else 'Figurinha' end
    when m.kind = 'POLL' then '📊 ' || coalesce(m.metadata->>'question', 'Enquete')
    when m.kind::text = 'GIFT' then '🎁 Presente: ' || coalesce(m.metadata->>'name', '')
    else coalesce(m.content, '')
  end
$$;

-- ---------------------------------------------------------------------------
-- 6. Denunciar presente (quem recebeu denuncia; a staff pode esconder e apagar a mensagem)
-- ---------------------------------------------------------------------------
create or replace function public.report_content(p_type public.report_target, p_target uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_snapshot text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(length(trim(coalesce(p_reason, ''))) between 3 and 500, 'Conte em poucas palavras o que aconteceu.');
  if p_type::text = 'USER' then
    select id, nickname || ' (@' || username || ')' into v_user, v_snapshot from public.users where id = p_target;
  elsif p_type::text = 'TESTIMONIAL' then
    select author_id, content into v_user, v_snapshot from public.testimonials
     where id = p_target and (status = 'APPROVED' or target_id = auth.uid());
  elsif p_type::text = 'POST' then
    select author_id, coalesce(caption, '(publicação sem legenda)') into v_user, v_snapshot from public.posts
     where id = p_target and public.can_view_post(p_target);
  elsif p_type::text = 'COMMENT' then
    select c.author_id, c.content into v_user, v_snapshot from public.post_comments c
     where c.id = p_target and public.can_view_post(c.post_id);
  elsif p_type::text = 'MESSAGE' then
    -- A staff vê só a mensagem denunciada (cópia), nunca a conversa inteira.
    select m.sender_id, public.chat_preview(m) into v_user, v_snapshot from public.chat_messages m
     where m.id = p_target and m.deleted_at is null and public.is_conv_member(m.conversation_id);
  elsif p_type::text = 'GIFT' then
    select ug.sender_id, '🎁 ' || coalesce(ug.name_snapshot, g.name) || coalesce(': “' || ug.message || '”', '')
      into v_user, v_snapshot
      from public.user_gifts ug join public.gifts_catalog g on g.id = ug.gift_id
     where ug.id = p_target and ug.receiver_id = auth.uid();
  end if;
  perform public.require(v_user is not null, 'Conteúdo não encontrado.');
  perform public.require(v_user <> auth.uid(), 'Você não pode denunciar a si mesmo.');
  insert into public.reports (reporter_id, target_type, target_id, target_user_id, snapshot, reason)
  values (auth.uid(), p_type, p_target, v_user, v_snapshot, trim(p_reason));
exception when unique_violation then
  raise exception 'Você já denunciou isso. A staff vai analisar.' using errcode = 'P0001';
end $$;

create or replace function public.admin_list_reports(p_open boolean)
returns table (id uuid, target_type public.report_target, target_id uuid, snapshot text, reason text,
               status public.report_status, resolution_note text, created_at timestamptz, resolved_at timestamptz,
               reporter_nickname varchar, reporter_username varchar,
               target_nickname varchar, target_username varchar, resolver_nickname varchar,
               content_exists boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.target_type, r.target_id, r.snapshot, r.reason, r.status, r.resolution_note, r.created_at, r.resolved_at,
         rep.nickname, rep.username, tu.nickname, tu.username, res.nickname,
         case r.target_type::text
           when 'TESTIMONIAL' then exists (select 1 from public.testimonials t where t.id = r.target_id)
           when 'USER' then exists (select 1 from public.users u where u.id = r.target_id and u.is_active)
           when 'POST' then exists (select 1 from public.posts p where p.id = r.target_id)
           when 'COMMENT' then exists (select 1 from public.post_comments c where c.id = r.target_id)
           when 'MESSAGE' then exists (select 1 from public.chat_messages m where m.id = r.target_id and m.deleted_at is null)
           when 'GIFT' then exists (select 1 from public.user_gifts ug where ug.id = r.target_id and not ug.is_hidden)
         end
  from public.reports r
  join public.users rep on rep.id = r.reporter_id
  left join public.users tu on tu.id = r.target_user_id
  left join public.users res on res.id = r.resolved_by
  where public.is_report_reviewer()
    and ((p_open and r.status = 'OPEN') or (not p_open and r.status <> 'OPEN'))
  order by r.created_at desc
  limit 100
$$;

create or replace function public.resolve_report(p_id uuid, p_status public.report_status, p_note text, p_remove_content boolean)
returns text[]
language plpgsql security definer set search_path = public as $$
declare v_report public.reports; v_paths text[] := '{}'; v_msg public.chat_messages;
begin
  perform public.require(public.is_report_reviewer(), 'Só o Líder, os Admins e o Moderador SC analisam denúncias.');
  perform public.require(p_status in ('RESOLVED', 'DISMISSED'), 'Escolha como encerrar a denúncia.');
  select * into v_report from public.reports where id = p_id for update;
  perform public.require(found, 'Denúncia não encontrada.');
  if p_remove_content then
    if v_report.target_type::text = 'TESTIMONIAL' then
      delete from public.testimonials where id = v_report.target_id;
    elsif v_report.target_type::text = 'COMMENT' then
      delete from public.post_comments where id = v_report.target_id;
    elsif v_report.target_type::text = 'POST' then
      select coalesce(array_agg(storage_path), '{}') into v_paths from public.post_media where post_id = v_report.target_id;
      delete from public.posts where id = v_report.target_id;
    elsif v_report.target_type::text = 'MESSAGE' then
      select * into v_msg from public.chat_messages where id = v_report.target_id and deleted_at is null;
      if found then
        v_paths := public.message_files(v_msg);
        update public.chat_messages
           set deleted_at = clock_timestamp(), deleted_by = auth.uid(), content = null, metadata = null,
               pinned_at = null, updated_at = clock_timestamp()
         where id = v_msg.id;
        insert into public.chat_moderation_log (conversation_id, actor_id, target_user_id, message_id, action, reason)
        values (v_msg.conversation_id, auth.uid(), v_msg.sender_id, v_msg.id, 'DELETE_REPORTED', nullif(trim(coalesce(p_note, '')), ''));
      end if;
    elsif v_report.target_type::text = 'GIFT' then
      -- O recibo fica (preço, data, quem mandou); some do perfil e a mensagem é apagada.
      update public.user_gifts set is_hidden = true, message = null where id = v_report.target_id;
    end if;
  end if;
  update public.reports
     set status = p_status, resolution_note = nullif(trim(coalesce(p_note, '')), ''),
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = v_report.target_type and target_id = v_report.target_id and status = 'OPEN';
  return v_paths;
end $$;
