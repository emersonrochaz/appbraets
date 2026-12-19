# Braets — contexto para o Claude

App da Família Braets (clã do jogo Sunday City). Responder em **pt-BR**.

## Onde está
- Repositório: github.com/emersonrochaz/appbraets (branch `main`; `app-braets` já foi mesclada pelo PR #1)
- Produção: https://braets-phi.vercel.app (Vercel, time `braets`, **Root Directory = `web`**)
- Banco: Supabase, projeto `wtedogifnrqlivbvybhm`
- Docs de regras: `ESPECIFICACAO.md` (fonte da verdade), `DESIGN.md`, mockups em `design-canvas/project/`

## Stack (`web/`)
- Next.js 16.5 (App Router, React 19.3, TypeScript, Tailwind v4). Ler `web/AGENTS.md`: a API do Next 16 difere do que se conhece; `src/proxy.ts` substitui o middleware.
- Supabase (`@supabase/ssr`): Auth, Postgres com RLS e funções `security definer`, Storage (buckets `mod-evidence`, `mod-articles`, `avatars`, `posts` e `stories` privados), Realtime.
- Claude (`@anthropic-ai/sdk`, `claude-opus-5-5`) em `src/lib/moderation/ai.ts`, saída estruturada com Zod.
- Migrations em `web/supabase/migrations/` (0001 schema, 0002 seed, 0003 cron do ciclo BOX 9h/21h, 0004 Moderador SC, 0005 avatares/Ro/Otta, 0006 Perfil 2.0, 0007 feed e amizades, 0008 stories/notificações/privacidade/bloqueio, 0009 Chat 2.0 conversas, 0010 mídia e figurinhas, 0011 grupos/enquetes/menções, 0012 figurinhas oficiais, 0013 Eventos 2.0/equipes em lote, 0014 limite de 4 por equipe, 0015 Mural 2.0/Sunday City, 0016 tipos ALLY/GENERAL, 0017 Aliado/Lista de Espera/GERAL, 0018 tipos COMMENT_LIKE/WELCOME_BONUS, 0019 curtir comentários e boas-vindas, 0020 Presentes 2.2, 0021 aviso geral de presentes, 0022 mensagens não lidas do chat). `setup_completo.sql` junta só até a 0004.
- Fluxo: o usuário pediu commit direto na `main` (Vercel publica sozinho). Mudança que precisa de SQL novo vai antes numa branch; o usuário roda o SQL no SQL Editor do Supabase e aí a branch vai para a `main`.
- Cron Vercel diário: `/api/cron/limpar-prints` (prints com mais de 90 dias, posts antigos de quem posta muito, stories vencidos).
- Variáveis: ver `web/.env.example`.

## Módulos e rotas
`/inicio` · `/mural` · `/eventos` (Central; `/box` e `/eventos/blackjack` + `/gerenciar`) · `/social` (+ chat, aniversarios, eu, perfil) · `/admin` (+ equipes) · `/moderacao` (Consulta, ocorrência, casos) · auth em `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`.

## Regras-chave
- Cargos: LEADER (um só), ADMIN, MODERATOR, ACTIVE_MEMBER, ALLY (Aliado: só a Social e o grupo GERAL), WAITLIST (só a tela de espera, `components/shell/waiting-screen.tsx`). `isMemberRole` = nem Aliado nem Lista de Espera; no banco `is_member()` idem e `is_active_user()` exclui a Lista de Espera.
- **Moderador SC** = `server_mod_access = true` (+ tier 0–3). Tem poderes de Líder (`has_leader_powers()`), só é concedido direto no banco. Hoje: `ottabraets`.
- supabase-js só envia `rpc()`/`from()` com `await` ou `.then`: `void supabase.rpc(...)` NUNCA chega ao banco. Para disparar sem esperar, usar `fire()` de `lib/supabase/fire.ts`.
- Permissões sempre validadas no banco, não só na tela. Horários sempre em `America/Sao_Paulo`.
- Mobile-first (390 px), PWA para iPhone: respeitar safe areas (ver `globals.css`, `bottom-nav.tsx`, `(app)/layout.tsx`).

## Onde paramos (17/12/2026)
Últimos commits: ajustes de safe area do iPhone (ilha dinâmica, barra de gestos, barra inferior encostando na borda, faixa abaixo da barra com a cor da barra).

Em 18/12: rodapé no iPhone (fundo do html = cor da barra + ViewportFix), loading.tsx nos módulos, getClaims no lugar de getUser, migration 0005 (foto de perfil, Ro Líder, Otta Admin).

Meu Perfil 2.0 (PDF `Braets_Social_Perfil_2.0.pdf`): Fase 1 na migration 0006 (status, bio, visitas 1/24h só para o dono, depoimentos com aprovação, presentes com mensagem/favorito/oculto, denúncias em Admin → Denúncias, exclusão de conta pela staff, Editar perfil, Configurações). Decisões do usuário: Feed substitui a tela "Perfis" (lista vira busca); sem visita anônima; Lista de Espera usa todo o Social, inclusive publicar; denúncias: Líder, Admins e Moderador SC; só Líder/Admin/Moderador SC excluem contas; @usuário troca 1x a cada 30 dias; fotos de quem posta muito são apagadas após 30 dias para poupar o Storage. Fase 2a na migration 0007 (feed, publicações em bucket privado `posts` com links assinados, curtidas, comentários, marcações, amizades, limpeza diária no cron `/api/cron/limpar-prints`). Fase 2b na migration 0008 (stories 24 h em bucket privado `stories`, destaques, notificações por triggers com sino no TopBar, privacidade completa em Configurações, bloqueio em todas as leituras; cron apaga stories vencidos fora de destaques). Próximo: Fase 3 (molduras, medalhas etc.), só quando o usuário pedir.
Testar SQL: Postgres 16 local (`/usr/lib/postgresql/16/bin`, rodar como usuário postgres em /tmp/pgtest-braets, porta 5544) com stubs de auth (`auth.uid()` lê `request.jwt.claim.sub`), storage (buckets, objects com RLS, `foldername` só pastas) e roles anon/authenticated/service_role; aplicar 0001, 0002, 0004, semear users, 0005–000N. Atenção: `users` tem grant só por coluna — policies que leem colunas novas precisam de função security definer. Migrations novas sempre testadas antes de entregar.

Chat 2.0 (PDF `Braets_Chat_2.0.pdf`, 19/12): branch `chat-2` com 0009 (conversas, central, recibos, reações, edição/exclusão), 0010 (buckets privados `chat` e `stickers`, `verifyUpload` confere o tipo real pelos bytes, voz, GIFs, Bræts Stickers+ com editor, importação pelo menu Compartilhar) e 0011 (grupos com convite, silenciar/remover, registro de moderação, enquetes, menções, prévia de link no servidor sem IP interno). Figurinhas sonoras do WhatsApp chegam só como imagem (o som não vem pelo compartilhamento). Chamadas de voz/vídeo: só avaliadas, sem botão.
Figurinhas oficiais (0012): 126 imagens recortadas das folhas enviadas pelo usuário, em `web/public/figurinhas/oficiais/<pacote>/` (caminho começando com "/" = arquivo do app, `isStaticPath` em `lib/chat-media.ts`, sem Storage). Tocar numa figurinha do chat abre o painel (favoritar/salvar, RPC `sticker_info`); resposta mostra miniatura (`ReplyThumb`).

Eventos 2.0 (PDF `Braets_Eventos_2.0_Especificacao_Claude.pdf`): botão Eventos no lugar de BOX na barra (toque = Central `/eventos`; segurar 500 ms = menu flutuante, `components/shell/events-menu.tsx`; Voltar/Esc/tocar fora fecham). Submódulos registrados em `lib/event-modules.tsx` (evento novo entra ali). BOX continua em `/box` sem mudança de lógica. BlackJack: `/eventos/blackjack` (equipe da pessoa) e `/eventos/blackjack/gerenciar` (staff: pesquisa, filtros, seleção múltipla, rascunho local com contagens projetadas, revisão; grava com `apply_group_changes`, tudo ou nada, recusa se outra pessoa da staff mexeu nas mesmas pessoas). Limite de 4 integrantes por equipe (`BLACKJACK_TEAM_LIMIT` em `lib/event-modules.tsx` e `blackjack_team_limit()` no banco, migration 0014; Lista de Espera não conta). Histórico em `blackjack_group_changes` (também grava o `set_user_group` individual).

Mural 2.0 (Sunday City): filtros Todos/Bræts/Sunday City em `/mural?aba=`. Eventos oficiais em `official_events` (chave = ID do evento no Discord), lidos pela API pública do convite (`lib/sunday-city.ts`; servidor 1418588179732369534, convite `playsundaycity`). A agenda completa exige bot (401 sem ele), então a staff importa por link e `lib/sunday-city-sync.ts` reconsulta a cada 5 min (pg_cron + pg_net chamando `/api/cron/sunday-city` com o CRON_SECRET guardado no Vault como `braets_cron_secret`; o Mural também dispara com `after()` se estiver velho). Tradução com Claude (`MODEL` de `lib/moderation/ai.ts`, effort low). Notificações OFFICIAL_EVENT_* sem autor (`notifications.actor_id` aceita null). Testar Discord daqui: `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`.

Aliado e GERAL (0016 + 0017, 19/12): a 0016 só cria os valores de enum (precisa rodar antes, em transação separada). Grupos do sistema no chat: Família Bræts (membros e administração) e GERAL (todos menos a Lista de Espera), sincronizados por trigger em `users` (`sync_system_groups`); `isSystemConv` em `lib/chat.ts`. Admin tem abas Membros / Aliados / Espera (`admin_list_people`), aceitar como Membro (`promote_user`) ou Aliado (`make_ally`). Decisão do usuário: substitui "Lista de Espera usa todo o Social".

Curtir comentários e boas-vindas (0018 + 0019): `post_comment_likes`, RPC `toggle_comment_like`, `post_comments_list` devolve `likes`/`liked`, aviso COMMENT_LIKE para o autor. Bônus de 50 pontos (`checkin_points`) uma única vez por pessoa (`users.welcome_bonus_at`), dado a quem já estava no app e, por trigger, a quem sai da Lista de Espera; notificação WELCOME_BONUS sem autor (🎁 "Família Bræts").

Presentes 2.2 (PDF `Braets_Gifts_2.2_Atualizado.pdf`, migration 0020, um arquivo só: os enums novos só são comparados como texto): 80 presentes com código estável em `gifts_catalog` (artes 512 e 128 em `web/public/presentes/` e `/mini/`, fora do login no `proxy.ts`), preço fixo por raridade (`gift_rarity_price`), Casamento bloqueado por constraint. `send_gift(receiver, gift, message, idempotency)` com trava, idempotência, limite 10/min e retratos no recibo; `points_ledger`; check-in a cada 60 min (`checkin_interval()`); `share_gift_card` (mensagem GIFT); denúncia GIFT. Loja em `/social/presentes`, `lib/gifts.ts`, `components/gift-art.tsx` (efeitos CSS `.gift-fx-*` em `globals.css`). Sons dos presentes: pendentes. Migration 0021: aviso GIFT_PUBLIC ("Fulano enviou X para Ciclano") para todos os ativos menos Lista de Espera, quem enviou e quem recebeu, por trigger em `user_gifts` (`notifications.user_gift_id`); some se o presente for escondido; silenciável em Configurações.

Atalho do chat: botão flutuante (`components/shell/chat-fab.tsx`, no `(app)/layout.tsx`) em todos os módulos para membros, com o contador de não lidas; some no próprio chat e nos stories; no Feed e em Meu perfil fica acima do "+". Aliado não vê (já tem Chat na barra). O número do atalho é de MENSAGENS não lidas (RPC `chat_unread_messages`, migration 0022; sem ela cai no número de conversas) e atualiza na hora por Realtime no `ProfileWatcher`.

Pendências conhecidas: imagens da Atualização 1.15 na Consulta; itens "Em aberto" do `README.md` (moderação do chat, reativação de perfil, cargo do ex-Líder etc.).
