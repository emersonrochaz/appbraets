<div align="center">

# ☀️ Braets

**O app da Família Braets: comunidade e gestão do nosso clã no Sunday City.**

Eventos, caça aos boxes, perfis estilo Orkut, presentes e chat num PWA feito para usar no celular com o jogo aberto.

`Next.js (PWA)` · `Supabase` · `Tailwind CSS` · `pt-BR` · `America/Sao_Paulo`

</div>

---

## O que é

O Braets organiza a vida do clã fora do jogo. Cada membro tem perfil, junta pontos com check-in, manda presentes, deixa depoimentos e conversa no chat. A staff cria eventos, gerencia as equipes BlackJack e acompanha quem está na fila para entrar. E todo mundo marca no mapa os **20 boxes** de cada ciclo, em tempo real.

> **Braets** é o app. **Família Braets** são as pessoas. **Sunday City** é o jogo.

## Status

📐 **Fase de especificação e design.** As regras de negócio, o banco de dados, a identidade visual e os mockups das telas estão prontos. O código ainda não começou.

## Módulos

| | Módulo | O que faz |
|---|---|---|
| 🏠 | **Início** | Painel com gemas, membros ativos, lista de espera, boxes do ciclo (`X / 20`), equipe BlackJack e agenda dos próximos eventos |
| 📌 | **Mural** | Eventos criados pela staff. Para confirmar presença é preciso ter **200 gemas ou mais**, e dá para cancelar até a hora do evento |
| 🗺️ | **BOX** | Mapa do jogo com os boxes 1 a 20: marca o box encontrado, o pino aparece para todos e a rota liga os pontos. O ciclo vira às **09:00** e às **21:00** (horário de Brasília) |
| 💬 | **Social** | Perfis com visitantes recentes, depoimentos, vitrine de presentes, check-in (+10 pts a cada 2 h), aniversariantes do mês e chat (sala geral + conversa privada) |
| 🛡️ | **Admin** | Listas de membros e de espera, promoção, troca de cargo, transferência de liderança e equipes BlackJack |
| ⚖️ | **Moderação Servidor** | Só com acesso específico. Consulta rápida das regras e das atualizações do jogo, análise de prints de ocorrências do servidor oficial com ajuda de IA e registro das decisões. Sugere, mas não age no Discord |

## Cargos

| Cargo | Acesso |
|---|---|
| 👑 **Líder** | Tudo. Existe **só um**. É o único que promove, rebaixa, muda cargos, transfere a liderança e desativa o perfil de outras pessoas |
| **Admin** | Cria, encerra e remove eventos; consulta as listas; gerencia equipes BlackJack |
| **Moderador** | Cria eventos; consulta as listas; gerencia equipes BlackJack |
| **Membro Ativo** | Início, Mural, BOX e Social |
| **Lista de Espera** | Só a Social. Todo cadastro novo começa aqui até o Líder promover |

Toda permissão é validada no servidor, e não só escondendo o botão na tela.

O módulo **Moderação Servidor** não depende do cargo: só o Líder dá o acesso, junto com o tier da pessoa na moderação do servidor oficial (Tier 0 a Tier 3).

## Identidade visual

"Pôr do sol na praia": as cores do mapa do jogo. O tema padrão é escuro.

| | Token | Hex | Papel |
|---|---|---|---|
| 🟪 | `noite` | `#140C2B` | Fundo |
| 🟪 | `uva` | `#21153F` | Painéis e barra inferior |
| 🟣 | `roxo` | `#7C3AED` | Ação principal |
| 🟡 | `sol` | `#FFC83D` | Recompensa, pontos, Líder |
| 🩵 | `mar` | `#2CD3C4` | Encontrado, ao vivo, confirmado |
| 🔴 | `coral` | `#FF7A6B` | Erro e ação destrutiva |

Tipografia: **Lilita One** nos títulos e números, **Figtree** no resto do texto. O destaque visual do app é a **trilha de 20**: os boxes do ciclo aparecem como um colar de contas que se enche conforme vão sendo encontrados.

## Documentação

| Arquivo | Conteúdo |
|---|---|
| [`ESPECIFICACAO.md`](ESPECIFICACAO.md) | Regras de negócio (RN), critérios de aceite (CA), modelagem do banco e diretrizes técnicas. **É a fonte da verdade das regras** |
| [`DESIGN.md`](DESIGN.md) | Tokens de design, navegação por cargo, rotas do App Router, telas e componentes |
| [`design-canvas/project/`](design-canvas/project/) | Mockups das telas: Login, Início, Mural, Box, Perfil, Chat, Waitlist, Admin |
| `Regras_de_Negocio_App_Cla_Sunday_City.pdf` | Documento original de regras (v1.0) |
| `Modelagem_BD_e_Criterios_Aceite_Sunday_City.pdf` | Documento original de banco e critérios de aceite |
| `mapa_localização_box_sundaycity.webp` | Mapa do jogo usado na aba BOX |

> Quando os PDFs e a `ESPECIFICACAO.md` discordam, vale a especificação, porque ela já inclui as respostas do QA.

## Diretrizes técnicas

- **Fuso horário no servidor:** eventos, check-in, virada de ciclo e aniversariantes sempre em `America/Sao_Paulo`, nunca pelo relógio do celular.
- **Tempo real:** mapa BOX, contadores da Início e chat (Supabase Realtime).
- **Concorrência no banco:** o limite de 20 boxes, um box por ciclo e uma presença por pessoa são garantidos por constraints ou transações.
- **Mobile-first:** coluna de referência de 390 px, ações principais na metade de baixo da tela e no máximo 2 toques para o que se usa mais.

## Em aberto

- Moderação do chat (bloquear, denunciar, silenciar)
- O que o Moderador modera, se ele não apaga depoimentos nem mensagens
- Se cada box precisa ter valor ou recompensa, além do número e da posição
- Quem pode reativar um perfil desativado pelo Líder
- Que cargo o ex-Líder assume depois de transferir a liderança
- Se o servidor oficial do Sunday City permite enviar prints de ocorrências para o app e para a IA
- Quem concede o acesso à Moderação Servidor e quem edita a Consulta

---

<div align="center"><sub>Feito pela Família Braets, para a Família Braets ☀️</sub></div>
