-- =============================================================================
-- Bræts Chat 2.0 — Fase 2: fotos, vídeos, documentos, voz, GIFs e Bræts Stickers+
-- Rodar no SQL Editor do Supabase depois da 0009.
--
-- Como funciona o envio de arquivos:
--   1. o app sobe o arquivo direto para o Storage (bucket privado "chat" ou "stickers"),
--      sempre numa pasta com o id da própria pessoa;
--   2. o servidor do app lê os primeiros bytes do arquivo, confere o tipo real (não só a
--      extensão) e registra o arquivo em chat_uploads (só o servidor escreve ali);
--   3. a mensagem/figurinha só aceita arquivos registrados, dentro dos limites abaixo.
-- Quem lê os arquivos: só quem é integrante de uma conversa com mensagem que usa o arquivo
-- (links assinados que vencem). Figurinhas: qualquer pessoa ativa do app.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Limites configuráveis (a Liderança muda em Admin → Figurinhas)
-- ---------------------------------------------------------------------------
create table public.chat_limits (
  id boolean primary key default true check (id),
  media_max_mb integer not null default 25 check (media_max_mb between 1 and 50),
  voice_max_seconds integer not null default 900 check (voice_max_seconds between 10 and 3600),
  media_retention_days integer not null default 90 check (media_retention_days between 7 and 3650),
  sticker_side integer not null default 512 check (sticker_side between 128 and 1024),
  sticker_max_kb integer not null default 1024 check (sticker_max_kb between 50 and 5120),
  sticker_audio_max_kb integer not null default 512 check (sticker_audio_max_kb between 20 and 2048),
  sticker_max_seconds integer not null default 15 check (sticker_max_seconds between 1 and 30),
  pack_max_mb integer not null default 5 check (pack_max_mb between 1 and 50),
  pack_max_stickers integer not null default 30 check (pack_max_stickers between 1 and 120),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
insert into public.chat_limits default values;
alter table public.chat_limits enable row level security;
create policy chat_limits_read on public.chat_limits for select to authenticated using (true);
revoke all on public.chat_limits from anon, authenticated;
grant select on public.chat_limits to authenticated;

create function public.set_chat_limits(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.has_leader_powers(), 'Só a Liderança muda os limites.');
  update public.chat_limits set
    media_max_mb = coalesce((p->>'media_max_mb')::integer, media_max_mb),
    voice_max_seconds = coalesce((p->>'voice_max_seconds')::integer, voice_max_seconds),
    media_retention_days = coalesce((p->>'media_retention_days')::integer, media_retention_days),
    sticker_side = coalesce((p->>'sticker_side')::integer, sticker_side),
    sticker_max_kb = coalesce((p->>'sticker_max_kb')::integer, sticker_max_kb),
    sticker_audio_max_kb = coalesce((p->>'sticker_audio_max_kb')::integer, sticker_audio_max_kb),
    sticker_max_seconds = coalesce((p->>'sticker_max_seconds')::integer, sticker_max_seconds),
    pack_max_mb = coalesce((p->>'pack_max_mb')::integer, pack_max_mb),
    pack_max_stickers = coalesce((p->>'pack_max_stickers')::integer, pack_max_stickers),
    updated_at = now(), updated_by = auth.uid()
  where id;
exception when check_violation or invalid_text_representation then
  raise exception 'Algum limite está fora da faixa permitida.' using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Storage: buckets privados
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('chat', 'chat', false, 52428800, array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/quicktime', 'video/webm',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
    'application/pdf', 'text/plain', 'text/csv', 'application/zip', 'application/x-zip-compressed',
    'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet']),
  -- jpeg/mov/wav só chegam pela importação (pasta "<id>/import/"); a figurinha final é PNG/WebP/GIF/MP4/WebM.
  ('stickers', 'stickers', false, 5242880, array[
    'image/png', 'image/webp', 'image/gif', 'image/jpeg', 'video/mp4', 'video/webm', 'video/quicktime',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav'])
on conflict (id) do nothing;

-- Arquivos que o servidor já conferiu (tipo real pelos primeiros bytes + tamanho).
create table public.chat_uploads (
  bucket text not null check (bucket in ('chat', 'stickers')),
  path text not null,
  owner_id uuid not null references public.users(id) on delete cascade,
  family text not null check (family in ('image', 'gif', 'video', 'audio', 'doc')),
  mime text not null,
  size bigint not null,
  created_at timestamptz not null default now(),
  primary key (bucket, path)
);
alter table public.chat_uploads enable row level security;
revoke all on public.chat_uploads from anon, authenticated;

create index chat_messages_files_idx on public.chat_messages using gin ((metadata->'files'));
create index chat_messages_sticker_idx on public.chat_messages ((metadata->>'sticker_id')) where kind = 'STICKER';
create index chat_messages_sticker_image_idx on public.chat_messages ((metadata->>'image')) where kind = 'STICKER';

-- Posso ler um arquivo do chat se alguma mensagem que eu vejo usa esse arquivo.
create function public.can_read_chat_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from public.chat_messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
    where m.metadata->'files' ? p_name and m.deleted_at is null
  )
$$;

-- Subir arquivo para uma conversa: pasta "<meu id>/<id da conversa>/" e eu posso escrever nela.
create function public.can_upload_chat(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_conv uuid; v_kind public.conversation_kind;
begin
  if split_part(p_name, '/', 1) <> auth.uid()::text or not public.is_active_user() then
    return false;
  end if;
  begin
    v_conv := split_part(p_name, '/', 2)::uuid;
  exception when others then
    return false;
  end;
  if not public.is_conv_member(v_conv) then
    return false;
  end if;
  select kind into v_kind from public.conversations where id = v_conv;
  if v_kind = 'DIRECT' then
    return not public.blocked_with(public.direct_partner(v_conv));
  end if;
  return public.can_post_in(v_conv);
end $$;

create policy chat_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and public.can_upload_chat(name));
create policy chat_files_select on storage.objects for select to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_read_chat_file(name)));
create policy chat_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);

create policy stickers_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'stickers' and public.is_active_user() and (
    (storage.foldername(name))[1] = auth.uid()::text
    or ((storage.foldername(name))[1] = 'oficial' and public.is_staff())));
create policy stickers_select on storage.objects for select to authenticated
  using (bucket_id = 'stickers' and public.is_active_user());
create policy stickers_delete on storage.objects for delete to authenticated
  using (bucket_id = 'stickers' and (storage.foldername(name))[1] = auth.uid()::text);

-- Chamado só pelo servidor do app (service role), depois de conferir os primeiros bytes.
create function public.register_upload(p_bucket text, p_path text, p_owner uuid, p_family text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_meta jsonb; v_size bigint; v_mime text; v_lim public.chat_limits; v_max bigint;
begin
  select * into v_lim from public.chat_limits;
  select o.metadata into v_meta from storage.objects o where o.bucket_id = p_bucket and o.name = p_path;
  perform public.require(found, 'Arquivo não encontrado.');
  perform public.require(split_part(p_path, '/', 1) = p_owner::text
                         or (p_bucket = 'stickers' and split_part(p_path, '/', 1) = 'oficial'), 'Esse arquivo não é seu.');
  v_size := coalesce((v_meta->>'size')::bigint, 0);
  v_mime := lower(coalesce(v_meta->>'mimetype', 'application/octet-stream'));
  perform public.require(p_family in ('image', 'gif', 'video', 'audio', 'doc'), 'Tipo de arquivo não aceito.');
  v_max := case
    when p_bucket = 'stickers' and p_family = 'audio' then v_lim.sticker_audio_max_kb::bigint * 1024
    when p_bucket = 'stickers' then v_lim.sticker_max_kb::bigint * 1024
    else v_lim.media_max_mb::bigint * 1024 * 1024 end;
  perform public.require(v_size between 1 and v_max,
    format('Arquivo grande demais (máximo %s).', case when v_max >= 1048576 then (v_max / 1048576) || ' MB' else (v_max / 1024) || ' KB' end));
  insert into public.chat_uploads (bucket, path, owner_id, family, mime, size)
  values (p_bucket, p_path, p_owner, p_family, v_mime, v_size)
  on conflict (bucket, path) do update set family = excluded.family, mime = excluded.mime, size = excluded.size;
  return jsonb_build_object('path', p_path, 'family', p_family, 'mime', v_mime, 'size', v_size);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Mensagens com mídia: foto, vídeo, documento, voz e GIF
-- ---------------------------------------------------------------------------
create function public.meta_int(p jsonb, p_key text, p_min numeric, p_max numeric) returns numeric
language sql immutable as $$
  select case when jsonb_typeof(p->p_key) = 'number' then least(greatest((p->>p_key)::numeric, p_min), p_max) end
$$;

create function public.send_media(p_conv uuid, p_client_id uuid, p_kind public.message_kind, p_caption text,
                                  p_reply_to uuid, p_meta jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_msg public.chat_messages; v_lim public.chat_limits; v_files text[]; v_main public.chat_uploads;
  v_thumb public.chat_uploads; v_meta jsonb; v_wave jsonb; v_caption text;
begin
  if p_client_id is not null then
    select * into v_msg from public.chat_messages where sender_id = auth.uid() and client_id = p_client_id;
    if found then
      return public.message_json(v_msg);
    end if;
  end if;
  select * into v_lim from public.chat_limits;
  perform public.require(p_kind::text in ('IMAGE', 'VIDEO', 'FILE', 'VOICE', 'GIF'), 'Tipo de mensagem inválido.');
  v_files := array(select f from jsonb_array_elements_text(
                     case when jsonb_typeof(p_meta->'files') = 'array' then p_meta->'files' else '[]'::jsonb end
                   ) with ordinality as x(f, i) order by i);
  perform public.require(coalesce(array_length(v_files, 1), 0) between 1 and case when p_kind = 'VIDEO' then 2 else 1 end,
    'Arquivo inválido.');
  -- Arquivo meu já conferido, ou um que eu já recebi (reenviar um GIF, por exemplo).
  select * into v_main from public.chat_uploads u
   where u.bucket = 'chat' and u.path = v_files[1] and (u.owner_id = auth.uid() or public.can_read_chat_file(u.path));
  perform public.require(found, 'O arquivo não chegou ao servidor. Tente de novo.');
  perform public.require(case p_kind
      when 'IMAGE' then v_main.family = 'image'
      when 'VIDEO' then v_main.family = 'video'
      when 'GIF' then v_main.family in ('gif', 'video')
      when 'VOICE' then v_main.family = 'audio'
      else true end,
    'O tipo do arquivo não confere com a mensagem.');
  if array_length(v_files, 1) = 2 then
    select * into v_thumb from public.chat_uploads u
     where u.bucket = 'chat' and u.path = v_files[2] and (u.owner_id = auth.uid() or public.can_read_chat_file(u.path));
    perform public.require(found and v_thumb.family = 'image', 'Capa do vídeo inválida.');
  end if;

  if p_kind = 'VOICE' then
    perform public.require(coalesce(public.meta_int(p_meta, 'duration', 0, 100000), 0) <= v_lim.voice_max_seconds,
      'A mensagem de voz passou do limite de tempo.');
    select jsonb_agg(least(greatest(round(v::numeric), 0), 100) order by i) into v_wave
      from jsonb_array_elements_text(case when jsonb_typeof(p_meta->'waveform') = 'array' then p_meta->'waveform' else '[]'::jsonb end)
           with ordinality as w(v, i)
     where i <= 64 and v ~ '^[0-9]+(\.[0-9]+)?$';
  end if;

  v_caption := case when p_kind in ('IMAGE', 'VIDEO', 'FILE', 'GIF') then nullif(trim(coalesce(p_caption, '')), '') end;
  perform public.require(coalesce(length(v_caption), 0) <= 1024, 'A legenda pode ter até 1024 caracteres.');

  v_meta := jsonb_build_object('files', to_jsonb(v_files), 'mime', v_main.mime, 'size', v_main.size)
    || jsonb_strip_nulls(jsonb_build_object(
      'width', public.meta_int(p_meta, 'width', 1, 20000)::integer,
      'height', public.meta_int(p_meta, 'height', 1, 20000)::integer,
      'duration', round(public.meta_int(p_meta, 'duration', 0, 100000), 1),
      'waveform', v_wave,
      'name', case when p_kind = 'FILE' then
                coalesce(nullif(left(regexp_replace(coalesce(p_meta->>'name', ''), '[\r\n\t/\\<>]', '', 'g'), 120), ''), 'documento') end));

  v_msg := public.post_message(p_conv, p_client_id, p_kind, v_caption, p_reply_to, v_meta, false);
  return public.message_json(v_msg);
end $$;

-- GIFs que eu já mandei, para reenviar com um toque.
create function public.my_recent_gifs() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(g order by g->>'at' desc), '[]'::jsonb) from (
    select distinct on (m.metadata->'files'->>0)
      jsonb_build_object('path', m.metadata->'files'->>0, 'mime', m.metadata->>'mime',
                         'width', m.metadata->'width', 'height', m.metadata->'height', 'at', m.created_at) as g
    from public.chat_messages m
    where m.sender_id = auth.uid() and m.kind = 'GIF' and m.deleted_at is null
      and not coalesce((m.metadata->>'expired')::boolean, false)
    order by m.metadata->'files'->>0, m.created_at desc
    limit 200
  ) x
$$;

-- Mídias da conversa (dados do grupo / da conversa).
create function public.conversation_media(p_conv uuid, p_limit integer default 60) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.message_json(m) order by m.created_at desc), '[]'::jsonb) from (
    select m.* from public.visible_messages(p_conv) m
    where m.kind in ('IMAGE', 'VIDEO', 'GIF', 'FILE') and m.deleted_at is null
      and not coalesce((m.metadata->>'expired')::boolean, false)
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit, 60), 1), 200)
  ) m
$$;

-- ---------------------------------------------------------------------------
-- 4. Bræts Stickers+
-- ---------------------------------------------------------------------------
-- O log de moderação passa a guardar detalhes (pacotes oficiais publicados/removidos).
alter table public.chat_moderation_log add column if not exists details jsonb;

create type public.sticker_category as enum ('OFFICIAL', 'SUNDAY_CITY', 'MEMES', 'USER');

create table public.sticker_packs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.users(id) on delete cascade,
  category public.sticker_category not null default 'USER',
  name varchar(40) not null check (length(trim(name)) between 1 and 40),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check ((category = 'USER') = (owner_id is not null))
);
create index sticker_packs_owner_idx on public.sticker_packs (owner_id) where removed_at is null;

create table public.stickers (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.sticker_packs(id) on delete cascade,
  owner_id uuid references public.users(id) on delete set null,
  image_path text not null,
  image_mime text not null,
  image_size bigint not null default 0,
  animated boolean not null default false,
  audio_path text,
  audio_mime text,
  audio_size bigint not null default 0,
  width integer not null default 512,
  height integer not null default 512,
  duration_ms integer,
  audio_ms integer,
  emojis varchar(16),
  version integer not null default 1,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check ((audio_path is null) = (audio_mime is null))
);
create index stickers_pack_idx on public.stickers (pack_id, position) where removed_at is null;

create table public.sticker_favorites (
  user_id uuid not null references public.users(id) on delete cascade,
  sticker_id uuid not null references public.stickers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, sticker_id)
);
create table public.sticker_recents (
  user_id uuid not null references public.users(id) on delete cascade,
  sticker_id uuid not null references public.stickers(id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (user_id, sticker_id)
);
alter table public.sticker_packs enable row level security;
alter table public.stickers enable row level security;
alter table public.sticker_favorites enable row level security;
alter table public.sticker_recents enable row level security;
revoke all on public.sticker_packs, public.stickers, public.sticker_favorites, public.sticker_recents from anon, authenticated;

create function public.sticker_json(s public.stickers) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'pack_id', s.pack_id, 'image', s.image_path, 'image_mime', s.image_mime, 'animated', s.animated,
    'audio', s.audio_path, 'audio_mime', s.audio_mime, 'has_audio', s.audio_path is not null,
    'width', s.width, 'height', s.height, 'duration_ms', s.duration_ms, 'audio_ms', s.audio_ms,
    'emojis', s.emojis, 'version', s.version, 'mine', s.owner_id = auth.uid(), 'position', s.position)
$$;

create function public.can_manage_pack(p_pack uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.sticker_packs p
    where p.id = p_pack and p.removed_at is null and public.is_active_user()
      and ((p.category = 'USER' and p.owner_id = auth.uid()) or (p.category <> 'USER' and public.is_staff()))
  )
$$;

-- Vejo uma figurinha se é de um pacote oficial, se é minha, ou se chegou numa conversa minha.
create function public.can_see_sticker(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from public.stickers s join public.sticker_packs p on p.id = s.pack_id
    where s.id = p_id and (
      (s.removed_at is null and p.removed_at is null and (p.category <> 'USER' or s.owner_id = auth.uid()))
      or exists (
        select 1 from public.chat_messages m
        join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
        where m.kind = 'STICKER' and m.metadata->>'sticker_id' = p_id::text and m.deleted_at is null))
  )
$$;

create function public.sticker_library() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.name, 'category', p.category, 'mine', p.owner_id = auth.uid(), 'position', p.position,
          'size', (select coalesce(sum(s.image_size + s.audio_size), 0) from public.stickers s where s.pack_id = p.id and s.removed_at is null),
          'stickers', coalesce((select jsonb_agg(public.sticker_json(s) order by s.position, s.created_at)
                                from public.stickers s where s.pack_id = p.id and s.removed_at is null), '[]'::jsonb))
        order by p.category, p.position, p.created_at)
      from public.sticker_packs p
      where p.removed_at is null and (p.category <> 'USER' or p.owner_id = auth.uid())), '[]'::jsonb),
    'favorites', coalesce((
      select jsonb_agg(public.sticker_json(s) order by f.created_at desc)
      from public.sticker_favorites f join public.stickers s on s.id = f.sticker_id
      where f.user_id = auth.uid() and public.can_see_sticker(s.id)), '[]'::jsonb),
    'recents', coalesce((
      select jsonb_agg(public.sticker_json(s) order by r.used_at desc) from (
        select * from public.sticker_recents where user_id = auth.uid() order by used_at desc limit 30) r
      join public.stickers s on s.id = r.sticker_id
      where public.can_see_sticker(s.id)), '[]'::jsonb),
    'limits', (select to_jsonb(l) - 'id' - 'updated_by' from public.chat_limits l),
    'can_manage_official', public.is_staff()
  )
  where public.is_active_user()
$$;

create function public.create_sticker_pack(p_name text, p_category public.sticker_category default 'USER') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require(public.is_active_user(), 'Entre de novo.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 1 and 40, 'O nome do pacote pode ter até 40 caracteres.');
  if coalesce(p_category, 'USER') = 'USER' then
    perform public.require((select count(*) from public.sticker_packs where owner_id = auth.uid() and removed_at is null) < 20,
      'Você pode ter até 20 pacotes.');
    insert into public.sticker_packs (owner_id, category, name, position)
    values (auth.uid(), 'USER', trim(p_name),
            coalesce((select max(position) + 1 from public.sticker_packs where owner_id = auth.uid()), 0))
    returning id into v_id;
  else
    perform public.require(public.is_staff(), 'Só a staff publica pacotes oficiais.');
    insert into public.sticker_packs (owner_id, category, name, position)
    values (null, p_category, trim(p_name),
            coalesce((select max(position) + 1 from public.sticker_packs where category = p_category), 0))
    returning id into v_id;
    insert into public.chat_moderation_log (actor_id, action, details)
    values (auth.uid(), 'STICKER_PACK_CREATE', jsonb_build_object('pack', v_id, 'name', trim(p_name), 'category', p_category));
  end if;
  return v_id;
end $$;

create function public.rename_sticker_pack(p_pack uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.can_manage_pack(p_pack), 'Pacote não encontrado.');
  perform public.require(length(trim(coalesce(p_name, ''))) between 1 and 40, 'O nome do pacote pode ter até 40 caracteres.');
  update public.sticker_packs set name = trim(p_name) where id = p_pack;
end $$;

-- Arquivos de figurinhas que ninguém mais usa (nem outra figurinha, nem mensagem). Voltam como "stickers:<caminho>".
create function public.orphan_sticker_files(p_paths text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct 'stickers:' || p), '{}') from unnest(p_paths) p
  where p is not null
    and not exists (select 1 from public.stickers s where s.removed_at is null and (s.image_path = p or s.audio_path = p))
    and not exists (select 1 from public.chat_messages m where m.kind = 'STICKER' and m.deleted_at is null
                    and (m.metadata->>'image' = p or m.metadata->>'audio' = p))
$$;

create function public.remove_sticker_pack(p_pack uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_paths text[]; v_cat public.sticker_category;
begin
  perform public.require(public.can_manage_pack(p_pack), 'Pacote não encontrado.');
  select category into v_cat from public.sticker_packs where id = p_pack;
  select array_agg(x) into v_paths from (
    select image_path as x from public.stickers where pack_id = p_pack and removed_at is null
    union select audio_path from public.stickers where pack_id = p_pack and removed_at is null) t;
  update public.stickers set removed_at = now() where pack_id = p_pack and removed_at is null;
  update public.sticker_packs set removed_at = now() where id = p_pack;
  if v_cat <> 'USER' then
    insert into public.chat_moderation_log (actor_id, action, details)
    values (auth.uid(), 'STICKER_PACK_REMOVE', jsonb_build_object('pack', p_pack));
  end if;
  return public.orphan_sticker_files(coalesce(v_paths, '{}'));
end $$;

create function public.move_sticker_pack(p_pack uuid, p_dir integer) returns void
language plpgsql security definer set search_path = public as $$
declare v public.sticker_packs; n public.sticker_packs;
begin
  perform public.require(public.can_manage_pack(p_pack), 'Pacote não encontrado.');
  select * into v from public.sticker_packs where id = p_pack;
  select * into n from public.sticker_packs p
   where p.removed_at is null and p.category = v.category and p.owner_id is not distinct from v.owner_id and p.id <> v.id
     and case when p_dir < 0 then (p.position, p.created_at) < (v.position, v.created_at)
              else (p.position, p.created_at) > (v.position, v.created_at) end
   order by case when p_dir < 0 then p.position end desc, case when p_dir >= 0 then p.position end asc
   limit 1;
  if found then
    update public.sticker_packs set position = case when id = v.id then n.position else v.position end where id in (v.id, n.id);
    if v.position = n.position then
      update public.sticker_packs set position = position + case when id = v.id then -sign(p_dir)::integer else 0 end where id = v.id;
    end if;
  end if;
end $$;

create function public.create_sticker(p_pack uuid, p_image text, p_audio text, p_meta jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_lim public.chat_limits; v_img public.chat_uploads; v_aud public.chat_uploads; v_s public.stickers;
  v_animated boolean; v_dur integer; v_adur integer; v_used bigint; v_count integer;
begin
  perform public.require(public.can_manage_pack(p_pack), 'Pacote não encontrado.');
  select * into v_lim from public.chat_limits;
  select * into v_img from public.chat_uploads where bucket = 'stickers' and path = p_image and owner_id = auth.uid();
  perform public.require(found and v_img.family in ('image', 'gif', 'video'), 'A imagem da figurinha não chegou ao servidor.');
  perform public.require(v_img.mime in ('image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'),
    'Use PNG, WebP, GIF ou MP4.');
  if p_audio is not null then
    select * into v_aud from public.chat_uploads where bucket = 'stickers' and path = p_audio and owner_id = auth.uid();
    perform public.require(found and v_aud.family = 'audio', 'O áudio da figurinha não chegou ao servidor.');
  end if;
  v_animated := v_img.family in ('gif', 'video') or (v_img.mime = 'image/webp' and coalesce((p_meta->>'animated')::boolean, false));
  v_dur := public.meta_int(p_meta, 'duration_ms', 0, 600000)::integer;
  v_adur := public.meta_int(p_meta, 'audio_ms', 0, 600000)::integer;
  perform public.require(coalesce(v_dur, 0) <= v_lim.sticker_max_seconds * 1000 and coalesce(v_adur, 0) <= v_lim.sticker_max_seconds * 1000,
    format('Animação e áudio podem ter até %s segundos.', v_lim.sticker_max_seconds));
  perform public.require(coalesce(public.meta_int(p_meta, 'width', 1, 100000), v_lim.sticker_side) <= v_lim.sticker_side
                         and coalesce(public.meta_int(p_meta, 'height', 1, 100000), v_lim.sticker_side) <= v_lim.sticker_side,
    format('A figurinha pode ter até %s×%s px.', v_lim.sticker_side, v_lim.sticker_side));
  select count(*), coalesce(sum(image_size + audio_size), 0) into v_count, v_used
    from public.stickers where pack_id = p_pack and removed_at is null;
  perform public.require(v_count < v_lim.pack_max_stickers, format('Um pacote pode ter até %s figurinhas.', v_lim.pack_max_stickers));
  perform public.require(v_used + v_img.size + coalesce(v_aud.size, 0) <= v_lim.pack_max_mb::bigint * 1048576,
    format('O pacote passaria de %s MB. Crie outro pacote.', v_lim.pack_max_mb));

  insert into public.stickers (pack_id, owner_id, image_path, image_mime, image_size, animated, audio_path, audio_mime, audio_size,
                               width, height, duration_ms, audio_ms, emojis, position)
  values (p_pack, auth.uid(), v_img.path, v_img.mime, v_img.size, v_animated, v_aud.path, v_aud.mime, coalesce(v_aud.size, 0),
          coalesce(public.meta_int(p_meta, 'width', 1, 1024)::integer, v_lim.sticker_side),
          coalesce(public.meta_int(p_meta, 'height', 1, 1024)::integer, v_lim.sticker_side),
          case when v_animated then v_dur end, case when v_aud.path is not null then v_adur end,
          nullif(left(trim(coalesce(p_meta->>'emojis', '')), 16), ''),
          coalesce((select max(position) + 1 from public.stickers where pack_id = p_pack), 0))
  returning * into v_s;
  if (select category from public.sticker_packs where id = p_pack) <> 'USER' then
    insert into public.chat_moderation_log (actor_id, action, details)
    values (auth.uid(), 'STICKER_ADD', jsonb_build_object('pack', p_pack, 'sticker', v_s.id));
  end if;
  return public.sticker_json(v_s);
end $$;

create function public.remove_sticker(p_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v public.stickers;
begin
  select * into v from public.stickers where id = p_id and removed_at is null;
  perform public.require(found and public.can_manage_pack(v.pack_id), 'Figurinha não encontrada.');
  update public.stickers set removed_at = now() where id = p_id;
  if (select category from public.sticker_packs where id = v.pack_id) <> 'USER' then
    insert into public.chat_moderation_log (actor_id, action, details)
    values (auth.uid(), 'STICKER_REMOVE', jsonb_build_object('pack', v.pack_id, 'sticker', p_id));
  end if;
  return public.orphan_sticker_files(array[v.image_path, v.audio_path]);
end $$;

create function public.move_sticker(p_id uuid, p_dir integer) returns void
language plpgsql security definer set search_path = public as $$
declare v public.stickers; n public.stickers;
begin
  select * into v from public.stickers where id = p_id and removed_at is null;
  perform public.require(found and public.can_manage_pack(v.pack_id), 'Figurinha não encontrada.');
  select * into n from public.stickers s
   where s.pack_id = v.pack_id and s.removed_at is null and s.id <> v.id
     and case when p_dir < 0 then (s.position, s.created_at) < (v.position, v.created_at)
              else (s.position, s.created_at) > (v.position, v.created_at) end
   order by case when p_dir < 0 then s.position end desc, case when p_dir >= 0 then s.position end asc
   limit 1;
  if found then
    if n.position = v.position then
      update public.stickers set position = position + sign(p_dir)::integer where id = v.id;
    else
      update public.stickers set position = case when id = v.id then n.position else v.position end where id in (v.id, n.id);
    end if;
  end if;
end $$;

-- Guardar uma figurinha (recebida ou oficial) num pacote meu. Os arquivos são compartilhados.
create function public.save_sticker(p_id uuid, p_pack uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.stickers; v_new public.stickers; v_lim public.chat_limits; v_used bigint; v_count integer;
begin
  perform public.require(public.can_see_sticker(p_id), 'Figurinha não encontrada.');
  perform public.require(public.can_manage_pack(p_pack), 'Pacote não encontrado.');
  select * into v from public.stickers where id = p_id;
  select * into v_lim from public.chat_limits;
  perform public.require(not exists (select 1 from public.stickers where pack_id = p_pack and removed_at is null and image_path = v.image_path
                                     and audio_path is not distinct from v.audio_path), 'Essa figurinha já está no pacote.');
  select count(*), coalesce(sum(image_size + audio_size), 0) into v_count, v_used
    from public.stickers where pack_id = p_pack and removed_at is null;
  perform public.require(v_count < v_lim.pack_max_stickers, format('Um pacote pode ter até %s figurinhas.', v_lim.pack_max_stickers));
  perform public.require(v_used + v.image_size + v.audio_size <= v_lim.pack_max_mb::bigint * 1048576,
    format('O pacote passaria de %s MB. Crie outro pacote.', v_lim.pack_max_mb));
  insert into public.stickers (pack_id, owner_id, image_path, image_mime, image_size, animated, audio_path, audio_mime, audio_size,
                               width, height, duration_ms, audio_ms, emojis, version, position)
  values (p_pack, auth.uid(), v.image_path, v.image_mime, v.image_size, v.animated, v.audio_path, v.audio_mime, v.audio_size,
          v.width, v.height, v.duration_ms, v.audio_ms, v.emojis, v.version,
          coalesce((select max(position) + 1 from public.stickers where pack_id = p_pack), 0))
  returning * into v_new;
  return public.sticker_json(v_new);
end $$;

create function public.toggle_sticker_favorite(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.can_see_sticker(p_id), 'Figurinha não encontrada.');
  delete from public.sticker_favorites where user_id = auth.uid() and sticker_id = p_id;
  if found then
    return false;
  end if;
  perform public.require((select count(*) from public.sticker_favorites where user_id = auth.uid()) < 200, 'Você pode ter até 200 favoritas.');
  insert into public.sticker_favorites (user_id, sticker_id) values (auth.uid(), p_id);
  return true;
end $$;

create function public.send_sticker(p_conv uuid, p_client_id uuid, p_sticker uuid, p_reply_to uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages; v public.stickers;
begin
  if p_client_id is not null then
    select * into v_msg from public.chat_messages where sender_id = auth.uid() and client_id = p_client_id;
    if found then
      return public.message_json(v_msg);
    end if;
  end if;
  perform public.require(public.can_see_sticker(p_sticker), 'Figurinha não encontrada.');
  select * into v from public.stickers where id = p_sticker;
  -- A mensagem guarda uma cópia dos dados: se o pacote sair, a figurinha enviada continua.
  v_msg := public.post_message(p_conv, p_client_id, 'STICKER', null, p_reply_to, jsonb_strip_nulls(jsonb_build_object(
    'sticker_id', v.id, 'image', v.image_path, 'image_mime', v.image_mime, 'animated', v.animated,
    'audio', v.audio_path, 'audio_mime', v.audio_mime, 'has_audio', v.audio_path is not null,
    'width', v.width, 'height', v.height, 'duration_ms', v.duration_ms, 'audio_ms', v.audio_ms, 'version', v.version)), false);
  insert into public.sticker_recents (user_id, sticker_id, used_at) values (auth.uid(), p_sticker, now())
  on conflict (user_id, sticker_id) do update set used_at = excluded.used_at;
  delete from public.sticker_recents where user_id = auth.uid() and sticker_id in (
    select sticker_id from public.sticker_recents where user_id = auth.uid() order by used_at desc offset 40);
  return public.message_json(v_msg);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Encaminhar: mídias e figurinhas também (a 0009 só deixava texto chegar ao destino)
-- ---------------------------------------------------------------------------
-- post_message já aceita qualquer tipo; forward_message copia os metadados como estão, e a
-- leitura do arquivo passa a valer na conversa de destino (a regra olha as mensagens).

-- Quais destes arquivos ("chat:..." / "stickers:...") podem sair do Storage agora: nenhuma
-- mensagem ou figurinha usa, e são meus ou já têm mais de 1 hora (não apaga o envio de alguém
-- que está no meio). O servidor do app só remove o que esta função devolve.
create function public.unused_files(p_paths text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from unnest(p_paths) x
  cross join lateral (select split_part(x, ':', 1) as b, substr(x, strpos(x, ':') + 1) as p) f
  where public.is_active_user() and f.b in ('chat', 'stickers') and f.p <> ''
    and (split_part(f.p, '/', 1) = auth.uid()::text
         or not exists (select 1 from public.chat_uploads u where u.bucket = f.b and u.path = f.p and u.created_at > now() - interval '1 hour'))
    and case when f.b = 'chat'
             then not exists (select 1 from public.chat_messages m where m.metadata->'files' ? f.p and m.deleted_at is null)
             else not exists (select 1 from public.stickers s where s.removed_at is null and (s.image_path = f.p or s.audio_path = f.p))
                  and not exists (select 1 from public.chat_messages m where m.kind = 'STICKER' and m.deleted_at is null
                                  and (m.metadata->>'image' = f.p or m.metadata->>'audio' = f.p)) end
$$;

-- ---------------------------------------------------------------------------
-- 6. Limpeza (cron diário): mídia do chat vence depois de N dias; uploads abandonados saem
-- ---------------------------------------------------------------------------
create function public.purge_chat_media(p_days integer default null) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_days integer; v_ids uuid[]; v_paths text[]; v_orphans text[];
begin
  select coalesce(p_days, media_retention_days) into v_days from public.chat_limits;
  select array_agg(id) into v_ids from (
    select id from public.chat_messages
    where kind in ('IMAGE', 'VIDEO', 'FILE', 'VOICE', 'GIF') and deleted_at is null
      and created_at < now() - make_interval(days => v_days)
      and jsonb_array_length(coalesce(metadata->'files', '[]'::jsonb)) > 0
    limit 2000) t;
  if v_ids is not null then
    select array_agg(distinct f) into v_paths
      from public.chat_messages m, jsonb_array_elements_text(m.metadata->'files') f
     where m.id = any(v_ids)
       and not exists (select 1 from public.chat_messages o where o.metadata->'files' ? f and o.deleted_at is null
                       and not (o.id = any(v_ids)));
    update public.chat_messages set metadata = metadata || jsonb_build_object('expired', true, 'files', '[]'::jsonb)
     where id = any(v_ids);
    delete from public.chat_uploads where bucket = 'chat' and path = any(coalesce(v_paths, '{}'));
  end if;
  -- Uploads de mais de 1 dia que não viraram mensagem nem figurinha.
  with gone as (
    delete from public.chat_uploads u
     where u.created_at < now() - interval '1 day'
       and case when u.bucket = 'chat'
                then not exists (select 1 from public.chat_messages m where m.metadata->'files' ? u.path)
                else not exists (select 1 from public.stickers s where s.image_path = u.path or s.audio_path = u.path)
                     and not exists (select 1 from public.chat_messages m where m.kind = 'STICKER'
                                     and (m.metadata->>'image' = u.path or m.metadata->>'audio' = u.path)) end
    returning u.bucket || ':' || u.path as p)
  select array_agg(p) into v_orphans from gone;
  return coalesce((select array_agg('chat:' || p) from unnest(v_paths) p), '{}') || coalesce(v_orphans, '{}');
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.purge_old_cycles() from authenticated;
revoke execute on function public.purge_old_posts(integer, integer) from authenticated;
revoke execute on function public.purge_expired_stories() from authenticated;
revoke execute on function public.public_availability(public.users) from authenticated;
revoke execute on function public.notify(uuid, uuid, public.notification_type, uuid, text) from authenticated;
revoke execute on function public.trg_notify() from authenticated;
revoke execute on function public.trg_join_family() from authenticated;
revoke execute on function public.post_message(uuid, uuid, public.message_kind, text, uuid, jsonb, boolean) from authenticated;
revoke execute on function public.visible_messages(uuid) from authenticated;
revoke execute on function public.register_upload(text, text, uuid, text) from authenticated;
revoke execute on function public.purge_chat_media(integer) from authenticated;
grant execute on function public.purge_old_posts(integer, integer) to service_role;
grant execute on function public.purge_expired_stories() to service_role;
grant execute on function public.register_upload(text, text, uuid, text) to service_role;
grant execute on function public.purge_chat_media(integer) to service_role;
