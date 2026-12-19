-- 0012: álbum "Oficiais Bræts" (126 figurinhas em 6 pacotes), rótulo nas figurinhas para busca
-- e leitores de tela, e painel da figurinha no chat (salvar / favoritar ao tocar).
-- As imagens das oficiais vêm junto com o app em web/public/figurinhas/oficiais: o caminho
-- começa com "/" e o app usa direto, sem link assinado e sem ocupar o Storage.
-- Pode rodar mais de uma vez: os ids são fixos e nada é duplicado.

alter table public.stickers add column if not exists label varchar(40);

create or replace function public.sticker_json(s public.stickers) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'pack_id', s.pack_id, 'image', s.image_path, 'image_mime', s.image_mime, 'animated', s.animated,
    'audio', s.audio_path, 'audio_mime', s.audio_mime, 'has_audio', s.audio_path is not null,
    'width', s.width, 'height', s.height, 'duration_ms', s.duration_ms, 'audio_ms', s.audio_ms,
    'emojis', s.emojis, 'label', s.label, 'version', s.version, 'mine', s.owner_id = auth.uid(), 'position', s.position)
$$;

-- A mensagem passa a levar o rótulo (aparece na resposta e para leitores de tela).
create or replace function public.send_sticker(p_conv uuid, p_client_id uuid, p_sticker uuid, p_reply_to uuid default null) returns jsonb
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
  v_msg := public.post_message(p_conv, p_client_id, 'STICKER', null, p_reply_to, jsonb_strip_nulls(jsonb_build_object(
    'sticker_id', v.id, 'image', v.image_path, 'image_mime', v.image_mime, 'animated', v.animated,
    'audio', v.audio_path, 'audio_mime', v.audio_mime, 'has_audio', v.audio_path is not null,
    'width', v.width, 'height', v.height, 'duration_ms', v.duration_ms, 'audio_ms', v.audio_ms, 'version', v.version,
    'label', v.label)), false);
  insert into public.sticker_recents (user_id, sticker_id, used_at) values (auth.uid(), p_sticker, now())
  on conflict (user_id, sticker_id) do update set used_at = excluded.used_at;
  delete from public.sticker_recents where user_id = auth.uid() and sticker_id in (
    select sticker_id from public.sticker_recents where user_id = auth.uid() order by used_at desc offset 40);
  return public.message_json(v_msg);
end $$;

-- Salvar uma figurinha num pacote meu: agora leva o rótulo junto.
create or replace function public.save_sticker(p_id uuid, p_pack uuid) returns jsonb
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
                               width, height, duration_ms, audio_ms, emojis, label, version, position)
  values (p_pack, auth.uid(), v.image_path, v.image_mime, v.image_size, v.animated, v.audio_path, v.audio_mime, v.audio_size,
          v.width, v.height, v.duration_ms, v.audio_ms, v.emojis, v.label, v.version,
          coalesce((select max(position) + 1 from public.stickers where pack_id = p_pack), 0))
  returning * into v_new;
  return public.sticker_json(v_new);
end $$;

-- Painel da figurinha (tocar numa figurinha do chat): de qual pacote é, se já é favorita e em
-- quais pacotes meus ela já está.
create or replace function public.sticker_info(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sticker', public.sticker_json(s),
    'pack', case when p.removed_at is null and s.removed_at is null and (p.category <> 'USER' or p.owner_id = auth.uid())
                 then jsonb_build_object('id', p.id, 'name', p.name, 'category', p.category) end,
    'favorite', exists (select 1 from public.sticker_favorites f where f.user_id = auth.uid() and f.sticker_id = s.id),
    'my_packs', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', mp.id, 'name', mp.name,
          'count', (select count(*) from public.stickers x where x.pack_id = mp.id and x.removed_at is null),
          'has', exists (select 1 from public.stickers x where x.pack_id = mp.id and x.removed_at is null
                         and x.image_path = s.image_path and x.audio_path is not distinct from s.audio_path))
        order by mp.position, mp.created_at)
      from public.sticker_packs mp
      where mp.owner_id = auth.uid() and mp.category = 'USER' and mp.removed_at is null), '[]'::jsonb))
  from public.stickers s join public.sticker_packs p on p.id = s.pack_id
  where s.id = p_id and public.can_see_sticker(p_id)
$$;
revoke execute on function public.sticker_info(uuid) from anon, public;
grant execute on function public.sticker_info(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Álbum oficial: entra antes dos pacotes oficiais que já existirem.
-- ---------------------------------------------------------------------------
insert into public.sticker_packs (id, owner_id, category, name, position) values
  ('8604ddf9-072b-52c6-915e-defa6873cdaf', null, 'OFFICIAL', 'Família Bræts', -6),
  ('03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, 'OFFICIAL', 'Reações Bræts', -5),
  ('c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, 'OFFICIAL', 'Rolês em Sunday City', -4),
  ('9fdba76a-f870-5879-94a8-acd196d6e271', null, 'OFFICIAL', 'Clãs e Comunidade', -3),
  ('279918de-d13d-5f51-b4d9-2033c958e8e7', null, 'OFFICIAL', 'Macaco Bræts', -2),
  ('06a6428f-2185-5d50-a730-fe61102bee0f', null, 'OFFICIAL', 'Macaco Bræts: Rolês', -1)
on conflict (id) do nothing;

insert into public.stickers (id, pack_id, owner_id, image_path, image_mime, image_size, width, height, emojis, label, position) values
  ('c6c2fdc9-7421-555e-8b24-2dc42a0712d8', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/01-braets-familia.webp', 'image/webp', 20736, 282, 282, '👑', 'Bræts Família', 0),
  ('d170c254-58c1-5032-bf89-30160afced11', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/02-braets-tamo-junto.webp', 'image/webp', 21240, 269, 269, '👍', 'Bræts tamo junto!', 1),
  ('108c8fb0-2bff-596d-befc-e659dcd43db5', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/03-e-nois-braets.webp', 'image/webp', 19658, 278, 278, '🫵', 'É nois Bræts!', 2),
  ('53c58fd4-26af-569a-898f-836a487ee10d', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/04-hahaha.webp', 'image/webp', 18634, 266, 266, '😂', 'Hahaha!', 3),
  ('b0186429-c525-5857-8bd1-d07efa7cd840', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/05-respeito.webp', 'image/webp', 19228, 266, 266, '😎', 'Respeito!', 4),
  ('d4514347-bcbe-5297-9c7c-b8419035fa90', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/06-familia-braets.webp', 'image/webp', 23516, 285, 285, '💜', 'Família Bræts', 5),
  ('a0b08d86-638f-5782-85e4-99254829527a', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/07-hmmm.webp', 'image/webp', 22234, 268, 268, '🤔', 'Hmmm...', 6),
  ('eb33ec13-4892-5bd8-beb5-8aa294052d11', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/08-aff.webp', 'image/webp', 18738, 259, 259, '🤦', 'Aff...', 7),
  ('82762eeb-37a6-5c69-a85c-947f2e42c774', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/09-top.webp', 'image/webp', 19316, 260, 260, '👏', 'Top!', 8),
  ('e419399b-27e9-5a29-b069-6bde9bdeff2c', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/10-parceria-braets.webp', 'image/webp', 17116, 242, 242, '🤜', 'Parceria Bræts', 9),
  ('2c530b2a-6074-526e-86f6-0a7d7b434c9e', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/11-bora-um-cafe.webp', 'image/webp', 17750, 262, 262, '☕', 'Bora um café?', 10),
  ('7c1b0ca5-4b19-5458-bd91-ea34f6f960d1', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/12-boa-noite.webp', 'image/webp', 19760, 252, 252, '😴', 'Boa noite!', 11),
  ('516f89e1-fb44-5186-b6ae-6a3bdfadf11d', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/13-bom-dia.webp', 'image/webp', 17386, 238, 238, '🌅', 'Bom dia!', 12),
  ('ae35d70c-82e2-5a5c-86cd-e8265c628895', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/14-foco-no-projeto.webp', 'image/webp', 15852, 243, 243, '💻', 'Foco no projeto!', 13),
  ('3704179e-6365-5dc0-866f-c7b92f65aaac', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/15-game-on.webp', 'image/webp', 16700, 229, 229, '🎮', 'Game on!', 14),
  ('41f7f4e4-c7a0-5383-b479-a13c805c6512', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/16-evento-braets.webp', 'image/webp', 15778, 223, 223, '📅', 'Evento Bræts!', 15),
  ('a2487994-4746-5a45-99d1-d00ee6b59858', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/17-aviso-importante.webp', 'image/webp', 16664, 242, 242, '📢', 'Aviso importante!', 16),
  ('14c4e4cb-1311-5b9d-91ea-82227249018e', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/18-admin-informa.webp', 'image/webp', 17152, 226, 226, '🚨', 'Admin informa!', 17),
  ('08c6c341-b744-50e6-9abb-ceaffb660c86', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/19-partiu-sunday-city.webp', 'image/webp', 25680, 283, 283, '🚗', 'Partiu Sunday City!', 18),
  ('187413f4-0415-5b05-a9c0-f6ea16a760cf', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/20-sunday-city.webp', 'image/webp', 23118, 300, 300, '🎡', 'Sunday City', 19),
  ('ea77984f-befb-5c1d-83d3-18df9f7cfdcb', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/21-insano.webp', 'image/webp', 13912, 228, 228, '🔥', 'Insano!', 20),
  ('a6d3c464-212a-5547-8f5a-30eb76f9ae8f', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/22-braets.webp', 'image/webp', 14774, 247, 247, '💜', 'Bræts', 21),
  ('b628746f-93fa-5e78-aad5-62d6b6c7c31a', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/23-aplausos.webp', 'image/webp', 17328, 242, 242, '👏', 'Aplausos!', 22),
  ('296eb793-da19-5fa1-9793-9b8b7abc21ce', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/24-lider-braets.webp', 'image/webp', 22054, 255, 255, '👑', 'Líder Bræts', 23),
  ('2e1bd95a-3954-5a68-9eb1-83a35c64907a', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/25-otta-inhaaai.webp', 'image/webp', 16922, 268, 268, '📣', 'Otta: Inhaaai!', 24),
  ('e21dddce-3d38-57b5-ac67-dc44e3bb443b', '8604ddf9-072b-52c6-915e-defa6873cdaf', null, '/figurinhas/oficiais/familia/26-drika-tu-quer-morrer.webp', 'image/webp', 16744, 231, 231, '😤', 'Drika: Tu quer morrer?', 25),
  ('6a1726e2-b50a-5ffa-8e13-4799509b4232', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/01-gratidao.webp', 'image/webp', 12272, 172, 172, '🙏', 'Gratidão!', 0),
  ('bf70399b-31a1-5bbc-996d-95ba1e8e648d', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/02-bora.webp', 'image/webp', 10914, 155, 155, '👉', 'Bora!', 1),
  ('6c7f44b0-c45a-5d72-9f4e-3f0d09e348da', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/03-arrasou.webp', 'image/webp', 11546, 158, 158, '😘', 'Arrasou!', 2),
  ('eaece203-9352-5cdb-a95f-a5cd8d8349c6', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/04-ta-maluco.webp', 'image/webp', 11320, 157, 157, '🤣', 'Tá maluco!', 3),
  ('1fc90af3-e8dd-5cb0-bfaf-5a13843dbfae', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/05-socorro.webp', 'image/webp', 10350, 153, 153, '😱', 'Socorro!', 4),
  ('dcc20426-592c-578f-942d-58fe20e683a5', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/06-nao-creio.webp', 'image/webp', 10070, 160, 160, '🤦', 'Não creio!', 5),
  ('9d59fc75-61d2-59e6-9102-5a5bd2922cd3', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/07-alerta.webp', 'image/webp', 8372, 131, 131, '🚨', 'Alerta!', 6),
  ('ef1b2f2d-a1ad-5a5d-a5f4-4fbc73c5cc2e', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/08-braets-on.webp', 'image/webp', 10242, 147, 147, '👑', 'Bræts on', 7),
  ('2b829724-62ea-5b03-8913-c978e47f2947', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/09-pensando.webp', 'image/webp', 9316, 163, 163, '🤔', 'Pensando...', 8),
  ('67cd856c-2265-587f-8d13-fb42824c87de', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/10-hmmm.webp', 'image/webp', 8482, 146, 146, '🤨', 'Hmmm...', 9),
  ('5b3a2b6b-4010-5704-a0c1-40e00d2c8cbf', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/11-de-boas.webp', 'image/webp', 8386, 139, 139, '😎', 'De boas!', 10),
  ('9c23600a-29c8-547a-84bb-3d9161d159a3', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/12-ferias-em-sc.webp', 'image/webp', 11996, 181, 181, '🏖️', 'Férias em SC!', 11),
  ('f747468f-f52c-560b-8742-e1b8b3d1532b', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/13-partiu-descansar.webp', 'image/webp', 10088, 172, 172, '😴', 'Partiu descansar!', 12),
  ('0f320120-4bc0-50c3-84e8-e1b1e709c8da', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/14-beijos.webp', 'image/webp', 9422, 141, 141, '😘', 'Beijos!', 13),
  ('5291e69b-2da1-5448-bcb0-7076eedf3ae6', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/15-psiu.webp', 'image/webp', 8598, 147, 147, '🤫', 'Psiu!', 14),
  ('cb5ae485-8db1-5502-b84d-65b196620b83', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/16-aguarde.webp', 'image/webp', 7788, 129, 129, '⏳', 'Aguarde...', 15),
  ('bec489b8-c120-5730-bba5-71db1044a91d', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/17-calma.webp', 'image/webp', 9092, 158, 158, '✋', 'Calma!', 16),
  ('eec5c6cf-67a9-5dd3-93ef-3ed851d72e58', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/18-pera-ai.webp', 'image/webp', 9160, 153, 153, '✋', 'Pera aí!', 17),
  ('263dc7ec-9f68-5078-94c3-e721a70ca85e', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/19-bora-treinar.webp', 'image/webp', 10400, 164, 164, '💪', 'Bora treinar!', 18),
  ('4a9c561c-e99f-56bb-a8f8-94b333ce7419', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/20-foco-total.webp', 'image/webp', 7534, 139, 139, '🏋️', 'Foco total!', 19),
  ('af435697-ba29-5e0f-94c6-a040fb6915e4', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/21-trabalhando-no-projeto.webp', 'image/webp', 9222, 157, 157, '💻', 'Trabalhando no projeto!', 20),
  ('23594199-fbaf-566d-be7d-c4276833dec1', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/22-ajustando.webp', 'image/webp', 7140, 131, 131, '⚙️', 'Ajustando...', 21),
  ('efd7cc0a-bb13-5907-b079-a2cdc4d66a03', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/23-tarefa-concluida.webp', 'image/webp', 8746, 135, 135, '✅', 'Tarefa concluída!', 22),
  ('dce377d6-dffd-5ae7-809e-a3cde16f4465', '03b41e43-66f0-5ae0-83d9-2c7db2d42aee', null, '/figurinhas/oficiais/reacoes/24-meta-batida.webp', 'image/webp', 8082, 134, 134, '🎯', 'Meta batida!', 23),
  ('3a34c25f-cbca-59ee-8e17-cd15ce580a71', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/01-hora-do-game.webp', 'image/webp', 7416, 148, 148, '🎮', 'Hora do game!', 0),
  ('cc9e6c48-e434-5072-92f4-fa98da1f9a6b', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/02-cassino-on.webp', 'image/webp', 6672, 136, 136, '🎰', 'Cassino on!', 1),
  ('337250d4-657e-5943-beb7-c9f6a405be92', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/03-sinuca.webp', 'image/webp', 6656, 131, 131, '🎱', 'Sinuca?', 2),
  ('abb922c7-d932-5a52-9cb0-c1c8dedc7a8b', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/04-hora-da-pesca.webp', 'image/webp', 9408, 160, 160, '🎣', 'Hora da pesca!', 3),
  ('715383ca-48bb-5da1-90d2-7798ee680058', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/05-role-de-jet.webp', 'image/webp', 7470, 163, 163, '🌊', 'Rolê de jet!', 4),
  ('3d148cdf-ea44-54aa-bdd3-8c22739562ca', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/06-passeio-no-iate.webp', 'image/webp', 8574, 171, 171, '🛥️', 'Passeio no iate!', 5),
  ('8bdb9d8e-c24d-548d-84b8-722ef3926c81', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/07-resenha.webp', 'image/webp', 6032, 114, 114, '🔥', 'Resenha!', 6),
  ('ad8d83f4-18c3-52d8-8f37-f5baadc75519', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/08-braets-na-area.webp', 'image/webp', 7338, 138, 138, '🍺', 'Bræts na área!', 7),
  ('78f03f8a-1887-525a-8e84-2b6bbd9cfe02', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/09-e-festa.webp', 'image/webp', 7686, 154, 154, '🎉', 'É festa!', 8),
  ('8baa8cb3-424d-586c-a82e-347200579283', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/10-dj-on.webp', 'image/webp', 7194, 149, 149, '🎧', 'DJ on!', 9),
  ('927624d0-fe40-589b-b307-623a28c4a249', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/11-rock-on.webp', 'image/webp', 9652, 138, 138, '🎸', 'Rock on!', 10),
  ('28d4e519-2ec1-57e6-9eec-26c33005bad9', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/12-anos-80.webp', 'image/webp', 7508, 136, 136, '🕺', 'Anos 80', 11),
  ('9f97ef55-ade6-5bc1-831b-3d71576ca1b8', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/13-encanto-egipcio.webp', 'image/webp', 8856, 166, 166, '🐫', 'Encanto egípcio!', 12),
  ('0cf3631d-5850-54cf-a3f5-29a7a8994141', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/14-acelera-braets.webp', 'image/webp', 9060, 156, 156, '🏎️', 'Acelera Bræts!', 13),
  ('ffe9a804-dec2-5be5-8265-921f67e56d11', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/15-o-ultimo-voo-da-nave.webp', 'image/webp', 7920, 135, 135, '🛸', 'O último voo da nave!', 14),
  ('875e2157-6c39-53df-b400-15f8ee2cf421', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/16-festa-da-fogueira.webp', 'image/webp', 7996, 145, 145, '🔥', 'Festa da fogueira!', 15),
  ('46a9f843-9873-5f9b-9d5b-f6f92f42a4ef', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/17-role-em-sc.webp', 'image/webp', 11190, 217, 217, '😎', 'Rolê em SC!', 16),
  ('b86df757-7510-5ee7-b7da-6122986129cb', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/18-operacao-em-andamento.webp', 'image/webp', 13306, 235, 235, '🚁', 'Operação em andamento!', 17),
  ('9f882dcc-37ae-5b99-9169-3233237c8cee', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/19-missao-braets.webp', 'image/webp', 7490, 188, 188, '🦺', 'Missão Bræts!', 18),
  ('2d27e526-1974-54c2-9bf1-5103e3b613f4', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/20-gravando-em-sc.webp', 'image/webp', 9022, 192, 192, '🎬', 'Gravando em SC!', 19),
  ('f66351a6-0cf1-599a-88a4-024a1f796a79', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/21-ganhei-no-cassino.webp', 'image/webp', 11714, 200, 200, '💰', 'Ganhei no cassino!', 20),
  ('d8d01bbe-9528-5227-8e2d-f2248ee4ef48', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/22-braets-festa.webp', 'image/webp', 12310, 208, 208, '🍾', 'Bræts festa!', 21),
  ('6b735984-d4c3-5ebd-b575-726fa25e72dd', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/23-fuga-em-sc.webp', 'image/webp', 10856, 225, 225, '🚓', 'Fuga em SC!', 22),
  ('2f7c8458-066b-54df-b38a-c07f02c59802', 'c5bb871f-0404-5f18-aa16-c23a9b985ee1', null, '/figurinhas/oficiais/roles/24-dominio-em-sc.webp', 'image/webp', 14338, 218, 218, '👑', 'Domínio em SC!', 23),
  ('3bbeab9f-df77-57c2-a86b-f3564d241dd3', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/01-uniao-dos-clas.webp', 'image/webp', 7892, 141, 141, '🤝', 'União dos clãs!', 0),
  ('86ab3750-ea89-520d-9012-790f17cbd8a8', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/02-quatro-clas.webp', 'image/webp', 11552, 207, 207, '🛡️', 'Quatro clãs!', 1),
  ('e1f7f123-da38-5646-9878-935d263cce4a', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/03-sugar-island.webp', 'image/webp', 8152, 144, 144, '🏝️', 'Sugar Island!', 2),
  ('4bef347e-fec9-5140-99b6-aa955bd7bb39', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/04-pier-sc.webp', 'image/webp', 7282, 148, 148, '🎡', 'Píer SC!', 3),
  ('ede6f8d4-33e4-56e1-b826-105c42e78e85', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/05-ponte-vermelha.webp', 'image/webp', 7700, 153, 153, '🌉', 'Ponte Vermelha!', 4),
  ('34fe1e38-c3d0-5332-bac1-92f8080712a8', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/06-teleferico.webp', 'image/webp', 6816, 126, 126, '🚡', 'Teleférico!', 5),
  ('5268f3c7-18b9-5550-82d2-395be04f7804', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/07-sunday-city.webp', 'image/webp', 7844, 142, 142, '🌆', 'Sunday City!', 6),
  ('561f7f1a-8d5b-555f-b58f-df8a1341e106', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/08-bora-explorar.webp', 'image/webp', 7048, 128, 128, '🏙️', 'Bora explorar!', 7),
  ('4fc09d59-29a9-5f76-ac69-da1167debace', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/09-to-on.webp', 'image/webp', 6366, 110, 110, '😎', 'Tô on!', 8),
  ('42012fe3-9522-54e1-9a5f-b119b8e4e3a6', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/10-moderacao-on.webp', 'image/webp', 7536, 133, 133, '🛡️', 'Moderação on!', 9),
  ('59144cfd-3caf-56d3-b8e5-395cbb7a1bcc', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/11-lideranca.webp', 'image/webp', 6940, 115, 115, '👑', 'Liderança!', 10),
  ('07de5800-7df1-5c29-be36-dbe8caff8b0c', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/12-seguranca.webp', 'image/webp', 6416, 116, 116, '✅', 'Segurança!', 11),
  ('7e39ec94-00ca-58b6-8148-d5c6aebda685', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/13-time-braets.webp', 'image/webp', 5994, 121, 121, '👥', 'Time Bræts!', 12),
  ('47307724-ea04-5811-9978-1a907a967b0c', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/14-familia.webp', 'image/webp', 6176, 111, 111, '💜', 'Família!', 13),
  ('6eb3a34e-1b29-5764-afd4-869d6837cc1f', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/15-tmj.webp', 'image/webp', 6244, 133, 133, '🫶', 'TMJ!', 14),
  ('1d43aece-07be-58de-b03a-8f5470121f00', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/16-deus-no-comando.webp', 'image/webp', 5576, 111, 111, '🙏', 'Deus no comando!', 15),
  ('341bc78f-483f-552e-a9f0-338800236132', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/17-forca.webp', 'image/webp', 6548, 118, 118, '💪', 'Força!', 16),
  ('845a3dff-f5c8-5813-ae39-2320a1fc6a0d', '9fdba76a-f870-5879-94a8-acd196d6e271', null, '/figurinhas/oficiais/clas/18-tamo-junto.webp', 'image/webp', 6152, 121, 121, '💜', 'Tamo junto!', 17),
  ('0ff47acc-1289-5d4e-bedc-42cb45cdacf6', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/01-braets-tamo-junto.webp', 'image/webp', 16504, 198, 198, '👉', 'Bræts tamo junto!', 0),
  ('0a03d51c-7aa6-5a55-8ced-184b6bae84db', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/02-hahaha.webp', 'image/webp', 15612, 195, 195, '😂', 'Hahaha!', 1),
  ('c8056fed-d4c5-506f-8814-59b63813fcfe', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/03-e-nois.webp', 'image/webp', 15486, 190, 190, '🤙', 'É nois!', 2),
  ('b7153467-22a9-5cdb-85ec-5b4c92deadc4', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/04-beijao.webp', 'image/webp', 15280, 189, 189, '😘', 'Beijão!', 3),
  ('6f288637-d68a-50e3-9e7f-85a567fef437', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/05-que-loucura.webp', 'image/webp', 15910, 209, 209, '😱', 'Que loucura!', 4),
  ('cf0fb395-5ed1-5a08-be3a-43f4a0af8032', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/06-cafe-braets.webp', 'image/webp', 14438, 185, 185, '☕', 'Café Bræts!', 5),
  ('df254139-5127-5d37-baa6-cca4bb19b88c', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/07-partiu-descansar.webp', 'image/webp', 14218, 186, 186, '😴', 'Partiu descansar!', 6),
  ('3a448e6b-7c5e-5b02-bb5e-129ce047a9ed', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/08-ta-serto-isso.webp', 'image/webp', 12454, 172, 172, '🤨', 'Tá serto isso?', 7),
  ('669bd08b-421a-550d-9ffe-d3b4e341a1c2', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/09-chorei-de-rir.webp', 'image/webp', 13216, 167, 167, '🤣', 'Chorei de rir!', 8),
  ('6aa0fb89-dc6b-550d-9a77-597316eac2cb', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/10-braets-e-braets.webp', 'image/webp', 13672, 170, 170, '👑', 'Bræts é Bræts!', 9),
  ('dbde3542-f92e-5789-8049-bc3992b80afc', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/11-hmmm.webp', 'image/webp', 12536, 160, 160, '🤔', 'Hmmm...', 10),
  ('a8df1d17-4354-5715-9214-975b57e73ea0', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/12-aff.webp', 'image/webp', 11578, 168, 168, '🤦', 'Aff...', 11),
  ('04de084a-2ccf-5b79-a4b2-334b7c56f237', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/13-apaixonado.webp', 'image/webp', 14228, 174, 174, '😍', 'Apaixonado!', 12),
  ('d621f99a-af0a-55c7-bf96-614af644b17e', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/14-foco-no-game.webp', 'image/webp', 13528, 177, 177, '🎮', 'Foco no game!', 13),
  ('b1f57671-d6f6-5d22-ac9b-4382719065e1', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/15-dj-on.webp', 'image/webp', 12450, 166, 166, '🎧', 'DJ on!', 14),
  ('a82b24ef-4410-5a0e-9b8f-4f455248aa61', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/16-resenha-on.webp', 'image/webp', 12728, 182, 182, '🍺', 'Resenha on!', 15),
  ('1b790174-4d5c-54a6-a776-850daee51f74', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/17-ferias-em-sc.webp', 'image/webp', 15226, 196, 196, '🏖️', 'Férias em SC!', 16),
  ('9a9b3a97-e503-53fd-bfba-0f2425242b75', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/18-to-de-olho.webp', 'image/webp', 12112, 165, 165, '👀', 'Tô de olho!', 17),
  ('70635769-b013-5109-a3ca-589440ba1b07', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/19-ganhei-no-cassino.webp', 'image/webp', 13836, 166, 166, '💵', 'Ganhei no cassino!', 18),
  ('f5e7b037-2e76-5f7e-b2c5-7088bc6b3eee', '279918de-d13d-5f51-b4d9-2033c958e8e7', null, '/figurinhas/oficiais/macaco/20-socorro.webp', 'image/webp', 11652, 160, 160, '😱', 'Socorro!', 19),
  ('73c291cb-f13e-5e0f-bbd0-c44bbcd31941', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/01-acelera-braets.webp', 'image/webp', 12284, 189, 189, '🏎️', 'Acelera Bræts!', 0),
  ('868fe5db-0c1c-5264-8f73-3dd84f7d5d01', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/02-hora-da-pesca.webp', 'image/webp', 12000, 160, 160, '🎣', 'Hora da pesca!', 1),
  ('44bc057e-4207-55bb-847f-00691decc5f2', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/03-role-de-jet.webp', 'image/webp', 11778, 167, 167, '🌊', 'Rolê de jet!', 2),
  ('ec5aef03-3566-5b67-a6a6-b2f7af34bbd9', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/04-rock-on.webp', 'image/webp', 12300, 171, 171, '🎸', 'Rock on!', 3),
  ('4058fb01-b7a4-503f-8d87-574972fecb3a', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/05-encanto-egipcio.webp', 'image/webp', 11464, 164, 164, '🐫', 'Encanto egípcio!', 4),
  ('34f24104-286b-5bfa-ad26-45b276baf9a7', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/06-anos-80.webp', 'image/webp', 11328, 156, 156, '📻', 'Anos 80!', 5),
  ('075e1fee-cc4b-5a39-92a8-8e0d63b33121', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/07-o-ultimo-voo-da-nave.webp', 'image/webp', 11368, 169, 169, '🛸', 'O último voo da nave!', 6),
  ('f784e00f-423a-5034-b6af-1dc4f87e33c3', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/08-festa-da-fogueira.webp', 'image/webp', 10474, 168, 168, '🔥', 'Festa da fogueira!', 7),
  ('1608e12a-70b6-568a-b95d-669ba74a64c9', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/09-braets-na-area.webp', 'image/webp', 11440, 147, 147, '🍺', 'Bræts na área!', 8),
  ('28f7545b-789d-5b5a-8479-1a5b994f664f', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/10-bora-jogar.webp', 'image/webp', 10656, 153, 153, '🏀', 'Bora jogar!', 9),
  ('8e774385-2501-5a4f-bc78-2a369bb2efc7', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/11-parceria-braets.webp', 'image/webp', 10932, 160, 160, '🤜', 'Parceria Bræts!', 10),
  ('1e7b31c8-7e74-59b4-8702-8a4013e8d7cc', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/12-vitoria.webp', 'image/webp', 10092, 140, 140, '🏆', 'Vitória!', 11),
  ('adfa3a30-706f-5af0-9bf1-d96016516f12', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/13-sunday-city.webp', 'image/webp', 12296, 187, 187, '🚩', 'Sunday City!', 12),
  ('ee248bee-81a7-5b9b-ae99-a83549fb68bc', '06a6428f-2185-5d50-a730-fe61102bee0f', null, '/figurinhas/oficiais/macaco-roles/14-quatro-clas-uniao-total.webp', 'image/webp', 15058, 208, 208, '🛡️', 'Quatro clãs, união total!', 13)
on conflict (id) do nothing;
