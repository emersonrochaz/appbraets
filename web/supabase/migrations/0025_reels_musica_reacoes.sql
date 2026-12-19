-- =============================================================================
-- Bræts Social: músicas, reels, reações a stories e fotos marcadas
-- -----------------------------------------------------------------------------
-- 1. Música (trecho da prévia oficial de 30 s do catálogo público do iTunes) em
--    stories e reels. O app guarda só os dados da faixa e o link da prévia; o áudio
--    não fica no nosso Storage.
-- 2. Reels: publicação com um vídeo em pé (até 60 s, 50 MB) no bucket privado `reels`;
--    a capa fica no bucket `posts`. Entram no Feed, na tela /social/reels e na aba
--    Reels do perfil. Seguem a mesma limpeza das publicações (cron diário).
-- 3. Reações e respostas aos stories: emoji rápido ou texto; vira uma mensagem
--    STORY_REPLY na conversa particular com o dono (quando a pessoa aceita mensagens),
--    e o emoji aparece na lista "Quem viu".
-- 4. Fotos marcadas: aba Marcações no perfil; quem foi marcado pode tirar a marcação.
--
-- Um arquivo só: o valor novo do enum (STORY_REPLY) só é comparado como texto.
-- =============================================================================

alter type public.message_kind add value if not exists 'STORY_REPLY';

-- ---------------------------------------------------------------------------
-- 1. Música
-- ---------------------------------------------------------------------------
-- {track_id, title, artist, cover, preview, url, start}: links só do iTunes/Apple Music.
create function public.valid_music(m jsonb) returns boolean
language sql immutable as $$
  select m is null or (
    jsonb_typeof(m) = 'object'
    and coalesce(m->>'track_id', '') ~ '^[0-9]{1,20}$'
    and length(trim(coalesce(m->>'title', ''))) between 1 and 200
    and length(coalesce(m->>'artist', '')) <= 200
    and coalesce(m->>'preview', '') ~ '^https://[a-z0-9.-]+\.(apple\.com|mzstatic\.com)/[^\s"<>]+$'
    and (m->>'cover' is null or m->>'cover' ~ '^https://[a-z0-9.-]+\.(apple\.com|mzstatic\.com)/[^\s"<>]+$')
    and (m->>'url' is null or m->>'url' ~ '^https://[a-z0-9.-]+\.apple\.com/[^\s"<>]+$')
    and length(coalesce(m->>'preview', '') || coalesce(m->>'cover', '') || coalesce(m->>'url', '')) <= 1500
    and jsonb_typeof(coalesce(m->'start', '0'::jsonb)) = 'number'
    and coalesce((m->>'start')::numeric, 0) between 0 and 29
  )
$$;

-- Guarda só os campos conhecidos (nada de dados extras vindos da tela).
create function public.clean_music(m jsonb) returns jsonb
language sql immutable as $$
  select case when m is null or jsonb_typeof(m) = 'null' then null else jsonb_strip_nulls(jsonb_build_object(
    'track_id', m->>'track_id', 'title', left(trim(m->>'title'), 200), 'artist', left(m->>'artist', 200),
    'cover', m->>'cover', 'preview', m->>'preview', 'url', m->>'url',
    'start', round(coalesce((m->>'start')::numeric, 0), 1)
  )) end
$$;

alter table public.stories add column music jsonb check (public.valid_music(music));
alter table public.posts add column music jsonb check (public.valid_music(music));

-- ---------------------------------------------------------------------------
-- 2. Reels
-- ---------------------------------------------------------------------------
alter table public.posts
  add column kind text not null default 'POST' check (kind in ('POST', 'REEL')),
  add column video_muted boolean not null default false;
alter table public.post_media
  add column media_type text not null default 'IMAGE' check (media_type in ('IMAGE', 'VIDEO')),
  add column poster_path text,
  add column duration numeric(5, 1);
create index posts_reels_idx on public.posts (created_at desc) where kind = 'REEL';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reels', 'reels', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create policy reels_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reels' and public.is_active_user() and (storage.foldername(name))[1] = auth.uid()::text);
create policy reels_delete on storage.objects for delete to authenticated
  using (bucket_id = 'reels' and (storage.foldername(name))[1] = auth.uid()::text);
-- Assistir = poder ver a publicação (a pasta do meio é o id dela), como nas fotos.
create policy reels_select on storage.objects for select to authenticated
  using (bucket_id = 'reels' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or case when (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
            then public.can_view_post(((storage.foldername(name))[2])::uuid) else false end
  ));

-- Publicação de fotos: agora também aceita música (opcional).
drop function public.create_post(uuid, text, public.post_visibility, jsonb, uuid[]);
create function public.create_post(p_id uuid, p_caption text, p_visibility public.post_visibility, p_media jsonb, p_tags uuid[],
                                   p_music jsonb default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_pos integer := 0; v_prefix text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_id is not null, 'Publicação inválida.');
  perform public.require(length(coalesce(p_caption, '')) <= 1000, 'A legenda pode ter até 1000 caracteres.');
  perform public.require(jsonb_typeof(p_media) = 'array' and jsonb_array_length(p_media) between 1 and 10,
    'Escolha de 1 a 10 fotos.');
  perform public.require(coalesce(array_length(p_tags, 1), 0) <= 20, 'Marque até 20 pessoas.');
  perform public.require(public.valid_music(p_music), 'Música inválida.');
  perform public.require((select count(*) from public.posts where author_id = auth.uid() and created_at > now() - interval '24 hours') < 20,
    'Você já publicou bastante hoje. Tente de novo amanhã.');

  insert into public.posts (id, author_id, caption, visibility, music)
  values (p_id, auth.uid(), nullif(trim(coalesce(p_caption, '')), ''), coalesce(p_visibility, 'ALL'), public.clean_music(p_music));

  v_prefix := auth.uid()::text || '/' || p_id::text || '/';
  for v_item in select * from jsonb_array_elements(p_media) loop
    perform public.require(left(v_item->>'path', length(v_prefix)) = v_prefix, 'Foto inválida.');
    insert into public.post_media (post_id, storage_path, position, width, height)
    values (p_id, v_item->>'path', v_pos, nullif(v_item->>'width', '')::integer, nullif(v_item->>'height', '')::integer);
    v_pos := v_pos + 1;
  end loop;

  insert into public.post_tags (post_id, user_id)
  select p_id, u.id from public.users u
   where u.id = any (coalesce(p_tags, '{}')) and u.is_active and u.id <> auth.uid() and not public.blocked_with(u.id);
  return p_id;
exception when unique_violation then
  raise exception 'Essa publicação já foi enviada.' using errcode = 'P0001';
end $$;

-- Reel: um vídeo (bucket reels) + capa (bucket posts), legenda, marcações, música.
create function public.create_reel(p_id uuid, p_caption text, p_visibility public.post_visibility, p_video jsonb, p_tags uuid[],
                                   p_music jsonb default null, p_video_muted boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_prefix text;
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(p_id is not null, 'Reel inválido.');
  perform public.require(length(coalesce(p_caption, '')) <= 1000, 'A legenda pode ter até 1000 caracteres.');
  perform public.require(coalesce(array_length(p_tags, 1), 0) <= 20, 'Marque até 20 pessoas.');
  perform public.require(public.valid_music(p_music), 'Música inválida.');
  perform public.require(jsonb_typeof(p_video) = 'object', 'Escolha um vídeo.');
  v_prefix := auth.uid()::text || '/' || p_id::text || '/';
  perform public.require(left(coalesce(p_video->>'path', ''), length(v_prefix)) = v_prefix
                         and coalesce(p_video->>'path', '') ~ '\.(mp4|mov|webm)$', 'Vídeo inválido.');
  perform public.require(p_video->>'poster' is null or left(p_video->>'poster', length(v_prefix)) = v_prefix, 'Capa inválida.');
  perform public.require(jsonb_typeof(p_video->'duration') = 'number' and (p_video->>'duration')::numeric between 0.5 and 61,
    'O reel pode ter até 60 segundos.');
  perform public.require((select count(*) from public.posts where author_id = auth.uid() and kind = 'REEL'
                          and created_at > now() - interval '24 hours') < 10,
    'Você já postou 10 reels hoje. Tente de novo amanhã.');
  perform public.require((select count(*) from public.posts where author_id = auth.uid() and created_at > now() - interval '24 hours') < 20,
    'Você já publicou bastante hoje. Tente de novo amanhã.');

  insert into public.posts (id, author_id, caption, visibility, kind, music, video_muted)
  values (p_id, auth.uid(), nullif(trim(coalesce(p_caption, '')), ''), coalesce(p_visibility, 'ALL'), 'REEL',
          public.clean_music(p_music), coalesce(p_video_muted, false) and p_music is not null);
  insert into public.post_media (post_id, storage_path, position, width, height, media_type, poster_path, duration)
  values (p_id, p_video->>'path', 0, nullif(p_video->>'width', '')::integer, nullif(p_video->>'height', '')::integer,
          'VIDEO', p_video->>'poster', round((p_video->>'duration')::numeric, 1));

  insert into public.post_tags (post_id, user_id)
  select p_id, u.id from public.users u
   where u.id = any (coalesce(p_tags, '{}')) and u.is_active and u.id <> auth.uid() and not public.blocked_with(u.id);
  return p_id;
exception when unique_violation then
  raise exception 'Esse reel já foi enviado.' using errcode = 'P0001';
end $$;

-- Arquivos de uma publicação, com o bucket na frente quando não é o `posts`:
-- "foto.webp" (posts) ou "reels:video.mp4". Quem apaga usa a lista para limpar o Storage.
create function public.post_files(p_posts uuid[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(f), '{}') from (
    select case when m.media_type = 'VIDEO' then 'reels:' || m.storage_path else m.storage_path end as f
    from public.post_media m where m.post_id = any (p_posts)
    union all
    select m.poster_path from public.post_media m where m.post_id = any (p_posts) and m.poster_path is not null
  ) x
$$;

create or replace function public.delete_post(p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_paths text[];
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  select public.post_files(array[p.id]) into v_paths from public.posts p where p.id = p_post and p.author_id = auth.uid();
  delete from public.posts where id = p_post and author_id = auth.uid();
  perform public.require(found, 'Publicação não encontrada.');
  return coalesce(v_paths, '{}');
end $$;

create or replace function public.purge_old_posts(p_keep integer default 30, p_days integer default 30) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_paths text[];
begin
  select array_agg(id) into v_ids from (
    select p.id, row_number() over (partition by p.author_id order by p.created_at desc) as rn, p.created_at, p.pinned_at
    from public.posts p
  ) x
  where x.rn > p_keep and x.pinned_at is null and x.created_at < now() - make_interval(days => p_days);
  if v_ids is null then
    return '{}';
  end if;
  v_paths := public.post_files(v_ids);
  delete from public.posts where id = any (v_ids);
  -- Artes do próprio app (caminho começando com "/") não estão no Storage.
  return array(select f from unnest(v_paths) f where f not like '/%');
end $$;

-- Publicação montada para a tela: agora com tipo, música e dados do vídeo.
create or replace function public.post_json(p public.posts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'caption', p.caption, 'visibility', p.visibility, 'created_at', p.created_at,
    'edited_at', p.edited_at, 'pinned', p.pinned_at is not null,
    'kind', p.kind, 'music', p.music, 'video_muted', p.video_muted,
    'author', jsonb_build_object('id', a.id, 'username', a.username, 'nickname', a.nickname,
                                 'avatar_url', a.avatar_url, 'role', a.role),
    'media', coalesce((select jsonb_agg(jsonb_build_object('path', m.storage_path, 'width', m.width, 'height', m.height,
                                                           'type', m.media_type, 'poster', m.poster_path, 'duration', m.duration)
                                        order by m.position)
                       from public.post_media m where m.post_id = p.id), '[]'::jsonb),
    'likes', (select count(*) from public.post_likes l join public.users lu on lu.id = l.user_id and lu.is_active where l.post_id = p.id),
    'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'comments', (select count(*) from public.post_comments c join public.users cu on cu.id = c.author_id and cu.is_active where c.post_id = p.id),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('username', tu.username, 'nickname', tu.nickname) order by tu.nickname)
                      from public.post_tags t join public.users tu on tu.id = t.user_id and tu.is_active where t.post_id = p.id), '[]'::jsonb),
    'tagged_me', exists (select 1 from public.post_tags t where t.post_id = p.id and t.user_id = auth.uid())
  )
  from public.users a where a.id = p.author_id
$$;

-- Tela de reels (rolagem em pé): todos os reels que posso ver, ou só os de uma pessoa.
create function public.reels_feed(p_author uuid default null, p_before timestamptz default null, p_limit integer default 8)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where p.kind = 'REEL'
      and (p_author is null or p.author_id = p_author)
      and public.can_view_profile(p.author_id)
      and public.sees(p.author_id, p.visibility)
      and (p_before is null or p.created_at < p_before)
    order by p.created_at desc
    limit least(coalesce(p_limit, 8), 20)
  ) x
$$;

-- Abas do perfil: Reels (só os reels da pessoa) e Marcações (publicações em que ela foi marcada).
create function public.profile_reels(p_user uuid, p_before timestamptz default null, p_limit integer default 30)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at
    from public.posts p
    join public.users a on a.id = p.author_id and a.is_active
    where public.can_view_profile(p_user) and p.author_id = p_user and p.kind = 'REEL'
      and (p_before is null or p.created_at < p_before)
      and public.sees(p.author_id, p.visibility)
    order by p.created_at desc
    limit least(coalesce(p_limit, 30), 60)
  ) x
$$;

create function public.profile_tagged(p_user uuid, p_before timestamptz default null, p_limit integer default 30)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.post_json(x.post) order by x.created_at desc), '[]'::jsonb)
  from (
    select p as post, p.created_at
    from public.post_tags t
    join public.posts p on p.id = t.post_id
    join public.users a on a.id = p.author_id and a.is_active
    where t.user_id = p_user and public.can_view_profile(p_user)
      and public.can_view_profile(p.author_id) and public.sees(p.author_id, p.visibility)
      and (p_before is null or p.created_at < p_before)
    order by p.created_at desc
    limit least(coalesce(p_limit, 30), 60)
  ) x
$$;

-- Quem foi marcado pode sair da publicação.
create function public.remove_my_tag(p_post uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.post_tags where post_id = p_post and user_id = auth.uid();
  perform public.require(found, 'Você não está marcado nesta publicação.');
  delete from public.notifications where user_id = auth.uid() and post_id = p_post and type::text = 'POST_TAG';
end $$;

-- ---------------------------------------------------------------------------
-- 3. Stories com música e reações
-- ---------------------------------------------------------------------------
drop function public.create_story(uuid, text, integer, integer, text, public.post_visibility);
create function public.create_story(p_id uuid, p_path text, p_width integer, p_height integer,
                                    p_caption text, p_visibility public.post_visibility, p_music jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(left(p_path, 37) = auth.uid()::text || '/', 'Foto inválida.');
  perform public.require(length(coalesce(p_caption, '')) <= 200, 'O texto pode ter até 200 caracteres.');
  perform public.require(coalesce(p_visibility, 'ALL') in ('ALL', 'FRIENDS'), 'Escolha todos ou só amigos.');
  perform public.require(public.valid_music(p_music), 'Música inválida.');
  perform public.require((select count(*) from public.stories where author_id = auth.uid() and created_at > now() - interval '24 hours') < 30,
    'Você já postou muitos stories hoje.');
  insert into public.stories (id, author_id, storage_path, width, height, caption, visibility, music)
  values (p_id, auth.uid(), p_path, p_width, p_height, nullif(trim(coalesce(p_caption, '')), ''), coalesce(p_visibility, 'ALL'),
          public.clean_music(p_music));
  return p_id;
end $$;

create table public.story_reactions (
  story_id uuid not null references public.stories (id) on delete cascade,
  user_id uuid not null references public.users (id),
  emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '👏')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_reactions enable row level security;
revoke all on public.story_reactions from anon, authenticated;

drop function public.user_stories(uuid);
create function public.user_stories(p_user uuid)
returns table (id uuid, storage_path text, width integer, height integer, caption text, created_at timestamptz,
               expires_at timestamptz, seen boolean, views integer, music jsonb, my_reaction text, reactions integer)
language sql stable security definer set search_path = public as $$
  select s.id, s.storage_path, s.width, s.height, s.caption, s.created_at, s.expires_at,
         exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()),
         case when s.author_id = auth.uid() then (select count(*)::integer from public.story_views v where v.story_id = s.id) end,
         s.music,
         (select r.emoji from public.story_reactions r where r.story_id = s.id and r.user_id = auth.uid()),
         case when s.author_id = auth.uid() then (select count(*)::integer from public.story_reactions r where r.story_id = s.id) end
  from public.stories s
  where s.author_id = p_user and s.expires_at > now()
    and public.can_view_profile(p_user) and public.sees(p_user, s.visibility)
  order by s.created_at
$$;

-- Quem viu (só o autor), com a reação de cada um; quem reagiu sem ter "visto" também entra.
drop function public.story_viewers(uuid);
create function public.story_viewers(p_story uuid)
returns table (id uuid, username varchar, nickname varchar, avatar_url text, role public.user_role, viewed_at timestamptz, reaction text)
language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.nickname, u.avatar_url, u.role, coalesce(v.viewed_at, r.created_at), r.emoji
  from public.stories s
  join public.users u on u.is_active
  left join public.story_views v on v.story_id = s.id and v.viewer_id = u.id
  left join public.story_reactions r on r.story_id = s.id and r.user_id = u.id
  where s.id = p_story and s.author_id = auth.uid() and (v.viewer_id is not null or r.user_id is not null)
  order by (r.emoji is not null) desc, coalesce(v.viewed_at, r.created_at) desc
$$;

-- Reagir (emoji) e/ou responder (texto) a um story. Devolve a conversa quando a mensagem foi
-- para o chat; null quando a pessoa não recebe mensagens (a reação fica registrada mesmo assim).
create function public.react_story(p_story uuid, p_emoji text default null, p_text text default null, p_client_id uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_s public.stories; v_conv uuid; v_text text := nullif(trim(coalesce(p_text, '')), '');
begin
  perform public.require(public.is_active_user(), 'Perfil não encontrado.');
  perform public.require(public.can_view_story(p_story), 'Esse story não está mais disponível.');
  select * into v_s from public.stories where id = p_story;
  perform public.require(v_s.author_id <> auth.uid(), 'Esse story é seu.');
  perform public.require(p_emoji is not null or v_text is not null, 'Escolha uma reação ou escreva uma resposta.');
  perform public.require(p_emoji is null or p_emoji in ('❤️', '😂', '😮', '😢', '🔥', '👏'), 'Reação inválida.');
  perform public.require(length(coalesce(v_text, '')) <= 1000, 'A resposta pode ter até 1000 caracteres.');
  -- Proteção contra spam: até 30 reações/respostas por minuto.
  perform public.require((select count(*) from public.story_reactions where user_id = auth.uid()
                          and created_at > now() - interval '1 minute') < 30,
    'Calma! Espere um pouco para reagir de novo.');

  if p_emoji is not null then
    insert into public.story_reactions (story_id, user_id, emoji) values (p_story, auth.uid(), p_emoji)
    on conflict (story_id, user_id) do update set emoji = excluded.emoji, created_at = now();
    insert into public.story_views (story_id, viewer_id) values (p_story, auth.uid()) on conflict do nothing;
  end if;

  v_conv := public.get_or_create_direct(v_s.author_id);
  if v_conv is null or not public.can_message(v_s.author_id) then
    perform public.require(v_text is null, 'Essa pessoa só recebe mensagens de amigos.');
    return null;
  end if;
  perform public.post_message(v_conv, p_client_id, 'STORY_REPLY', coalesce(v_text, p_emoji), null,
    jsonb_strip_nulls(jsonb_build_object(
      'story_id', v_s.id, 'owner_id', v_s.author_id, 'path', v_s.storage_path,
      'expires_at', v_s.expires_at, 'emoji', case when v_text is null then p_emoji end,
      'owner_nickname', (select nickname from public.users where id = v_s.author_id))),
    false);
  return v_conv;
end $$;

-- Prévia na lista de conversas.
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
    when m.kind::text = 'STORY_REPLY' then case
      when m.metadata->>'emoji' is not null then 'Reagiu ao story: ' || (m.metadata->>'emoji')
      else 'Respondeu ao story: ' || left(coalesce(m.content, ''), 100) end
    else coalesce(m.content, '')
  end
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.valid_music(jsonb) from anon, public;
revoke execute on function public.clean_music(jsonb) from anon, public;
revoke execute on function public.post_files(uuid[]) from anon, public, authenticated;
revoke execute on function public.purge_old_posts(integer, integer) from anon, public, authenticated;
grant execute on function public.purge_old_posts(integer, integer) to service_role;
revoke execute on function public.create_post(uuid, text, public.post_visibility, jsonb, uuid[], jsonb) from anon, public;
grant execute on function public.create_post(uuid, text, public.post_visibility, jsonb, uuid[], jsonb) to authenticated;
revoke execute on function public.create_reel(uuid, text, public.post_visibility, jsonb, uuid[], jsonb, boolean) from anon, public;
grant execute on function public.create_reel(uuid, text, public.post_visibility, jsonb, uuid[], jsonb, boolean) to authenticated;
revoke execute on function public.reels_feed(uuid, timestamptz, integer) from anon, public;
grant execute on function public.reels_feed(uuid, timestamptz, integer) to authenticated;
revoke execute on function public.profile_reels(uuid, timestamptz, integer) from anon, public;
grant execute on function public.profile_reels(uuid, timestamptz, integer) to authenticated;
revoke execute on function public.profile_tagged(uuid, timestamptz, integer) from anon, public;
grant execute on function public.profile_tagged(uuid, timestamptz, integer) to authenticated;
revoke execute on function public.remove_my_tag(uuid) from anon, public;
grant execute on function public.remove_my_tag(uuid) to authenticated;
revoke execute on function public.create_story(uuid, text, integer, integer, text, public.post_visibility, jsonb) from anon, public;
grant execute on function public.create_story(uuid, text, integer, integer, text, public.post_visibility, jsonb) to authenticated;
revoke execute on function public.user_stories(uuid) from anon, public;
grant execute on function public.user_stories(uuid) to authenticated;
revoke execute on function public.story_viewers(uuid) from anon, public;
grant execute on function public.story_viewers(uuid) to authenticated;
revoke execute on function public.react_story(uuid, text, text, uuid) from anon, public;
grant execute on function public.react_story(uuid, text, text, uuid) to authenticated;
