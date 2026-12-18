# Braets — contexto para o Claude

App da Família Braets (clã do jogo Sunday City). Responder em **pt-BR**.

## Onde está
- Repositório: github.com/emersonrochaz/appbraets (branch `main`; `app-braets` já foi mesclada pelo PR #1)
- Produção: https://braets-phi.vercel.app (Vercel, time `braets`, **Root Directory = `web`**)
- Banco: Supabase, projeto `wtedogifnrqlivbvybhm`
- Docs de regras: `ESPECIFICACAO.md` (fonte da verdade), `DESIGN.md`, mockups em `design-canvas/project/`

## Stack (`web/`)
- Next.js 16.5 (App Router, React 19.3, TypeScript, Tailwind v4). Ler `web/AGENTS.md`: a API do Next 16 difere do que se conhece; `src/proxy.ts` substitui o middleware.
- Supabase (`@supabase/ssr`): Auth, Postgres com RLS e funções `security definer`, Storage (buckets `mod-evidence`, `mod-articles`), Realtime.
- Claude (`@anthropic-ai/sdk`, `claude-opus-5-5`) em `src/lib/moderation/ai.ts`, saída estruturada com Zod.
- Migrations em `web/supabase/migrations/` (0001 schema, 0002 seed, 0003 cron do ciclo BOX 9h/21h, 0004 Moderador SC). `setup_completo.sql` junta tudo.
- Cron Vercel diário: `/api/cron/limpar-prints` (apaga prints com mais de 90 dias).
- Variáveis: ver `web/.env.example`.

## Módulos e rotas
`/inicio` · `/mural` · `/box` · `/social` (+ chat, aniversarios, eu, perfil) · `/admin` (+ equipes) · `/moderacao` (Consulta, ocorrência, casos) · auth em `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`.

## Regras-chave
- Cargos: LEADER (um só), ADMIN, MODERATOR, ACTIVE_MEMBER, WAITLIST (só Social).
- **Moderador SC** = `server_mod_access = true` (+ tier 0–3). Tem poderes de Líder (`has_leader_powers()`), só é concedido direto no banco. Hoje: `ottabraets`.
- Permissões sempre validadas no banco, não só na tela. Horários sempre em `America/Sao_Paulo`.
- Mobile-first (390 px), PWA para iPhone: respeitar safe areas (ver `globals.css`, `bottom-nav.tsx`, `(app)/layout.tsx`).

## Onde paramos (17/12/2026)
Últimos commits: ajustes de safe area do iPhone (ilha dinâmica, barra de gestos, barra inferior encostando na borda, faixa abaixo da barra com a cor da barra).

Em 18/12: rodapé no iPhone (fundo do html = cor da barra + ViewportFix), loading.tsx nos módulos, getClaims no lugar de getUser, migration 0005 (foto de perfil, Ro Líder, Otta Admin).

Pendências conhecidas: imagens da Atualização 1.15 na Consulta; itens "Em aberto" do `README.md` (moderação do chat, reativação de perfil, cargo do ex-Líder etc.).
