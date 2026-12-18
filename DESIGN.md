# Braets — Design Visual e de Interface

> Complementa a `ESPECIFICACAO.md` (regras de negócio). Aqui ficam a identidade visual, a navegação, as telas e os componentes. Onde houver conflito sobre **regra**, vale a especificação; este documento só decide **como a regra aparece na tela**.

| | |
|---|---|
| **Stack alvo** | Next.js (PWA) + Supabase · Tailwind CSS |
| **Direção visual** | "Pôr do sol na praia": as cores do mapa do jogo (noite roxa, sol dourado, mar turquesa) |
| **Tema padrão** | Escuro (tema claro como variação) |
| **Idioma** | pt-BR; datas e horas sempre no horário de Brasília |
| **Largura de referência** | 390 px (celular); em telas largas, coluna central de no máx. 480 px |
| **Mockups** | [Canvas com as telas](https://claude.ai/artifact/SThwXahnq6cDDWXhqGxTAX) (privado); fontes em `design-canvas/project/` |

---

## 1. Princípios

1. **Rápido com o jogo aberto.** O usuário alterna entre o jogo e o app. As ações mais frequentes ficam a no máximo 2 toques da abertura: marcar box, fazer check-in, confirmar presença, mandar mensagem.
2. **Uma mão só.** Navegação e botões principais na metade de baixo da tela. Toda navegação de seções fica na barra inferior, inclusive para a Lista de Espera.
3. **A ousadia fica num lugar só: a trilha de 20.** Os 20 boxes do ciclo viram um colar de contas (encontrado = mar, livre = contorno) que aparece na Início e no BOX. É o elemento que só este app tem; todo o resto fica quieto e disciplinado.
4. **O cargo molda a tela.** O que o usuário não pode fazer **não aparece**. Exceção: quando a regra depende de algo que o próprio usuário muda (gemas < 200, check-in em espera), o botão aparece desabilitado **com o motivo escrito**.
5. **Hierarquia sem kit de cards.** Só o que é o assunto principal da tela ganha painel (`uva`, raio 24). Listas usam linhas com divisória, não um card por item. Sombra só em folhas inferiores e na barra de confirmação do mapa.
6. **Texto de gente, não de sistema.** Rótulos em frase normal, sem caixa alta nem letras espaçadas, sem metadados colados com "·". Os números e as frases dizem o que o usuário precisa saber ("Você tem 185 gemas e precisa de 200").

### 1.1 Nome: Braets e Família Braets

São dois nomes com papéis diferentes. Usar o errado deixa o app frio onde deveria ser caloroso, ou falante onde deveria ser só uma marca.

| Nome | O que é | Onde usar | Exemplos |
|---|---|---|---|
| **Braets** | O **app** (o produto) | Logotipo em Lilita/sol na tela Entrar e na abertura do PWA; nome do ícone instalado; título da aba; remetente e assunto de e-mails do sistema; textos que falam do app como ferramenta | "Braets" (logotipo) · `<title>Entrar no Braets</title>` · "Braets: link para redefinir sua senha" |
| **Família Braets** | As **pessoas** (a comunidade que joga junto) | Frases sobre a comunidade: entrada, promoção, contagem de membros, sala geral do chat, liderança | "A Família Braets tem 42 membros" · "o Líder decide quando você entra na Família Braets" · sala do chat "Família Braets" · "Agora você faz parte da Família Braets!" (promoção) |

Regras:
- **No máximo uma vez por tela** o nome completo "Família Braets". Depois, na mesma tela, só "a família" ("Mensagem para a família", "Ninguém da família faz aniversário neste mês").
- **"Clã" não aparece na interface.** A palavra da casa é "família". (Nos documentos técnicos e no código o termo pode continuar.)
- **"Sunday City" só quando se fala do jogo**: "ID no jogo", "seu nick no Sunday City". Nunca como nome do app.
- O logotipo é só a palavra **Braets** em Lilita One, cor `sol`; não ganha ícone nem selo ao lado.

---

## 2. Tokens de design

Nomes prontos para virar variáveis CSS (`--sc-*`) e chaves do `tailwind.config`.

### 2.1 Cores — tema escuro (padrão)

A paleta sai do mapa do jogo. Cada cor tem **um papel**:

| Token | Nome | Hex | Papel |
|---|---|---|---|
| `noite` | Noite | `#140C2B` | Fundo da aplicação |
| `uva` | Uva | `#21153F` | Painel principal da tela, barra inferior, folhas, balões dos outros |
| `uva-clara` | Uva clara | `#2E1F55` | Campos, avatar sem foto, divisórias, botão secundário de fundo |
| `borda` | — | `#43306E` | Contorno de campos e de boxes livres |
| `roxo` | Roxo Sunday | `#7C3AED` | **Ação**: botão primário, aba ativa, meus balões no chat (texto branco) |
| `lilas` | Lilás | `#B794FF` | Links, botão de contorno, foco |
| `sol` | Sol | `#FFC83D` | **Recompensa e destaque**: pontos, contagem de boxes, check-in, criar evento, Líder (texto `tinta` sobre ele) |
| `tinta` | — | `#1A1033` | Texto sobre `sol` |
| `mar` | Mar | `#2CD3C4` | **Encontrado / ao vivo / confirmado**: boxes achados, "ao vivo", presença confirmada |
| `coral` | Coral | `#FF7A6B` | Texto de erro e ação destrutiva em lista |
| `coral-escuro` | — | `#C2362C` | Fundo de botão destrutivo (texto branco) |
| `texto` | — | `#F7F2FF` | Texto principal |
| `texto-2` | — | `#C2B6E2` | Texto secundário, rótulos |
| `texto-3` | — | `#9E92C4` | Dicas, metadados, placeholders |

Avisos (gemas abaixo de 200) usam `sol` **com ícone de cadeado**, nunca só a cor.

**Cor por cargo** (selo e anel do avatar):

| Cargo | Hex | Rótulo |
|---|---|---|
| `LEADER` | `#FFC83D` | Líder (com ícone de coroa) |
| `ADMIN` | `#FF9E6B` | Admin |
| `MODERATOR` | `#5CC8FF` | Moderador |
| `ACTIVE_MEMBER` | `#B794FF` | Membro |
| `WAITLIST` | `#A6A6BD` | Lista de Espera |

Selo = texto na cor cheia sobre a mesma cor a 16%. Sempre com o nome do cargo.

**Contraste conferido (WCAG AA, mínimo 4,5:1):**

| Par | Razão |
|---|---|
| `texto` sobre `noite` / `uva` / `uva-clara` | 17,1 / 15,4 / 13,2 |
| `texto-2` sobre `uva-clara` | 7,7 |
| `texto-3` sobre `uva-clara` (pior caso) | 5,1 |
| `lilas` sobre `uva-clara` | 6,0 |
| Branco sobre `roxo` | 5,7 |
| `tinta` sobre `sol` | 11,7 |
| `#0E2A33` sobre `mar` | 8,0 |
| Branco sobre `coral-escuro` | 5,4 |
| Cores de cargo, `sol`, `mar`, `coral` sobre `uva-clara` (pior: `coral` 5,7) | ≥ 5,7 |

### 2.2 Tema claro (variação)

| Token | Hex |
|---|---|
| `noite` | `#FBF8FF` |
| `uva` | `#FFFFFF` |
| `uva-clara` | `#F1EAFE` |
| `borda` | `#E2D6FB` |
| `texto` | `#1A1033` (17,1:1) |
| `texto-2` | `#4A3D6E` |
| `lilas` (links) | `#6D28D9` (6,8:1) |

No claro, `sol` e `mar` aparecem só como **fundo** (com `tinta`), nunca como texto.

### 2.3 Tipografia

| Papel | Fonte | Uso |
|---|---|---|
| Display | **Lilita One** (400) | Títulos de tela, nomes no perfil, números (pontos, "12 de 20", dias do calendário, boxes) |
| Texto | **Figtree** (400 / 600 / 700) | Todo o resto |

Lilita One tem o peso e o arredondado do letreiro do jogo; fica restrita a títulos e números para não cansar. Figtree é calma e lê bem pequena. Ambas no Google Fonts (`next/font/google`).

| Token | Tamanho / altura | Fonte |
|---|---|---|
| `display-xl` | 44–56 / 1,0 | Lilita — "12 de 20", saldo de pontos |
| `display` | 30–32 / 1,1 | Lilita — título da tela |
| `title` | 20–26 / 1,1–1,2 | Lilita — título de evento ou seção |
| `body-lg` | 17 / 1,4 | Figtree 700 — botões |
| `body` | 16 / 1,45–1,5 | Figtree 400 — texto padrão, mensagens |
| `small` | 14 / 1,4 | Figtree 600 — metadados, rótulos de campo |
| `caption` | 12–13 / 1,3 | Figtree 600/700 — barra inferior, horário no chat |

- **Sem caixa alta e sem `letter-spacing`** em rótulos.
- Números que mudam (contagens regressivas) usam `font-variant-numeric: tabular-nums`.
- Linhas de texto corrido com no máx. ~60 caracteres no celular (natural na coluna de 358 px).

### 2.4 Espaçamento, raios, sombras, ícones

- **Grade de 4 px:** `1=4`, `2=8`, `3=12`, `4=16`, `5=20`, `6=24`, `8=32`, `10=40`. Margem lateral: 16 px.
- **Raios por hierarquia** (não um raio para tudo): `12` campos · `14` blocos de data e botões pequenos · `16` botões · `24` painel principal da tela · `28` folhas inferiores · `full` avatares, selos, contas da trilha, boxes.
- **Sombra só onde há sobreposição:** folha inferior `0 -6px 28px rgba(0,0,0,.5)`; barra flutuante do mapa `0 6px 20px rgba(0,0,0,.45)`. Painéis e listas não têm sombra.
- **Foco:** `outline: 3px solid lilas; outline-offset: 2px` em todo elemento interativo.
- **Ícones:** Lucide, traço 2 px, 22 px na barra, 20 px em botões. Presentes usam ícones de traço coloridos (coração coral, estrela sol, gema lilás, concha mar, coroa sol).
- **Movimento:** só em resposta a uma ação ou dado ao vivo — pino caindo no mapa, conta da trilha preenchendo, folha subindo (250 ms, `cubic-bezier(.2,.8,.2,1)`). Nada de animação de entrada em cada seção. Respeitar `prefers-reduced-motion`.

---

## 3. Navegação e acesso por cargo

### 3.1 Barra inferior

```
┌──────────────────────────┐
│ Título da tela    (foto) │  ← foto abre "Meu perfil"
│                          │
│        conteúdo          │
│                          │
├──────────────────────────┤
│ (⌂)  ▭   ⬡   ▢   ⛉       │  ← aba ativa: pílula roxa atrás do ícone
│Início Mural BOX Social Admin
└──────────────────────────┘
```

| Cargo | Barra inferior | Tela após login |
|---|---|---|
| `LEADER`, `ADMIN`, `MODERATOR` | Início · Mural · BOX · Social · Admin | Início |
| `ACTIVE_MEMBER` | Início · Mural · BOX · Social | Início |
| `WAITLIST` | **Perfis · Chat · Aniversários · Meu perfil** (as seções da Social viram a barra) | Perfis |

- Aba ativa: ícone dentro de uma pílula `roxo` 56×32 com texto `texto` em 700; inativas em `texto-2`. Rótulos em frase normal.
- `WAITLIST` vê uma faixa fixa no topo, em `uva-clara`: **"Você está na Lista de Espera. Por enquanto dá para usar a parte social; o Líder decide quando você entra na Família Braets."**
- Endereço direto para Início/Mural/BOX/Admin sem permissão → vai para Perfis com o aviso "Essa área ainda não está liberada para você" (CA-04b).
- Mudança de cargo em tempo real: a barra troca na hora; se a tela atual deixou de ser permitida, o app leva para Perfis e explica (CA-17, CA-23).
- **Moderação Servidor (acesso específico, RN18):** não entra na barra inferior, que já tem 5 itens. Quem tem acesso vê um **escudo** no cabeçalho, à esquerda da foto, com `aria-label="Moderação Servidor"`. Quem não tem acesso não vê o escudo.

### 3.2 Seções da Social para os demais cargos

Para quem tem a barra principal, a aba **Social** abre Perfis, e as seções Chat, Aniversários e Meu perfil ficam em abas de pílula no topo da Social.

### 3.3 Mapa das rotas (Next.js App Router)

```
/(auth)/entrar
/(auth)/cadastro
/(auth)/esqueci-senha
/(auth)/redefinir-senha/[token]
/reativar
/(app)/inicio                 ← exige cargo ≠ WAITLIST
/(app)/mural                  ← exige cargo ≠ WAITLIST
/(app)/box                    ← exige cargo ≠ WAITLIST
/(app)/social                 ← Perfis
/(app)/social/perfil/[username]
/(app)/social/chat            ← sala da Família Braets + conversas privadas
/(app)/social/chat/[username]
/(app)/social/aniversarios
/(app)/admin                  ← LEADER, ADMIN, MODERATOR
/(app)/admin/equipes
/(app)/moderacao              ← só com server_mod_access (RN18); abre a Consulta
/(app)/moderacao/consulta/[slug]
/(app)/moderacao/ocorrencia   ← nova análise de prints
/(app)/moderacao/casos
/(app)/moderacao/casos/[id]
```

---

## 4. Telas

Cada tela lista: objetivo, esboço, estados e regras atendidas. As telas marcadas com ▣ estão desenhadas no canvas.

### 4.1 Conta

#### ▣ Entrar — RN00.2 · CA-00c
```
Braets                       ← Lilita 76, sol, alinhado à esquerda
Eventos, mapa dos boxes e a Família Braets, num lugar só.

E-mail ou nome de usuário  [            ]
Senha                      [         👁 ]
                        Esqueci minha senha
[            Entrar            ]

Ainda não tem conta? Criar conta
Quem chega entra na Lista de Espera até o Líder liberar.
```
- Erro de credencial: "E-mail, usuário ou senha não conferem." (não revela qual).
- Conta desativada → **Reativar**. Sucesso → Início (ou Perfis, se `WAITLIST`).

#### Cadastro — RN00, RN00.1 · CA-00a, b, d, e
- Uma tela rolável em dois blocos: **Você** (nome, data de nascimento, nome de usuário, e-mail, senha) e **No jogo** (nickname, ID do jogador — "o número que aparece no seu perfil do jogo").
- **Senha com checklist ao vivo:** 8 caracteres ou mais · uma letra maiúscula · um caractere especial. Cada item ganha ✓ em `mar` ao ser cumprido.
- Nome de usuário, e-mail, nickname e ID: aviso "Já tem alguém com esse …" no próprio campo, ao sair dele.
- "Criar conta" só fica ativo com tudo válido. Depois: "Pronto! Você entrou na Lista de Espera. A parte social já está liberada." → Perfis.

#### Esqueci minha senha — RN00.3 · CA-00f
- E-mail + "Enviar link". Depois, sempre: "Se esse e-mail tiver cadastro, o link chega em instantes e vale por 1 hora."

#### Redefinir senha — RN00.3 · CA-00g, h, i
- Nome de usuário, e-mail, senha nova (com checklist) e confirmação.
- Dados que não batem → "Esse nome de usuário e esse e-mail não são da mesma conta."
- Link usado ou expirado → "Este link não vale mais." + "Pedir um link novo".

#### Reativar perfil — RN00.2, RN00.4 · CA-00j, k
```
Seu perfil está desativado
Ao reativar, você volta com o mesmo cargo, pontos, equipe e histórico.
[   Reativar meu perfil   ]
Sair
```
- ⚠️ Provisório: se quem foi desativado pelo Líder não puder reativar sozinho, o botão some e o texto vira "A liderança desativou seu perfil. Fale com o Líder para voltar." (ver §9).

### 4.2 ▣ Início — RN01, RN02, RN03 · CA-01 a CA-04, CA-04b

```
Oi, NickExemplo                            (NE)
┌──────────────────────────────────────────┐
│ Ciclo da noite                Vira às 9h  │
│ 12 de 20                faltam 3h 12min   │  ← Lilita 48, sol
│ ●●●●●●●●●● ●●○○○○○○○○                     │  ← trilha de 20 (mar / contorno)
│ Abrir o mapa                              │
└──────────────────────────────────────────┘
Minhas gemas            [   185 ] [Salvar]
🔒 Com menos de 200 gemas você não consegue confirmar presença nos eventos.

A Família Braets tem 42 membros e 7 na lista de espera. Você joga na equipe Ases.

Próximas atividades
[sáb 30]  Torneio de pesca     20:00, 8 confirmados
[dom 01]  Corrida na praia     15:00, 3 confirmados
```
- **Painel do ciclo** é o destaque da tela (RN02 "Boxes do Ciclo"). Toque leva ao BOX. Cada conta se preenche ao vivo quando alguém marca um box.
- **Gemas:** campo numérico (Lilita), salva ao confirmar. Abaixo de 200 → borda `sol` + aviso com cadeado; some na hora ao passar de 200 (CA-02).
- **Membros, espera e equipe** (RN02) viram uma frase, não três cartões. Sem equipe: "Você ainda não está em uma equipe."
- **Agenda:** só eventos `OPEN` futuros, do mais próximo ao mais distante, em linhas com divisória. Vazio: "Nenhuma atividade marcada. Quando a staff criar um evento, ele aparece aqui."

### 4.3 ▣ Mural — RN04, RN05, RN06 · CA-05 a CA-08

```
Mural                              [+ Criar evento]   ← só staff, sol
┌──────────────────────────────────────────┐
│ Sábado, 30/11 às 20:00                 ⋯ │  ← ⋯ só LEADER/ADMIN
│ Torneio de pesca                          │
│ Encontro no píer às 19h50. Levar…         │
│ (LU)(MA)(RA) 8 confirmaram                │
│ [        Confirmar presença        ]      │
└──────────────────────────────────────────┘
──────────────────────────────────────────
Domingo, 01/12 às 15:00
Corrida na praia
```
- O próximo evento ganha o painel; os seguintes ficam como linhas.
- Horários no formato "Sábado, 30/11 às 20:00". Se o celular estiver em outro fuso, acrescenta "(horário de Brasília)".

**Estados da presença:**

| Situação | O que aparece |
|---|---|
| Aberto, gemas ≥ 200 | **Confirmar presença** (roxo) |
| Aberto, gemas < 200 | Botão desabilitado com cadeado + "Você tem 185 gemas e precisa de 200. Atualizar gemas" |
| Confirmado, antes da hora | Faixa `mar` "✓ Você vai" + "Cancelar presença" (link). A contagem vira "Você e mais 8 confirmaram" |
| Confirmado e gemas caíram para < 200 | Igual ao anterior, sem aviso (CA-06b) |
| Passou da hora | "O evento já começou. Não dá mais para confirmar nem cancelar." |
| Encerrado | Selo "Encerrado" + "A staff encerrou este evento. A lista de presença fica guardada." |

- "Cancelar presença" pede confirmação. O botão entra em carregamento no primeiro toque (não duplica — CA-06d).
- Toque nos avatares abre a lista completa de quem confirmou.
- **Criar evento:** folha com título, regras (obrigatório) e data e hora, rotulada "Horário de Brasília". Botão final: "Publicar evento"; toast: "Evento publicado".
- **⋯ (LEADER/ADMIN):** "Encerrar evento" (confirmação simples) e "Remover evento" (diálogo: "O evento e a lista de presença serão apagados de vez." botão `coral-escuro` "Remover evento").

### 4.4 Social — RN07, RN08, RN09, RN10, RN17 · CA-09 a CA-12c, CA-26

#### ▣ Perfis (desenhada na visão da Lista de Espera)
```
Perfis
┌──────────────────────────────────────────┐
│ 30 pontos           para mandar presentes │  ← Lilita, sol
│ [   Fazer check-in (+10 pontos)   ]       │  ← sol; ou desabilitado
└──────────────────────────────────────────┘     "Próximo check-in em 1h 24min"
[28 nov]  Hoje é aniversário da MarMoto
          Deixar um depoimento
Buscar pelo nick  [            ]
(KA) Kaiser          Líder
(LR) LunaRacer       Admin
…
```
- O check-in é a ação mais repetida da Social, por isso é o painel da tela (RN10, CA-12b, CA-12c).
- Aniversariante do dia aparece acima da lista com atalho para depoimento.

#### ▣ Perfil (estilo Orkut)
```
‹ Perfis
(LR)  LunaRacer                     ← Lilita 30
      [Admin] [Equipe Ases]
      ID no jogo 48213
[Mandar presente] [Mandar mensagem]
Presentes recebidos (12)        Ver todos
[♥][★][◆][🐚][♛]
Depoimentos (5)
“Melhor parceira de corrida da família…”
MarMoto, em 28/11
Escrever um depoimento
Visitaram este perfil
(MA)(RA)(NE)… até 10
```
- Depoimentos como citação (texto grande, autor e data embaixo), não como cartões.
- **"Apagar"** aparece só no meu perfil, em cada depoimento recebido (CA-11b).
- Visitantes: até 10, cada pessoa uma vez, mais recente primeiro (CA-10, CA-10b).
- **Meu perfil:** sem "Mandar presente/mensagem"; "Trocar foto"; no fim, "Desativar meu perfil" (link `coral`, confirmação). Para o Líder: "Passe a liderança para outra pessoa antes de desativar seu perfil." (CA-00m).
- Perfil de outra pessoa, visto pelo Líder: ⋯ com "Desativar perfil" (CA-00l).

#### Mandar presente (folha inferior)
- "Você tem 30 pontos" no topo; grade do catálogo com ícone, nome e custo. Itens acima do saldo ficam esmaecidos com "faltam 20 pontos".
- "Mandar presente" → o ícone voa para a vitrine; toast "Presente enviado para LunaRacer. Você ficou com 20 pontos." (CA-12).

#### Aniversários
- Lista em ordem de dia: bloco com dia (Lilita, sol) e mês abreviado, avatar e nick. **Nunca o ano.**
- Quem faz aniversário hoje fica no topo com "Deixar um depoimento".
- Vazio: "Ninguém da família faz aniversário neste mês."

### 4.5 ▣ Chat — RN16 · CA-27 a CA-29

- **Lista de conversas:** primeiro item fixo "Família Braets" (a sala geral); abaixo, conversas privadas pela última mensagem; "Nova conversa" abre os perfis.
- **Conversa:** meus balões à direita em `roxo`; dos outros à esquerda em `uva`. Na sala geral, acima de cada balão: "Kaiser, Líder" na cor do cargo. Horário dentro do balão. Separador "Hoje", "Ontem", "27/11".
- Topo: "Família Braets" + "18 pessoas online" em `mar`; se cair a conexão, "Reconectando…" em `sol`. Campo de texto: "Mensagem para a família".
- Abaixo do campo: "Mensagens enviadas ficam no histórico e não podem ser apagadas." Segurar um balão só oferece "Copiar".
- ⚠️ Provisório: ⋯ da conversa reserva espaço para "Bloquear" e "Denunciar" (ver §9).

### 4.6 ▣ BOX — RN11, RN12, RN13 · CA-13 a CA-15

```
Ciclo da noite  ● ao vivo          Vira às 9h
12 de 20                       faltam 3h 12min
┌──────────────────────────────────────────┐
│   mapa do jogo, pinos roxos numerados,    │
│   rota tracejada em sol, último pino      │
│   em sol, pino provisório tracejado       │
│ ┌──────────────────────────────────────┐ │
│ │ O box 7 estava aqui?  Mover [Marcar] │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
Qual box você encontrou?
(✓1)(✓2)(✓3)(✓4)(✓5)
(✓6)( 7)(✓8)(✓9)(10)
(✓11)(12)(✓13)(14)(✓15)
(✓16)(17)(18)(19)(20)
```
- **Mapa:** imagem do jogo com pinça para zoom e arrasto. Pinos `roxo` com número em Lilita; o mais recente em `sol`. **Rota** tracejada em `sol` com contorno escuro por baixo para ler sobre o mapa, na ordem em que os boxes foram achados.
- **Seletor 1–20 em grade 5 × 4** (botões de 44 px de altura e ~64 px de largura): livre = contorno `borda`; selecionado = `roxo`; encontrado = ✓ + número em `mar` sobre `mar` a 14%. Toque num encontrado mostra "Box 4: achado por RaioAzul às 21:14".
- **Marcar em 2 toques:** número → ponto no mapa → "Marcar". Toast: "Box 7 marcado".
- **Recusa do servidor:** o pino provisório some e aparece "O box 7 acabou de ser marcado por RaioAzul" ou "Os 20 boxes deste ciclo já foram marcados."
- **20 de 20:** a grade dá lugar a "Ciclo completo! O próximo começa às 21h."
- **Virada:** pinos saem do mapa, as contas da trilha esvaziam, aviso "Começou o ciclo da manhã".
- Um toque no mapa só marca se houver um box selecionado.
- ⚠️ Provisório: se o valor do box voltar ao escopo, entra como campo opcional na barra de confirmação (ver §9).

### 4.7 ▣ Admin — RN14, RN15 · CA-16 a CA-25b

Abas em pílula: **Membros 42** · **Na espera 7** · **Equipes**.

```
(TI) Tiziu                         [Promover] ⋯   ← Promover só para o Líder
     Tiago S., ID 77120
     Na fila desde 20/11
────────────────────────────────────────────
```
- Linhas com divisória; busca e filtro por cargo na aba Membros, onde cada linha mostra o selo do cargo.
- **⋯ abre folha** com as ações que o cargo de quem vê permite:

| Ação | LEADER | ADMIN / MODERATOR |
|---|---|---|
| Ver perfil | ✅ | ✅ |
| Mudar de equipe | ✅ | ✅ |
| Promover a Membro (Na espera) | ✅ | — |
| Mudar cargo (Membro / Moderador / Admin) | ✅ | — |
| Rebaixar para a Lista de Espera | ✅ | — |
| Passar a liderança | ✅ | — |
| Desativar perfil | ✅ | — |

Para ADMIN/MODERATOR as ações do Líder **não aparecem**; a folha termina com "Promover, mudar cargo, rebaixar, desativar e passar a liderança ficam com o Líder." (CA-18, CA-25b).

- **Mudar cargo:** folha com 3 opções, cada uma com uma linha do que libera ("Moderador: cria eventos e cuida das equipes").
- **Rebaixar / Desativar:** diálogo com o nome e o efeito ("Tiziu perde na hora o acesso a Início, Mural e BOX.").
- **Passar a liderança:**
  ```
  Passar a liderança para LunaRacer?
  LunaRacer vira o Líder da Família Braets e você deixa de ser Líder agora.
  Seu novo cargo: [ Admin ▾ ]            ← provisório (§9)
  Digite LunaRacer para confirmar: [__________]
  [ Passar a liderança ]                 ← sol, ativo só com o nick certo
  ```
- **Equipes:** lista com nome e número de membros; "Nova equipe". Dentro da equipe: renomear, membros com "Mudar de equipe", e "Excluir equipe" ("Os 6 membros ficam sem equipe.").
- **Acesso à Moderação Servidor (só o Líder, RN18):** na folha ⋯ de um membro, "Dar acesso à Moderação Servidor" abre a escolha do tier (Tier 0 a Tier 3, cada um com uma linha do limite: "Tier 0: advertência e mute de até 3 h"). Quem já tem acesso mostra "Mudar tier" e "Tirar acesso à Moderação Servidor" (diálogo: "Ana perde na hora o acesso ao módulo. Os casos dela continuam guardados.").

### 4.8 ▣ Moderação Servidor — RN18 a RN22 · CA-30 a CA-41

Abre pelo escudo do cabeçalho. Título "Moderação" com o selo do tier de quem vê ("Tier 0"). Abas em pílula: **Consulta** · **Ocorrência** · **Casos**. Uma faixa fixa abaixo das abas lembra: "Isto não age no Discord. A decisão é sua."

#### Consulta — RN19 · CA-33, CA-34
```
[ Buscar nas regras e atualizações      🔍 ]
[ Perguntar à IA ]                        ← contorno

Regras do servidor          8 seções  ›
Regras da moderação         tiers e escalonamento  ›
Atualização 1.15            Clubes e eventos  ›
```
- Busca mostra o trecho com a palavra em destaque e o nome da seção; um toque abre o trecho.
- **Perguntar à IA:** folha com campo "Qual é a dúvida do jogador?". A resposta vem com "Fonte: Atualização 1.15 › Ilha do Clube" como link. Sem resposta na Consulta: "Não encontrei isso nas regras nem nas atualizações."
- Página de seção: texto em Markdown, imagens em largura total com legenda; "Editar" no fim da página, e "Histórico" com as versões anteriores e "Restaurar".

#### Ocorrência — RN20 · CA-35 a CA-38
```
Prints da ocorrência (até 5)
[ + ] [img] [img]                         ← miniaturas 72 px, ✕ para tirar
O que aconteceu? (opcional)  [                 ]
ID do Discord do envolvido   [                 ]
O caso envolve você, um amigo ou parente?  ( ) Sim  (•) Não
[        Analisar        ]                ← primário; ativo com 1 print ou mais
```
- Enquanto analisa: "Analisando os prints…" com skeleton dos blocos do resultado.
- **Resultado:** um painel com selo de gravidade, depois os blocos na ordem da RN20, cada um com título curto:
  - **Gravidade:** selo com texto e cor: Nenhuma `texto-3`, Leve `mar`, Moderada `sol`, Grave `#FF9E6B`, Crítica `coral`. Nunca só a cor.
  - **O que você pode fazer:** a ação sugerida em destaque ("Advertência" ou "Escalar para Tier 2"), com a regra que justifica.
  - **Escalar:** quando houver, bloco com borda `sol` e o motivo ("Tudo além de mute de 3 h sai do Tier 0").
  - **Antes de decidir, confira:** lista curta.
  - **Mensagem para o jogador** e **Registro para o canal de provas:** cada um com botão "Copiar" (toast "Texto copiado").
  - **Confiança:** texto ("Confiança média: o print não mostra a mensagem anterior").
  - Rodapé fixo: "A decisão é sua. Isto é uma sugestão." + botão **Registrar decisão**.
- **Conflito de interesses = Sim:** em vez do resultado, "Este caso não deve ser decidido por você. Passe para um tier acima." + "Registrar como escalado".
- **IA recusou ou falhou:** "A IA não analisou este caso. Os prints ficaram salvos no caso." + "Tentar de novo" e "Decidir sem a IA".

#### Registrar decisão — RN21 · CA-39
- Folha com a ação (Nenhuma, Advertência, Mute, Apagar mensagens, Escalar), duração do mute (só até o limite do tier; acima aparece "Seu limite é mute de até 3 h. Registre como escalado."), para quem escalou, "Segui a sugestão da IA" (sim/não) e observação. Botão "Registrar decisão" → toast "Decisão registrada".

#### Casos — RN21, RN22 · CA-40, CA-41
```
[Todos] [Em análise] [Escalados] [Decididos]
(PL) PlayerName123                Escalado   ›
     Ameaça no #general, 17/12 às 21:14
```
- Busca por ID do Discord ou nick; no caso aberto, "Casos anteriores deste jogador" aparece no topo quando houver.
- Prints vencidos (90 dias): miniatura vira "Print apagado após 90 dias"; análise e decisão continuam.
- Sem acesso, nada disso aparece; endereço direto → Início com "Essa área não está liberada para você" (CA-30).

---

## 5. Componentes

| Componente | Detalhes |
|---|---|
| **Botão** | `primário` (roxo, branco) · `destaque` (sol, tinta — check-in, criar evento, presente, liderança) · `contorno` (lilás) · `link` · `destrutivo` (coral-escuro, branco). Altura 52 (44 dentro de listas e folhas). Carregando: spinner e sem novo toque. Desabilitado vem com o motivo escrito ao lado. |
| **Campo** | Rótulo acima em `small`, fundo `uva-clara`, borda `borda`, raio 12, altura 48–52. Foco: borda e contorno `lilas`. Erro: borda `coral` + frase abaixo. |
| **Painel** | `uva`, raio 24, padding 18–20, sem sombra. Um por tela, para o assunto principal. |
| **Linha de lista** | Avatar + texto + ação; divisória `uva-clara` de 1 px; altura mínima 44. |
| **Trilha de 20** | Grade de 10 colunas, contas redondas; encontrada = `mar`, livre = contorno `borda`. `role="img"` com "12 de 20 boxes encontrados". |
| **Bloco de data** | 48–52 px, `uva`, raio 14: dia da semana ou mês em Figtree 12, dia em Lilita 22. |
| **Selo de cargo** | Pílula, cor do cargo a 16% + texto na cor cheia; coroa só para Líder. |
| **Avatar** | 32 / 40 / 44 / 88 px, anel de 2–3 px na cor do cargo, iniciais sobre `uva-clara` sem foto. |
| **Abas em pílula** | Fundo `uva`, ativa em `roxo`. Usadas no Admin e nas seções da Social. |
| **Barra inferior** | `uva`, 80 px com área segura, até 5 itens; ativa com pílula roxa atrás do ícone. |
| **Folha inferior** | `uva`, raio 28 no topo, alça, véu `rgba(10,5,24,.62)` atrás. |
| **Diálogo de confirmação** | Título é a pergunta ("Remover o torneio de pesca?"), frase com a consequência, botão com o mesmo verbo do título. |
| **Toast** | Acima da barra, 3 s; usa o mesmo verbo da ação ("Publicar evento" → "Evento publicado"). |
| **Contagem regressiva** | "1h 24min" acima de um minuto, "42 s" no último; `tabular-nums`. |
| **Box 1–20** | Botão 44 px de altura em grade 5 × 4; estados livre / selecionado (`aria-pressed`) / encontrado (✓). |
| **Pino** | Gota de 28 px girada, borda clara, número em Lilita; último em `sol`; provisório tracejado. |
| **Balão de chat** | Meu (`roxo`, canto inferior direito reto) / outro (`uva`, canto inferior esquerdo reto); autor e cargo acima, na sala geral. |
| **Estado vazio** | Uma frase que diz o que fazer, com a ação quando houver. Sem ilustração genérica. |
| **Skeleton** | Blocos `uva-clara` no primeiro carregamento de cada lista. |

---

## 6. Padrões de interação e texto

- **Confirmar antes do irreversível:** remover evento, rebaixar, desativar perfil, excluir equipe, apagar depoimento, passar a liderança. Ações reversíveis (presença, check-in, mensagem) não pedem confirmação.
- **Otimista, mas o servidor manda:** a tela reage na hora; se o servidor recusar, desfaz e explica (box já marcado, limite de 20, gemas insuficientes, prazo de cancelamento).
- **Ao vivo:** dado que chega de outra pessoa entra com uma animação curta e única (pino cai, conta da trilha preenche, balão desliza).
- **Datas e horas:** "Sábado, 30/11 às 20:00" em eventos; "em 28/11" em depoimentos; "21:14" no chat; "28 nov" em aniversários. Horário de Brasília sempre; "(horário de Brasília)" quando o celular estiver em outro fuso.
- **Texto:** frase normal, voz ativa, verbo que diz o que acontece ("Publicar evento", "Marcar", "Passar a liderança"). A ação mantém o nome do botão ao toast. Erros dizem o que houve e como resolver, sem pedir desculpas. Nada de metadados unidos por "·".
- **PWA:** abertura em `noite` com o nome do app em Lilita/sol; aviso "Sem conexão. Mostrando o que já estava salvo." quando offline.

---

## 7. Acessibilidade

- Alvos de toque com no mínimo **44 px** (boxes 1–20 incluídos: 64 × 44 na grade 5 × 4).
- Contraste AA conferido para todos os pares (§2.1).
- Nada só por cor: cargo tem texto, box encontrado tem ✓, aviso de gemas tem cadeado e frase, "ao vivo" tem texto.
- Foco visível em lilás em todo elemento interativo.
- Elementos reais: `<button>`, `<a>`, `<input>` com `<label>`; botões só com ícone têm `aria-label`.
- Textos alternativos: avatares, pinos ("Box 7, marcado por RaioAzul às 21:14"), presentes (nome), trilha ("12 de 20 boxes encontrados").
- Contagens regressivas só são anunciadas quando mudam de estado (check-in liberado, ciclo virou).
- Layout aguenta fonte do sistema em até 130%.

---

## 8. Rastreabilidade — regras × telas

| Regra / critério | Onde aparece |
|---|---|
| RN00 · CA-00a, CA-00b, CA-00d | Cadastro; mensagem de entrada na Lista de Espera |
| RN00.1 · CA-00e | Checklist de senha (Cadastro e Redefinir) |
| RN00.2 · CA-00c | Entrar; destino por cargo |
| RN00.3 · CA-00f, CA-00g, CA-00h, CA-00i | Esqueci minha senha; Redefinir senha; link inválido |
| RN00.4 · CA-00j, CA-00k | Meu perfil › Desativar; tela Reativar |
| CA-00l | Perfil de outra pessoa › ⋯ do Líder; Admin › ⋯ |
| CA-00m | Meu perfil › Desativar (aviso para o Líder) |
| RBAC (§1 da especificação) | §3 Navegação; ações que não aparecem por cargo |
| RN01 · CA-01, CA-02 | Início › Minhas gemas; Mural › botão desabilitado com motivo |
| RN02 · CA-03 | Início › painel do ciclo (X de 20) e frase de membros, espera e equipe |
| RN03 · CA-04 | Início › Próximas atividades |
| CA-04b | Redirecionamento com aviso (§3.1) |
| RN04 · CA-05 | Mural › "Criar evento" só para staff |
| RN05 · CA-06, CA-06b, CA-06c, CA-06d, CA-06e | Mural › estados da presença |
| RN06 · CA-07, CA-08 | Mural › ⋯ Encerrar / Remover |
| RN07 · CA-09 | Barra da Lista de Espera (Perfis, Chat, Aniversários, Meu perfil) |
| RN08 · CA-10, CA-10b | Perfil › Visitaram este perfil |
| RN09 · CA-11, CA-11b | Perfil › Depoimentos; "Apagar" só no próprio perfil |
| RN10 · CA-12, CA-12b, CA-12c | Perfis › painel de check-in; folha Mandar presente |
| RN16 · CA-27, CA-28, CA-29 | Chat › sala geral, conversa privada, sem apagar |
| RN17 · CA-26 | Aniversários; destaque do dia em Perfis |
| RN11 · CA-13, CA-13b | BOX › grade 1–20 e marcação em 2 toques |
| RN12 · CA-14 | BOX › pinos ao vivo, rota, estado 20 de 20 |
| RN13 · CA-15 | BOX e Início › contagem para a virada; trilha esvazia no novo ciclo |
| RN14 · CA-16, CA-17, CA-18, CA-22, CA-23, CA-25, CA-25b | Admin › listas, folha de ações por cargo, passar a liderança |
| RN15 · CA-20, CA-21 | Admin › Equipes; equipe na Início e no perfil |
| RN18 · CA-30, CA-31, CA-32 | Escudo no cabeçalho; Admin › ⋯ do Líder › Dar / tirar acesso à Moderação Servidor |
| RN19 · CA-33, CA-34 | Moderação › Consulta (busca, Perguntar à IA, edição e histórico) |
| RN20 · CA-35 a CA-38 | Moderação › Ocorrência (envio, conflito de interesses, resultado em 9 blocos) |
| RN21 · CA-39, CA-40 | Moderação › Registrar decisão; Casos e casos anteriores |
| RN22 · CA-41 | Moderação › Casos (print apagado após 90 dias) |

---

## 9. Pontos em aberto que afetam o design

Pendências da `ESPECIFICACAO.md` §5. O design já reserva o espaço; tudo aqui é provisório até a decisão.

| Pendência | Impacto na interface | Como está no design |
|---|---|---|
| Moderação do chat | ⋯ da conversa e do balão | Espaço para "Bloquear" e "Denunciar", sem implementação |
| Papel do Moderador | O que o Moderador vê de diferente | Hoje: criar evento + Admin (listas e equipes) |
| Valor do box | Passo extra na marcação | Marcação em 2 toques sem valor; campo opcional pode entrar na barra de confirmação |
| Reativação após desativação pelo Líder | Tela Reativar | Botão para todos; variação "A liderança desativou seu perfil" já escrita |
| Cargo do ex-Líder | Diálogo de passar a liderança | Seletor de cargo com "Admin" como padrão |
| Provas em ferramenta externa | Ocorrência inteira | Tela desenhada; só usar com casos reais depois da confirmação do servidor oficial |
| Quem concede o acesso à Moderação | Folha ⋯ do Admin | Opção só para o Líder |
| Edição da Consulta | Botão "Editar" nas páginas | Visível para todos com acesso |

---

## 10. Histórico de revisões

**v4 (17/12/2026) — módulo Moderação Servidor**
- Novo módulo com acesso específico, fora da barra inferior: escudo no cabeçalho (§3.1), rotas `/moderacao` (§3.3) e tela 4.8 com Consulta, Ocorrência e Casos.
- Admin ganhou as ações do Líder para dar, mudar e tirar o acesso à Moderação Servidor.
- Mockup novo no canvas: `Moderacao.dc.html` (resultado da análise de uma ocorrência).

**v3 (28/11/2026) — nome do projeto**
- O app passa a se chamar **Braets**; a comunidade, **Família Braets** (regras de uso em §1.1).
- "Clã" saiu da interface; "Sunday City" ficou só para falar do jogo. Logotipo da tela Entrar passou a ser "Braets" em Lilita 76.

**v2 (28/11/2026) — revisão com a skill de front-end design**
- Paleta ganhou o **mar** (`#2CD3C4`) do mapa do jogo para "encontrado / ao vivo / confirmado", no lugar do verde genérico; cada cor passou a ter um papel único.
- Fontes trocadas: **Lilita One** (próxima do letreiro do jogo) + **Figtree**, no lugar de Fredoka + Nunito.
- Criada a **trilha de 20** como elemento de identidade, na Início e no BOX; a Início deixou os quatro cartões de número e passou a abrir com o ciclo.
- Fim do kit de cards: um painel por tela, listas em linhas, sombra só em sobreposições, raios por hierarquia.
- Rótulos sem caixa alta e sem letras espaçadas; metadados sem "·"; textos reescritos em voz ativa com o mesmo verbo do botão ao toast.
- Seletor de boxes passou de 10 × 2 para **5 × 4**: na versão anterior cada box tinha só ~32 px de largura, abaixo do mínimo de 44 px.
- Lista de Espera passou a ter as seções da Social na **barra inferior**, em vez de abas no topo (uso com uma mão).
- Corrigido o horário dentro do meu balão de chat (`#E9DDFF` sobre roxo dava 4,4:1, abaixo de AA; agora branco, 5,7:1). O botão destrutivo passou a `#C2362C` para combinar com o coral da nova paleta (5,4:1).
