# Braets — aplicativo

App da Família Braets (Sunday City), feito a partir de `../ESPECIFICACAO.md` e `../DESIGN.md`.

- **Next.js 16** (App Router, TypeScript, Tailwind v4), pensado para celular (390 px).
- **Supabase**: login, banco Postgres com RLS, Storage (fotos e prints) e Realtime (chat, BOX, Mural).
- **Claude Opus 5.5** (`@anthropic-ai/sdk`) na Moderação Servidor: análise de ocorrência e "Perguntar à IA".

## Módulos

| Rota | Módulo | Quem vê |
|---|---|---|
| `/entrar`, `/cadastro`, `/esqueci-senha` | Conta | todos |
| `/inicio` | 1 · Início (gemas, ciclo do BOX, próximas atividades) | membros |
| `/mural` | 2 · Mural de eventos | membros (criar: staff) |
| `/social` (Feed), `/social/membros`, `/social/publicar`, `/social/post/[id]`, `/social/amigos/[usuário]`, `/social/stories/[usuário]`, `/social/stories/novo`, `/social/destaques/[id]`, `/social/destaques/novo`, `/social/notificacoes`, `/social/chat` (+ `c/[id]`, `novo-grupo`, `convite-grupo/[código]`, `figurinhas`, `figurinhas/nova`, `figurinhas/importar`), `/social/aniversarios`, `/social/eu` | 3 · Social | todos menos a Lista de Espera (Aliado só tem a Social) |
| `/box` | 4 · BOX (mapa ao vivo) | membros |
| `/admin`, `/admin/equipes` | 5 · Admin | Líder, Admin, Moderador |
| `/moderacao` | 6 · Moderação Servidor | só quem o Líder liberou |

As permissões ficam no banco (RLS e funções `security definer`), não só nas telas.

## Como colocar no ar

### 1. Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No **SQL Editor**, rode os arquivos de `supabase/migrations/` nesta ordem:
   1. `0001_schema.sql` (tabelas, regras de acesso, funções, buckets)
   2. `0002_seed.sql` (presentes e as páginas da Consulta: regras do servidor, da moderação e Atualização 1.15)
   3. `0003_cron.sql` (virada do ciclo do BOX às 9h e às 21h). Se der erro, ative antes a extensão **pg_cron** em *Database → Extensions*.
   4. `0004_moderador_sc.sql` (o Moderador SC ganha os poderes de Líder; o acesso dele sai do app).
   5. `0005_lider_e_avatares.sql` (corrige o envio da foto de perfil, põe a Ro Braets como Líder e o Otta como Admin + Moderador SC).
   6. `0006_perfil_2.sql` (Meu Perfil 2.0: status, bio, visitas, depoimentos com aprovação, presentes com mensagem, denúncias, exclusão de conta).
   7. `0007_feed_amizades.sql` (Feed da Família, publicações, curtidas, comentários, amizades e limpeza das fotos antigas).
   8. `0008_stories_privacidade.sql` (stories de 24 h, destaques, notificações, privacidade completa e bloqueio).
   9. `0009_chat_2.sql` (Chat 2.0: conversas, central, recibos, reações, edição, exclusão, fixar, favoritar, denúncia de mensagem). Migra as mensagens antigas sem perder nada.
   10. `0010_chat_midia_stickers.sql` (fotos, vídeos, documentos, voz, GIFs, Bræts Stickers+, buckets privados `chat` e `stickers`, limites configuráveis).
   11. `0011_chat_grupos_enquetes.sql` (grupos com convite, administradores, silenciar e remover, registro de moderação, enquetes, menções e prévia de links).
   13. `0013_eventos_blackjack.sql` (Eventos 2.0: histórico de mudanças de equipe e alterações em lote com detecção de conflito; só acrescenta, a reversão está no topo do arquivo).
   14. `0014_equipes_limite.sql` (limite de 4 integrantes por equipe BlackJack, conferido no banco; não altera dados).
   15. `0015_mural_sunday_city.sql` (Mural 2.0: eventos oficiais do Sunday City, lembretes, notificações, sincronização a cada 5 min). Antes, habilitar a extensão **pg_net** em Database › Extensions. Depois, rodar uma vez `select vault.create_secret('<valor do CRON_SECRET>', 'braets_cron_secret');` para o agendamento poder chamar o app.
   16. `0016_aliado_tipos.sql` (cria o cargo `ALLY` e o tipo de conversa `GENERAL`). Rodar **sozinha e antes** da 0017.
   17. `0017_aliado_geral.sql` (Aliado só na Social, Lista de Espera só com a tela de espera, grupo Família só para membros e administração, grupo GERAL com todos menos a Lista de Espera).
   18. `0018_curtidas_boasvindas_tipos.sql` (tipos de notificação COMMENT_LIKE e WELCOME_BONUS). Rodar **sozinha e antes** da 0019.
   19. `0019_curtidas_boasvindas.sql` (curtir comentários do feed; 50 pontos de boas-vindas uma única vez por pessoa, com notificação).
   20. `0020_presentes_2.sql` (Bræts Gifts 2.2: 80 presentes, preço por raridade, Casamento bloqueado, envio com idempotência, extrato de pontos, check-in a cada 60 min, cartão no chat, denúncia de presente).
   21. `0021_presentes_aviso_geral.sql` (aviso "Fulano enviou X para Ciclano" para todo mundo, menos a Lista de Espera). Rodar depois da 0020.
   22. `0022_chat_mensagens_nao_lidas.sql` (total de mensagens não lidas para o atalho do chat).
   23. `0023_hub_2.sql` (Bræts Hub 2.0: resumo da Início, missões, ranking do BOX e destaques; só leitura).
   24. `0024_blackjack_league.sql` (Liga BlackJack Bræts: temporadas, roster congelado, desafios validados no servidor, pontuação competitiva, liquidação com prêmio na carteira, conquistas, publicações no Feed e relógio no pg_cron). Nasce desligada: ligue em BlackJack → Admin.
   12. `0012_figurinhas_oficiais.sql` (álbum "Oficiais Bræts" com 126 figurinhas em 6 pacotes, rótulo para busca e o painel da figurinha). As imagens ficam em `public/figurinhas/oficiais/` e vão junto com o app.
3. Em **Authentication → URL Configuration**:
   - *Site URL*: o endereço do app (ex.: `https://braets.vercel.app`).
   - *Redirect URLs*: `https://SEU-ENDERECO/auth/callback` e `http://localhost:3000/auth/callback`.
4. Em **Authentication → Providers → Email**, deixe "Confirm email" desligado (o cadastro já cria a conta confirmada).
5. Para o e-mail de "Esqueci minha senha" sair do seu domínio, configure um SMTP em *Authentication → SMTP Settings* (o SMTP padrão do Supabase manda poucos e-mails por hora).

### 2. Variáveis

Copie `.env.example` para `.env.local` e preencha com os dados de *Project Settings → API* do Supabase.

`ANTHROPIC_API_KEY` é a chave da API da Anthropic, criada no [Console](https://platform.claude.com). Sem ela o app funciona, mas a análise de ocorrência e o "Perguntar à IA" respondem com falha (o caso fica salvo para decidir sem a IA).

### 3. Rodar no computador

```bash
npm install
npm run dev
```

Abra http://localhost:3000. Sem as variáveis do Supabase o app mostra a tela "Falta ligar o app ao Supabase".

### 4. Líder e Moderador SC

- **Líder** é o cargo de quem lidera a Família Braets (só uma pessoa). Ninguém mexe no perfil do Líder, e só ele passa a liderança.
- **Moderador SC** é quem modera o servidor oficial do Sunday City. Só ele vê a Moderação Servidor (regras, atualizações, ocorrências e casos). Ele também tem os poderes de Líder na família: aceitar a Lista de Espera, mudar cargos, desativar contas, cuidar de eventos e equipes. O cargo dele continua sendo de membro.
- **Ninguém dá nem tira o acesso de Moderador SC pelo app** (nem a Líder, nem o próprio Moderador SC). Só o dono do projeto muda isso, direto no banco, com o comando abaixo. No app, ninguém muda o cargo, rebaixa ou desativa um Moderador SC.

Hoje o Otta (`ottabraets`) é o Moderador SC. A Líder é outra pessoa.

Cada pessoa cria a conta pelo app (entra na Lista de Espera). Depois, no SQL Editor:

```sql
-- Moderador SC (Tier 0 = estágio):
update public.users
   set role = ACTIVE_MEMBER, server_mod_access = true, server_mod_tier = TIER_0
 where username = ottabraets;
-- Líder da família (o Moderador SC também pode aceitá-la pelo Admin e depois passar o cargo aqui):
update public.users set role = LEADER where username = usuario_da_lider;
```

Depois disso, promoções e cargos são feitos pela tela Admin; o acesso de Moderador SC, só pelo comando acima, pelo Líder.

### 5. Vercel

1. Importe o repositório e escolha **Root Directory = `web`**.
2. Cadastre as mesmas variáveis do `.env.local` (Production e Preview).
3. O `vercel.json` agenda `/api/cron/limpar-prints` uma vez por dia; a Vercel manda o `CRON_SECRET` sozinha.

## Moderação Servidor e IA

- Modelo `claude-opus-5-5`, esforço `high` na análise e `medium` nas perguntas; saída estruturada (Zod) com as 9 partes da RN20.
- **Fallback no servidor da API ligado** (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`): se o modelo recusar por um classificador de segurança, a própria API refaz o pedido num modelo adequado. Para desligar, remova `FALLBACK` em `src/lib/moderation/ai.ts`.
- Mesmo com as instruções, o servidor confere a sugestão contra o limite do tier (Tier 0: mute até 3 h; Tier 1: até 12 h) e troca por "Escalar" se passar.
- Os prints vão direto do celular para o bucket privado `mod-evidence/{seu-id}/…`, são lidos só por link assinado e apagados depois de 90 dias. O app nunca age no Discord.

## Diferenças em relação à especificação

- **Redefinição de senha** usa o fluxo do Supabase Auth (link por e-mail, uso único, 1 h). Por isso a tabela `password_reset_tokens` não existe; a checagem de nome de usuário + e-mail da RN00.3 continua na tela de nova senha.
- **Atualização 1.15**: o texto entrou na Consulta, mas as 20 imagens não, porque não estão no repositório. Adicione pelo botão **Editar** da página (as imagens vão para o bucket privado `mod-articles`).
