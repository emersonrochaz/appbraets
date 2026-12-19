/**
 * Motor de regras do BlackJack (Liga Bræts). Sem React e sem rede: roda igual no navegador
 * (Assistente, Treino) e no servidor (gera as questões dos desafios e guarda o gabarito no banco).
 * As regras da mesa são configuráveis porque ainda não se sabe se as do Sunday City são as de
 * um cassino comum. A estratégia é a básica para 4 a 8 baralhos.
 */

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];

export type Action = "H" | "S" | "D" | "P" | "R";
export const ACTION_LABEL: Record<Action, string> = { H: "Pedir", S: "Parar", D: "Dobrar", P: "Dividir", R: "Desistir" };

export type Rules = {
  /** Baralhos no sapato: a estratégia básica usada vale para 4 a 8. */
  decks: 4 | 6 | 8;
  /** A banca pede com 17 mole (H17). false = para em todos os 17 (S17). */
  dealerHitsSoft17: boolean;
  /** Em que totais duros pode dobrar (mãos moles só com ANY). */
  doubleOn: "ANY" | "9-11" | "10-11";
  doubleAfterSplit: boolean;
  splitAllowed: boolean;
  /** Máximo de mãos depois de dividir (2 = divide uma vez só). */
  maxHands: 2 | 3 | 4;
  resplitAces: boolean;
  /** Depois de dividir ases, pode pedir mais cartas? (normalmente não: recebe uma só). */
  hitSplitAces: boolean;
  /** Desistência tardia: perde metade da aposta. */
  surrender: boolean;
  /** A + 10 depois de dividir conta como blackjack? (normalmente não: vale 21 comum). */
  blackjackAfterSplit: boolean;
};

export const DEFAULT_RULES: Rules = {
  decks: 6,
  dealerHitsSoft17: false,
  doubleOn: "ANY",
  doubleAfterSplit: true,
  splitAllowed: true,
  maxHands: 4,
  resplitAces: false,
  hitSplitAces: false,
  surrender: false,
  blackjackAfterSplit: false,
};

/** Lê regras vindas do banco (json) aceitando só valores conhecidos; o resto fica no padrão. */
export function parseRules(raw: unknown): Rules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (k: keyof Rules) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (DEFAULT_RULES[k] as boolean));
  return {
    decks: r.decks === 4 || r.decks === 8 ? r.decks : 6,
    dealerHitsSoft17: bool("dealerHitsSoft17"),
    doubleOn: r.doubleOn === "9-11" || r.doubleOn === "10-11" ? r.doubleOn : "ANY",
    doubleAfterSplit: bool("doubleAfterSplit"),
    splitAllowed: bool("splitAllowed"),
    maxHands: r.maxHands === 2 || r.maxHands === 3 ? r.maxHands : 4,
    resplitAces: bool("resplitAces"),
    hitSplitAces: bool("hitSplitAces"),
    surrender: bool("surrender"),
    blackjackAfterSplit: bool("blackjackAfterSplit"),
  };
}

/** Valor base da carta: ás = 1 (o +10 do ás é decidido na mão), figuras = 10. */
export function cardValue(r: Rank): number {
  if (r === "A") return 1;
  if (r === "J" || r === "Q" || r === "K") return 10;
  return Number(r);
}

/** Valor da carta da banca para a tabela (ás = 11). */
const upValue = (r: Rank) => (r === "A" ? 11 : cardValue(r));

export type HandInfo = {
  total: number;
  soft: boolean;
  blackjack: boolean;
  bust: boolean;
  /** Texto curto: "17 mole", "17 duro", "Blackjack", "22 estourou". */
  label: string;
};

export type HandCtx = {
  /** A mão nasceu de uma divisão. */
  fromSplit?: boolean;
  /** Mãos que existem agora na rodada (1 = sem divisão). */
  hands?: number;
  /** A mão veio da divisão de ases. */
  splitAces?: boolean;
};

export function evaluate(cards: readonly Rank[], ctx: HandCtx = {}, rules: Rules = DEFAULT_RULES): HandInfo {
  const hard = cards.reduce((s, c) => s + cardValue(c), 0);
  const hasAce = cards.includes("A");
  const soft = hasAce && hard + 10 <= 21;
  const total = soft ? hard + 10 : hard;
  const blackjack = cards.length === 2 && total === 21 && (!ctx.fromSplit || rules.blackjackAfterSplit);
  const bust = total > 21;
  const label = blackjack ? "Blackjack" : bust ? `${total} estourou` : cards.length === 0 ? "—" : `${total} ${soft ? "mole" : "duro"}`;
  return { total, soft, blackjack, bust, label };
}

const isPair = (cards: readonly Rank[]) => cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]);

/** O que a regra da mesa deixa fazer nesta mão agora. */
export function allowedActions(cards: readonly Rank[], ctx: HandCtx = {}, rules: Rules = DEFAULT_RULES): Action[] {
  const info = evaluate(cards, ctx, rules);
  if (cards.length < 2 || info.bust || info.blackjack || info.total === 21) return [];
  if (ctx.splitAces && !rules.hitSplitAces) return ["S"];
  const out: Action[] = ["H", "S"];
  const first = cards.length === 2;
  if (first) {
    const doubleTotalOk =
      rules.doubleOn === "ANY" ||
      (!info.soft && (rules.doubleOn === "9-11" ? info.total >= 9 && info.total <= 11 : info.total >= 10 && info.total <= 11));
    if (doubleTotalOk && (!ctx.fromSplit || rules.doubleAfterSplit)) out.push("D");
    const hands = ctx.hands ?? 1;
    if (rules.splitAllowed && isPair(cards) && hands < rules.maxHands && (!ctx.splitAces || rules.resplitAces)) out.push("P");
    if (rules.surrender && !ctx.fromSplit && (ctx.hands ?? 1) === 1) out.push("R");
  }
  return out;
}

type Ideal = Action | "Ds" | "Rh" | "Rs" | "Rp";

/** Jogada ideal sem olhar restrições (tabela de estratégia básica, 4 a 8 baralhos). */
function ideal(cards: readonly Rank[], dealer: Rank, rules: Rules, allowSplitLook: boolean): Ideal {
  const d = upValue(dealer);
  const h17 = rules.dealerHitsSoft17;
  const das = rules.doubleAfterSplit;
  const info = evaluate(cards);
  if (allowSplitLook && isPair(cards)) {
    const v = cardValue(cards[0]);
    switch (v) {
      case 1:
        return "P";
      case 10:
        return "S";
      case 9:
        return d === 7 || d === 10 || d === 11 ? "S" : "P";
      case 8:
        return h17 && d === 11 ? "Rp" : "P";
      case 7:
        return d <= 7 ? "P" : "H";
      case 6:
        return d >= (das ? 2 : 3) && d <= 6 ? "P" : "H";
      case 5:
        break; // 5,5 joga como 10 duro
      case 4:
        return das && (d === 5 || d === 6) ? "P" : "H";
      default: // 2,2 e 3,3
        return d >= (das ? 2 : 4) && d <= 7 ? "P" : "H";
    }
  }
  if (info.soft && cards.length >= 2) {
    const t = info.total;
    if (t >= 20) return "S";
    if (t === 19) return h17 && d === 6 ? "Ds" : "S";
    if (t === 18) {
      if (d >= 9) return "H";
      if (d <= 6) return h17 || d >= 3 ? "Ds" : "S";
      return "S";
    }
    if (t === 17) return d >= 3 && d <= 6 ? "D" : "H";
    if (t >= 15) return d >= 4 && d <= 6 ? "D" : "H";
    return d >= 5 && d <= 6 ? "D" : "H";
  }
  const t = info.total;
  if (t >= 17) return t === 17 && h17 && d === 11 ? "Rs" : "S";
  if (t === 16) return d >= 9 ? "Rh" : d <= 6 ? "S" : "H";
  if (t === 15) return d === 10 || (h17 && d === 11) ? "Rh" : d <= 6 ? "S" : "H";
  if (t >= 13) return d <= 6 ? "S" : "H";
  if (t === 12) return d >= 4 && d <= 6 ? "S" : "H";
  if (t === 11) return d === 11 && !h17 ? "H" : "D";
  if (t === 10) return d <= 9 ? "D" : "H";
  if (t === 9) return d >= 3 && d <= 6 ? "D" : "H";
  return "H";
}

/**
 * Recomendação para a mão, já respeitando o que a regra deixa fazer (ex.: sem dobra vira pedir
 * ou parar, sem desistência vira pedir). Devolve null se não há decisão (estourou, 21, blackjack).
 */
export function recommend(cards: readonly Rank[], dealer: Rank, ctx: HandCtx = {}, rules: Rules = DEFAULT_RULES): Action | null {
  const allowed = allowedActions(cards, ctx, rules);
  if (!allowed.length) return null;
  if (allowed.length === 1) return allowed[0];
  const can = (a: Action) => allowed.includes(a);
  let x = ideal(cards, dealer, rules, can("P"));
  if (x === "Rp") x = can("R") ? "R" : "P";
  if (x === "P" && !can("P")) x = ideal(cards, dealer, rules, false) as Action;
  switch (x) {
    case "Ds":
      return can("D") ? "D" : "S";
    case "D":
      return can("D") ? "D" : "H";
    case "Rh":
      return can("R") ? "R" : "H";
    case "Rs":
      return can("R") ? "R" : "S";
    default:
      return x as Action;
  }
}

// ---------------------------------------------------------------------------
// Questões dos desafios (geradas no servidor; o gabarito fica no banco)
// ---------------------------------------------------------------------------

export type Question =
  | { id: string; kind: "DECISION"; player: Rank[]; dealer: Rank; options: Action[] }
  | { id: string; kind: "TOTAL"; player: Rank[]; options: string[] };

export type Rng = () => number;
const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length) % list.length];
const TEN: Rank[] = ["10", "J", "Q", "K"];
const LOW: Rank[] = ["2", "3", "4", "5", "6", "7", "8", "9"];

/** Uma mão de decisão: dura, mole ou par (o foco "strategy" puxa mais mãos difíceis). */
export function decisionHand(rng: Rng, focus: "mixed" | "strategy" = "mixed"): { player: Rank[]; dealer: Rank } {
  const dealer = pick(rng, RANKS);
  const roll = rng();
  const softShare = focus === "strategy" ? 0.35 : 0.25;
  const pairShare = focus === "strategy" ? 0.3 : 0.2;
  if (roll < softShare) return { player: ["A", pick(rng, LOW)], dealer };
  if (roll < softShare + pairShare) {
    const r = pick(rng, [...RANKS.slice(0, 10)] as Rank[]);
    return { player: [r, r], dealer };
  }
  // Duras entre 8 e 17 (onde estão as decisões que importam); 10 vira figura às vezes.
  for (;;) {
    const a = pick(rng, [...LOW, ...TEN] as Rank[]);
    const b = pick(rng, [...LOW, ...TEN] as Rank[]);
    const t = cardValue(a) + cardValue(b);
    if (cardValue(a) !== cardValue(b) && t >= 8 && t <= 17 && (focus === "mixed" || t >= 9)) return { player: [a, b], dealer };
  }
}

/** Embaralha (Fisher-Yates) com o gerador recebido. */
function shuffle<T>(rng: Rng, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeDecision(rng: Rng, id: string, rules: Rules, focus: "mixed" | "strategy" = "mixed"): { q: Question; answer: string } {
  for (;;) {
    const { player, dealer } = decisionHand(rng, focus);
    const options = allowedActions(player, {}, rules);
    const answer = recommend(player, dealer, {}, rules);
    if (answer && options.length > 1) return { q: { id, kind: "DECISION", player, dealer, options }, answer };
  }
}

export function makeTotal(rng: Rng, id: string): { q: Question; answer: string } {
  const n = 2 + Math.floor(rng() * 3);
  const player: Rank[] = [];
  for (let i = 0; i < n; i++) player.push(i === 0 && rng() < 0.5 ? "A" : pick(rng, RANKS));
  const info = evaluate(player);
  const answer = info.label;
  const wrong = new Set<string>();
  const alt = [
    `${info.total} ${info.soft ? "duro" : "mole"}`,
    `${info.total + (rng() < 0.5 ? 1 : -1)} ${info.soft ? "mole" : "duro"}`,
    info.soft ? `${info.total - 10} duro` : `${info.total + 10} duro`,
    info.bust ? `${info.total - 1} duro` : `${info.total + 1} estourou`,
    "Blackjack",
    "21 mole",
  ];
  for (const a of alt) if (a !== answer && wrong.size < 3) wrong.add(a);
  return { q: { id, kind: "TOTAL", player, options: shuffle(rng, [answer, ...wrong]) }, answer };
}

export type ChallengeKind = "DAILY" | "STRATEGY" | "SIMULATOR";
export const CHALLENGE_SIZE: Record<ChallengeKind, number> = { DAILY: 5, STRATEGY: 10, SIMULATOR: 1 };

/** Monta o desafio inteiro: as questões (vão para a tela) e o gabarito (só para o banco). */
export function buildChallenge(kind: ChallengeKind, rules: Rules, rng: Rng, newId: () => string): { questions: Question[]; answers: string[] } {
  const questions: Question[] = [];
  const answers: string[] = [];
  for (let i = 0; i < CHALLENGE_SIZE[kind]; i++) {
    const made =
      kind === "DAILY" && i >= 3 ? makeTotal(rng, newId()) : makeDecision(rng, newId(), rules, kind === "STRATEGY" ? "strategy" : "mixed");
    questions.push(made.q);
    answers.push(made.answer);
  }
  return { questions, answers };
}
