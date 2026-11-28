# App Clã Sunday City — Especificação Consolidada

> Consolida os documentos `Regras_de_Negocio_App_Cla_Sunday_City.pdf` (v1.0, escopo inicial) e `Modelagem_BD_e_Criterios_Aceite_Sunday_City.pdf`, com as respostas do QA às lacunas encontradas. Onde o QA mudou o que estava no PDF, vale o que está aqui.

| | |
|---|---|
| **Projeto** | App Comunidade & Gestão de Clã (Sunday City) |
| **Versão** | 1.0 (Escopo Inicial) |
| **Referências UI/UX** | Orkut, Instagram, WhatsApp, Twitter (X) |
| **Fuso horário base** | Horário de Brasília — `America/Sao_Paulo` (UTC-3) |
| **Plataforma** | Mobile-first (PWA) |

Aplicação social e operacional para organizar um clã no jogo **Sunday City**. Telas, botões e ações são liberados pelo cargo do usuário.

---

## 0. Conta: cadastro, login, senha e desativação

**RN00 — Cadastro de usuário**
- Campos do formulário (todos obrigatórios):
  - Nome
  - Data de nascimento
  - Nome de usuário (único, escolhido pelo próprio usuário)
  - E-mail (único)
  - Senha
  - Nickname do jogo (único)
  - Tag do jogo — é o **ID do jogador no jogo** (único)
- Todo usuário novo entra com cargo **`WAITLIST`** (Lista de Espera / convidado). Só o Líder o promove (RN14).
- O grupo BlackJack **não** é informado no cadastro; quem define é a staff (RN15).

**RN00.1 — Regra de senha**
- Pelo menos **8 caracteres**, **1 letra maiúscula** e **1 caractere especial**.
- Guardada apenas como hash (ex.: bcrypt/argon2), nunca em texto puro.
- Vale no cadastro e na redefinição de senha.

**RN00.2 — Login**
- Login com **e-mail ou nome de usuário** + senha.
- Conta desativada, ao entrar, vê apenas a tela para **reativar o perfil** (RN00.4); não acessa o resto do app.
- Depois do login: `WAITLIST` cai direto na Aba Social; os demais cargos caem na Página Início.

**RN00.3 — Esqueci minha senha**
1. Na tela de login, o usuário clica em "Esqueci minha senha" e informa o e-mail.
2. O sistema envia por e-mail um **link de redefinição**.
3. Na página do link, o usuário informa **nome de usuário**, **e-mail** e a **senha nova**.
4. Validação: nome de usuário e e-mail precisam ser do mesmo cadastro. Se não baterem, a troca é recusada.
5. A senha nova segue a RN00.1.
- O link vale uma única vez e expira (sugestão: 1 hora).

**RN00.4 — Desativação de perfil**
- Não existe exclusão de conta: o perfil é **desativado**.
- O **dono do perfil** pode desativar e **reativar** o próprio perfil quando quiser.
- O **Líder** pode desativar o perfil de outra pessoa (resposta anterior do QA — ver pendência sobre reativação).
- O **Líder não pode desativar o próprio perfil** enquanto for Líder: antes precisa transferir a liderança para outra pessoa (RN14).
- Perfil desativado: some das listas, contadores e da Aba Social. Ao entrar, só vê a opção de reativar. O histórico (depoimentos, presentes, presenças, mensagens) fica guardado no banco.
- Ao reativar, o perfil volta com o mesmo cargo, pontos, equipe e histórico de antes.
- Desativação pede confirmação.

**Critérios de aceite**
- **CA-00a** Cadastro com todos os campos preenchidos cria o usuário; faltando qualquer campo, o cadastro é recusado.
- **CA-00b** Nome de usuário, e-mail, nickname ou tag do jogo já usados → cadastro recusado com mensagem.
- **CA-00c** Login com e-mail + senha e com nome de usuário + senha funcionam; senha errada → acesso negado.
- **CA-00d** Usuário recém-cadastrado fica com cargo `WAITLIST`, entra na contagem da Lista de Espera e cai na Aba Social após o login.
- **CA-00e** Senha com menos de 8 caracteres, sem maiúscula ou sem caractere especial → recusada (no cadastro e na redefinição).
- **CA-00f** "Esqueci minha senha" envia o link para o e-mail cadastrado.
- **CA-00g** Na redefinição, nome de usuário + e-mail do mesmo cadastro → senha trocada; login com a nova senha funciona.
- **CA-00h** Na redefinição, nome de usuário e e-mail que não batem → troca recusada.
- **CA-00i** Link já usado ou expirado → não permite redefinir.
- **CA-00j** Usuário desativa o próprio perfil → some da Aba Social e dos contadores; ao entrar de novo, só vê a opção de reativar.
- **CA-00k** Usuário reativa o próprio perfil → volta a aparecer com o mesmo cargo, pontos, equipe e histórico.
- **CA-00l** Líder desativa o perfil de outro usuário → mesmo efeito do CA-00j. Admin, Moderador e Membro Ativo não conseguem desativar perfil de outra pessoa.
- **CA-00m** Líder tenta desativar o próprio perfil sem ter transferido a liderança → recusado com mensagem.

---

## 1. Cargos e permissões (RBAC)

| Cargo | Enum (`users.role`) | Permissões |
|---|---|---|
| Líder | `LEADER` | **Existe só 1.** Tudo: único que promove, rebaixa, altera cargo, transfere a liderança e desativa perfis de outros; criar/encerrar/remover eventos; marcar boxes; equipes BlackJack. |
| Administrador | `ADMIN` | Criar/encerrar/remover eventos; consultar membros e lista de espera; gerir equipes BlackJack; uso completo de Social e BOX. |
| Moderador | `MODERATOR` | Criar eventos no Mural; consultar membros e lista de espera; gerir equipes BlackJack + tudo de Membro Ativo. |
| Membro Ativo | `ACTIVE_MEMBER` | Início; Mural (confirmar e cancelar presença, se gemas ≥ 200); Social completa; BOX. |
| Lista de Espera / Convidado | `WAITLIST` | **Só a Aba Social:** tem o próprio perfil, vê os perfis, manda presentes, escreve depoimentos e usa o chat. Não acessa Início, Mural, BOX nem Administração. |

### Matriz rápida

| Ação | LEADER | ADMIN | MODERATOR | ACTIVE_MEMBER | WAITLIST |
|---|:-:|:-:|:-:|:-:|:-:|
| Página Início | ✅ | ✅ | ✅ | ✅ | ❌ |
| Ver eventos / Mural | ✅ | ✅ | ✅ | ✅ | ❌ |
| Criar evento | ✅ | ✅ | ✅ | ❌ | ❌ |
| Encerrar / remover evento | ✅ | ✅ | ❌ | ❌ | ❌ |
| Confirmar / cancelar presença (gemas ≥ 200 para confirmar) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Aba Social: ver perfis, aniversariantes | ✅ | ✅ | ✅ | ✅ | ✅ |
| Escrever depoimento / check-in / mandar presente / chat | ✅ | ✅ | ✅ | ✅ | ✅ |
| Apagar depoimento | só os recebidos no próprio perfil | idem | idem | idem | idem |
| Aba BOX (ver e marcar) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Módulo Administração (consulta das listas) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Gerir equipes BlackJack | ✅ | ✅ | ✅ | ❌ | ❌ |
| Promover Lista de Espera → Membro Ativo | ✅ | ❌ | ❌ | ❌ | ❌ |
| Alterar cargo (Membro Ativo / Moderador / Admin) | ✅ | ❌ | ❌ | ❌ | ❌ |
| Rebaixar para a Lista de Espera | ✅ | ❌ | ❌ | ❌ | ❌ |
| Transferir a liderança | ✅ | ❌ | ❌ | ❌ | ❌ |
| Desativar perfil de outra pessoa | ✅ | ❌ | ❌ | ❌ | ❌ |
| Desativar / reativar o próprio perfil | ❌¹ | ✅ | ✅ | ✅ | ✅ |

¹ O Líder só desativa o próprio perfil depois de transferir a liderança.

---

## 2. Regras de negócio e critérios de aceite por módulo

### Módulo 1 — Página Início (Dashboard) — *não acessível para `WAITLIST`*

**RN01 — Gemas e trava de participação (mínimo 200)**
- Campo numérico editável com a quantidade atual de gemas (`users.gems_count`).
- Se `gems_count < 200`: botão de confirmar presença **desabilitado**, com mensagem da exigência mínima.

**RN02 — Painel de indicadores**
- **Membros Ativos:** total em tempo real com cargo ativo (inclui staff), só perfis ativos.
- **Lista de Espera:** total com `WAITLIST`, só perfis ativos.
- **Boxes do Ciclo:** progresso `X / 20` do ciclo vigente.
- **Grupo BlackJack:** equipe do usuário logado (definida pela staff — RN15). Sem equipe → "Sem equipe".

**RN03 — Calendário de próximas atividades**
- Agenda cronológica dos eventos criados pela staff.
- Eventos `CLOSED` ou com data/hora passada somem da listagem.

**Critérios de aceite**
- **CA-01** 199 gemas → botão de confirmar presença bloqueado.
- **CA-02** Atualizar para 200 gemas → botão habilitado imediatamente.
- **CA-03** Exibe corretamente: total ativos, total lista de espera, `X / 20` e grupo BlackJack.
- **CA-04** Calendário mostra só eventos futuros `OPEN`, do mais próximo ao mais distante.
- **CA-04b** Usuário `WAITLIST` que tenta abrir a Página Início (inclusive pelo endereço direto) é levado à Aba Social.

---

### Módulo 2 — Aba Mural (Eventos) — *não acessível para `WAITLIST`*

**RN04 — Cadastro de eventos (staff)**
- Só `LEADER`, `ADMIN`, `MODERATOR` veem a opção de criar.
- Obrigatórios: título, descrição/regras, data e hora (Brasília). Descrição também `NOT NULL` no banco.

**RN05 — Confirmação e cancelamento de presença**
- Para membros ativos e staff.
- Para **confirmar**: evento `OPEN` **e** `gems_count >= 200`.
- A confirmação **continua valendo** mesmo que depois o usuário baixe as gemas para menos de 200.
- O membro pode **cancelar** a própria presença **até a hora do evento** (`scheduled_at`), desde que o evento esteja `OPEN`.
- Cada pessoa confirma no máximo uma vez por evento.
- O card do evento lista quem confirmou.

**RN06 — Encerrar e remover**
- **Encerrar** (`LEADER`, `ADMIN`): status → `CLOSED`; bloqueia novas confirmações e cancelamentos; mantém histórico.
- **Remover** (`LEADER`, `ADMIN`): exclusão permanente, com janela de confirmação (cascade em `event_attendances`).

**Critérios de aceite**
- **CA-05** LEADER/ADMIN/MODERATOR veem o formulário; Membro Ativo não.
- **CA-06** Membro ativo com ≥ 200 gemas confirma e aparece na lista do evento.
- **CA-06b** Depois de confirmar, o membro baixa as gemas para 150 → continua na lista do evento.
- **CA-06c** Membro cancela a presença antes da hora do evento → sai da lista; pode confirmar de novo se ainda tiver ≥ 200 gemas.
- **CA-06e** Depois da hora do evento, a opção de cancelar não aparece e o servidor recusa o cancelamento.
- **CA-06d** Tentar confirmar duas vezes o mesmo evento → não duplica o nome na lista.
- **CA-07** Só LEADER/ADMIN encerram; após encerrado ninguém confirma nem cancela.
- **CA-08** Só LEADER/ADMIN excluem evento (some do mural e do calendário).

---

### Módulo 3 — Aba Social (Perfis, Depoimentos, Presentes, Chat, Aniversariantes) — *acessível para todos os cargos*

**RN07 — Acesso**
- Todos os usuários com perfil ativo, inclusive `WAITLIST`, acessam a Aba Social e veem os perfis.
- Para `WAITLIST`, a Aba Social é a única parte do app disponível.

**RN08 — Perfil e visitantes (estilo Orkut)**
- Perfil exibe: foto, nickname, cargo, grupo BlackJack, vitrine de presentes, mural de depoimentos, visitantes recentes.
- Cada abertura do perfil de **outra** pessoa grava visitante + data/hora. Visita ao próprio perfil não conta.
- **Visitantes recentes:** mostra os **10 mais recentes**, cada pessoa **uma única vez** (vale a visita mais recente dela).

**RN09 — Depoimentos públicos**
- Qualquer usuário escreve depoimento no perfil de outro.
- Os depoimentos ficam visíveis para todos que acessam a Aba Social.
- **Só o dono do perfil que recebeu** pode apagar um depoimento. Ninguém mais (nem Líder, Admin ou Moderador).

**RN10 — Check-in e presentes**
- Cada check-in soma **10 pontos** em `checkin_points`.
- Vale para todos os cargos, inclusive `WAITLIST` (o convidado precisa de pontos para mandar presentes).
- **1 check-in a cada 2 horas**, contadas a partir do último → no máximo **12 check-ins (120 pontos) em 24 horas**.
- O botão mostra quanto tempo falta para o próximo check-in.
- Pontos trocados por presentes virtuais enviados a outros usuários.
- Presente mais barato do catálogo inicial: **10 pontos**. Ao enviar, debita do remetente e o item aparece na vitrine do destinatário.

**RN16 — Chat** *(escopo novo, definido pelo QA)*
- Todos os usuários da Aba Social, inclusive `WAITLIST`, podem usar o chat.
- Dois formatos:
  - **Sala geral** do clã, onde todos conversam.
  - **Conversa privada** entre duas pessoas.
- Mensagens chegam em tempo real.
- **Mensagens não são apagadas:** o histórico fica guardado e ninguém tem opção de apagar.
- Moderação (bloquear usuário, denunciar mensagem) ainda está em aberto.

**RN17 — Aniversariantes do mês**
- A Aba Social lista os usuários ativos que fazem aniversário no mês atual (pela data de nascimento), em ordem de dia.
- Mostra **só dia e mês**, nunca o ano.

**Critérios de aceite**
- **CA-09** Usuário `WAITLIST` acessa a Aba Social, vê os perfis, manda presente, escreve depoimento e usa o chat.
- **CA-10** A abre perfil de B → A aparece (nome/foto) nos visitantes recentes de B.
- **CA-10b** A visita B três vezes → A aparece uma vez só. Com 11 visitantes diferentes, só os 10 mais recentes aparecem.
- **CA-11** A escreve depoimento para B → qualquer usuário vê no perfil de B.
- **CA-11b** B apaga um depoimento recebido → some do perfil. O autor, o Líder, Admin e Moderador não veem a opção de apagar.
- **CA-12** Após um check-in (+10 pts), usuário envia presente de 10 pts; saldo −10 e presente aparece no perfil do destinatário.
- **CA-12b** Novo check-in antes de completar 2 horas do anterior → bloqueado; com 2 horas ou mais → liberado (+10 pts).
- **CA-12c** Usuário `WAITLIST` faz check-in e recebe 10 pontos.
- **CA-26** Usuário nascido no mês atual aparece na lista de aniversariantes, só com dia e mês; nascido em outro mês, não aparece.
- **CA-27** Mensagem enviada na sala geral aparece para todos os conectados sem recarregar a página.
- **CA-28** Mensagem enviada em conversa privada aparece só para as duas pessoas da conversa.
- **CA-29** Nenhum usuário (nem o Líder) tem opção de apagar mensagem; o histórico continua disponível depois de sair e voltar.

---

### Módulo 4 — Aba BOX (Mapa e ciclos) — *não acessível para `WAITLIST`*

**RN11 — Contador de boxes 1 a 20**
- Cada ciclo tem **20 boxes**, numerados de **1 a 20**, mostrados como uma lista/contador.
- Quando acha um box no jogo, o membro **seleciona o número do box** na lista e toca no ponto do mapa onde ele estava.
- O box passa a aparecer como **"Encontrado"** na lista e ganha um pino no mapa.
- O sistema salva: número do box, coordenadas (X, Y), data/hora do registro e quem marcou.
- Cada número só pode ser marcado uma vez por ciclo.
- Ao chegar em 20 encontrados, novas marcações ficam bloqueadas. O servidor garante o limite mesmo com duas pessoas marcando ao mesmo tempo.

**RN12 — Visibilidade global e rota**
- Pino (com o número do box) visível imediatamente para todos os membros.
- O mapa mostra os boxes do ciclo atual e traça a **rota** ligando os pontos na ordem em que foram encontrados.

**RN13 — Virada automática de ciclo**
- Cron no servidor, estritamente em `America/Sao_Paulo`.
- Ciclo da manhã começa às **09:00** e dura até o início do ciclo da noite; ciclo da noite começa às **21:00** e dura até as 09:00 do dia seguinte. O ciclo só vira quando chega o início do próximo.
- Na virada, apaga todas as marcações e rotas do ciclo encerrado; os 20 boxes voltam a "não encontrado" e o contador volta a `0 / 20`.

**Critérios de aceite**
- **CA-13** Membro seleciona o box 7 e marca no mapa → box 7 aparece como "Encontrado" e o pino aparece para todos os conectados.
- **CA-13b** Tentar marcar de novo um box já encontrado no mesmo ciclo → recusado.
- **CA-14** Rota conecta os boxes na ordem em que foram encontrados; novas marcações bloqueadas em `20 / 20`, inclusive com marcações simultâneas.
- **CA-15** Às 09:00 e 21:00 (Brasília) tudo é apagado e o contador volta a `0 / 20`. Às 00:00 nada muda.

---

### Módulo 5 — Administração — *`LEADER`, `ADMIN` e `MODERATOR`*

Concentra a gestão de membros. ADMIN e MODERATOR consultam as listas e gerem as equipes BlackJack; as ações sobre cargos e desativação de outras pessoas são exclusivas do `LEADER`.

**RN14 — Listas, promoção e gestão de cargos**
- Duas listas: **Membros** (`LEADER`, `ADMIN`, `MODERATOR`, `ACTIVE_MEMBER`) e **Lista de Espera** (`WAITLIST`). Só perfis ativos.
- Cada linha mostra pelo menos: nickname, tag do jogo, nome, data de cadastro e cargo.
- Só o `LEADER` pode:
  - **Promover** da Lista de Espera para `ACTIVE_MEMBER`.
  - **Alterar cargo** entre `ACTIVE_MEMBER`, `MODERATOR` e `ADMIN`.
  - **Rebaixar** para a Lista de Espera — o usuário perde na hora o acesso a Início, Mural e BOX.
  - **Desativar** o perfil de outra pessoa (RN00.4).
  - **Transferir a liderança** para outro membro (por meio de promoção).
- **Existe só 1 Líder.** A única forma de alguém virar `LEADER` é a transferência feita pelo Líder atual. A troca acontece de uma vez: o novo Líder assume e o anterior deixa de ser Líder no mesmo instante.
- Só depois de transferir a liderança o ex-Líder pode desativar o próprio perfil.
- Toda alteração atualiza os contadores da Início na hora.
- O servidor recusa essas ações feitas por quem não é `LEADER`.

**RN15 — Equipes BlackJack**
- A staff (`LEADER`, `ADMIN`, `MODERATOR`) pode fazer qualquer alteração nas equipes: criar, renomear, excluir e mover usuários entre equipes.
- Um usuário pertence a no máximo uma equipe. O usuário não escolhe a própria equipe.
- Excluir uma equipe deixa os usuários dela sem equipe ("Sem equipe").
- A equipe aparece na Página Início (RN02) e no perfil (RN08).

**Critérios de aceite**
- **CA-16** Staff abre o módulo Administração e vê as duas listas; Membro Ativo e Lista de Espera não veem o módulo.
- **CA-17** Líder promove um usuário da Lista de Espera → ele entra em Membros, ganha acesso a Início, Mural e BOX, e os contadores mudam na hora.
- **CA-18** ADMIN e MODERATOR não veem as ações de cargo e desativação; pedido direto à API feito por eles é recusado.
- **CA-20** Staff cria, renomeia e exclui uma equipe e move um usuário entre equipes → a mudança aparece na Início e no perfil dele.
- **CA-21** Membro ativo não consegue criar equipe nem mudar a própria equipe.
- **CA-22** Líder muda um Membro Ativo para Moderador → ele passa a ver a opção de criar evento.
- **CA-23** Líder rebaixa um membro para a Lista de Espera → ele perde na hora o acesso a Início, Mural e BOX, mas continua na Aba Social.
- **CA-25** Líder transfere a liderança para um membro → o membro vira `LEADER`, o anterior deixa de ser, e em nenhum momento existem dois Líderes (o banco recusa um segundo `LEADER`).
- **CA-25b** ADMIN e MODERATOR não veem a opção de transferir liderança.

---

## 3. Modelagem do banco de dados

### `users`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK, not null | |
| `name` | VARCHAR(100) | not null | Nome |
| `username` | VARCHAR(50) | unique, not null | Nome de usuário (login e redefinição de senha) |
| `birth_date` | DATE | not null | Aniversariantes do mês |
| `email` | VARCHAR(255) | unique, not null | Login |
| `password_hash` | VARCHAR(255) | not null | Hash da senha |
| `nickname` | VARCHAR(50) | unique, not null | Nick no Sunday City |
| `game_tag` | VARCHAR(50) | unique, not null | ID do jogador no jogo |
| `avatar_url` | TEXT | nullable | Foto de perfil |
| `role` | ENUM | not null, default `WAITLIST` | `LEADER`, `ADMIN`, `MODERATOR`, `ACTIVE_MEMBER`, `WAITLIST`. Índice único parcial garante **um só** `LEADER`. |
| `is_active` | BOOLEAN | not null, default true | false = perfil desativado |
| `deactivated_at` | TIMESTAMP | nullable | |
| `deactivated_by` | UUID/INT | FK `users.id`, nullable | O próprio usuário ou o Líder; limpo ao reativar |
| `gems_count` | INTEGER | default 0 | Mín. 200 para confirmar presença |
| `checkin_points` | INTEGER | default 0 | Saldo de pontos |
| `last_checkin_at` | TIMESTAMP | nullable | Próximo check-in liberado 2 h depois |
| `blackjack_group_id` | UUID/INT | FK `blackjack_groups.id`, ON DELETE SET NULL, nullable | Equipe BlackJack |
| `promoted_by` | UUID/INT | FK `users.id`, nullable | Líder que promoveu |
| `promoted_at` | TIMESTAMP | nullable | |
| `created_at` | TIMESTAMP | not null | |

### `events`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `title` | VARCHAR(120) | not null | |
| `description` | TEXT | not null | Regras/instruções |
| `scheduled_at` | TIMESTAMP | not null | Brasília |
| `status` | ENUM | default `OPEN` | `OPEN`, `CLOSED` |
| `created_by` | UUID/INT | FK `users.id` | Staff criador |

### `event_attendances`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `event_id` | UUID/INT | FK `events.id`, ON DELETE CASCADE | |
| `user_id` | UUID/INT | FK `users.id` | |
| `confirmed_at` | TIMESTAMP | not null | Validado com ≥ 200 gemas no momento da confirmação |
| | | `UNIQUE(event_id, user_id)` | Uma confirmação por pessoa; cancelar apaga o registro |

### `profile_visits`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `profile_id` | UUID/INT | FK `users.id` | Dono do perfil |
| `visitor_id` | UUID/INT | FK `users.id` | Visitante |
| `visited_at` | TIMESTAMP | not null | Atualizado a cada nova visita |
| | | `UNIQUE(profile_id, visitor_id)` | Um registro por visitante (exibir os 10 mais recentes) |

### `testimonials`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `target_id` | UUID/INT | FK `users.id` | Quem recebeu (único que pode apagar) |
| `author_id` | UUID/INT | FK `users.id` | Quem escreveu |
| `content` | TEXT | not null | |
| `created_at` | TIMESTAMP | not null | Data/hora de envio |

### `gifts_catalog`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `name` | VARCHAR(60) | not null | |
| `cost_points` | INTEGER | not null, ≥ 10 | Custo em pontos |

### `user_gifts`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `gift_id` | UUID/INT | FK `gifts_catalog.id` | |
| `sender_id` | UUID/INT | FK `users.id` | Teve pontos debitados |
| `receiver_id` | UUID/INT | FK `users.id` | Exibe na vitrine |
| `sent_at` | TIMESTAMP | not null | Data/hora de envio |

### `cycle_boxes`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `box_number` | INTEGER | 1–20, not null | Número do box encontrado (substitui o `box_value` do PDF) |
| `coord_x` | DECIMAL(6,2) | not null | Horizontal (%) no mapa |
| `coord_y` | DECIMAL(6,2) | not null | Vertical (%) no mapa |
| `found_by` | UUID/INT | FK `users.id` | Quem marcou |
| `cycle_period` | ENUM | not null | `MORNING_09H` (09:00–20:59), `NIGHT_21H` (21:00–08:59) |
| `cycle_started_at` | TIMESTAMP | not null | Início do ciclo vigente (identifica o ciclo) |
| `created_at` | TIMESTAMP | not null | Data/hora do registro; ordena a rota |
| | | `UNIQUE(cycle_started_at, box_number)` | Cada box uma vez por ciclo |

### `blackjack_groups`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `name` | VARCHAR(50) | unique, not null | Nome da equipe |
| `created_by` | UUID/INT | FK `users.id` | Staff que cadastrou |
| `created_at` | TIMESTAMP | not null | |

### `password_reset_tokens`
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `user_id` | UUID/INT | FK `users.id` | Dono do pedido |
| `token_hash` | VARCHAR(255) | unique, not null | Hash do token enviado no link |
| `expires_at` | TIMESTAMP | not null | Validade do link |
| `used_at` | TIMESTAMP | nullable | Preenchido ao redefinir (uso único) |
| `created_at` | TIMESTAMP | not null | |

### `chat_messages` *(sem exclusão de registros)*
| Campo | Tipo | Restrição | Descrição |
|---|---|---|---|
| `id` | UUID/INT | PK | |
| `sender_id` | UUID/INT | FK `users.id` | Quem enviou |
| `receiver_id` | UUID/INT | FK `users.id`, nullable | Preenchido em conversa privada; vazio = sala geral |
| `content` | TEXT | not null | |
| `created_at` | TIMESTAMP | not null | |

### Relacionamentos
```
users 1──N events              (created_by)
users 1──N event_attendances N──1 events
users 1──N profile_visits      (profile_id, visitor_id)
users 1──N testimonials        (target_id, author_id)
users 1──N user_gifts N──1 gifts_catalog   (sender_id, receiver_id)
users 1──N cycle_boxes         (found_by)
blackjack_groups 1──N users    (blackjack_group_id)
users 1──N password_reset_tokens
users 1──N chat_messages       (sender_id, receiver_id)
```

---

## 4. Diretrizes técnicas

- **Fuso horário no backend:** toda regra temporal (eventos, intervalo do check-in, virada de ciclo 09h/21h, aniversariantes do mês) processada no servidor em `America/Sao_Paulo`, nunca pelo relógio do dispositivo.
- **Tempo real:** WebSockets ou Realtime DB (ex.: Supabase, Firebase) na Aba BOX, nos contadores da Início e no chat.
- **Mobile-first / PWA:** uso rápido no celular com o jogo aberto.
- **Permissões no servidor:** toda regra de cargo (acesso de `WAITLIST`, promover, encerrar evento, apagar depoimento, equipes etc.) é validada no backend, não só escondendo o botão.
- **Concorrência:** limite de 20 boxes e unicidade de box/presença garantidos por constraint ou transação no banco.
- **Envio de e-mail:** a recuperação de senha precisa de um serviço de envio de e-mail (ex.: Supabase Auth, Resend, Amazon SES).

---

## 5. Lacunas e pontos a confirmar

### Resolvidos pelo QA

| # | Ponto | Decisão |
|---|---|---|
| R1 | Check-in | **10 pontos** por check-in, **1 a cada 2 horas** (máx. 12 em 24 h) |
| R2 | `events.description` | Obrigatória na regra e no banco |
| R3 | Datas ausentes | `testimonials.created_at`, `user_gifts.sent_at`, `cycle_boxes.created_at` |
| R4 | Cadastro | Nome, data de nascimento, nome de usuário, e-mail, senha, nickname e tag do jogo |
| R5 | Entrada e promoção | Todo usuário novo entra em `WAITLIST`; só o Líder promove |
| R6 | Equipes BlackJack | Staff cria, renomeia, exclui e move membros livremente |
| R7 | Regra de senha | ≥ 8 caracteres, ≥ 1 maiúscula, ≥ 1 caractere especial |
| R8 | Esqueci minha senha | Link por e-mail; valida nome de usuário + e-mail; define senha nova |
| R9 | Nome de usuário | Escolhido pelo usuário, único |
| R10 | Módulo Administração | Líder, Admin e Moderador; ações de cargo só do Líder |
| R11 | Rebaixar / alterar cargo | Exclusivo do Líder |
| R12 | Remover do clã | Não existe exclusão: perfil é **desativado**, pelo próprio usuário ou pelo Líder |
| R13 | Login | Por **e-mail ou nome de usuário** |
| R14 | Quantidade de Líderes | **Só 1**; os demais da staff são Admin ou Moderador |
| R15 | Data de nascimento | Usada para a lista de **aniversariantes do mês** |
| R16 | Tag do jogo | É o ID do jogador no jogo; **única** |
| R17 | Lista de Espera / Convidado | Acessa **só a Aba Social**: perfil, presentes, depoimentos e chat |
| R18 | Equipe excluída | Staff faz qualquer alteração; membros ficam sem equipe |
| R19 | Apagar depoimento | **Só o dono do perfil que recebeu** |
| R20 | Gemas após confirmar | A confirmação continua valendo |
| R21 | Cancelar presença | Permitido |
| R22 | Visitantes recentes | Cada pessoa uma vez; só os **10 mais recentes** |
| R23 | Valor do box | Substituído por um **contador de 1 a 20**: seleciona o box, marca "Encontrado" e posiciona no mapa |
| R24 | Unicidade | Aprovado: uma presença por pessoa/evento; cada box uma vez por ciclo |
| R25 | Limite de 20 | Aprovado: garantido no servidor |
| R26 | Duração do ciclo | O ciclo só vira quando chega o início do próximo (09:00 e 21:00) |

| R27 | Chat | **Sala geral + conversa privada**; mensagens **nunca são apagadas** |
| R28 | Check-in do convidado | `WAITLIST` também faz check-in |
| R29 | Reativar perfil | O dono do perfil desativa e reativa o próprio perfil |
| R30 | Troca de Líder | Líder transfere a liderança por promoção; só depois pode desativar o próprio perfil |
| R31 | Prazo para cancelar presença | Até a hora do evento |
| R32 | Aniversariantes | Só dia e mês |

### Ainda em aberto

1. **Moderação do chat:** bloquear usuário, denunciar mensagem, silenciar alguém na sala geral? *(QA deixou em aberto)*
2. **Papel do Moderador:** sem apagar depoimentos nem mensagens, o que o Moderador modera? *(QA deixou em aberto)*
3. **Valor do box:** com o contador de 1 a 20, ainda é preciso informar o valor/recompensa de cada box, ou só o número e a posição? *(QA deixou em aberto)*
4. **Perfil desativado pelo Líder:** como o dono pode reativar o próprio perfil, quem foi desativado pelo Líder consegue simplesmente reativar e voltar. Isso é o esperado, ou perfis desativados pelo Líder só podem ser reativados pelo Líder?
5. **Cargo do ex-Líder:** depois de transferir a liderança, o ex-Líder vira Admin, Moderador ou Membro Ativo?
