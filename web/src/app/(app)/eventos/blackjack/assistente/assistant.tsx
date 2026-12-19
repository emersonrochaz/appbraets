"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { ACTION_LABEL, allowedActions, evaluate, RANKS, recommend, type Rank, type Rules } from "@/lib/blackjack/engine";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { PlayingCard } from "../cards";

type Hand = { cards: Rank[]; fromSplit: boolean; splitAces: boolean; done: boolean };
type State = { dealer: Rank | null; hands: Hand[]; active: number; target: "dealer" | "player" };

const EMPTY: State = { dealer: null, hands: [{ cards: [], fromSplit: false, splitAces: false, done: false }], active: 0, target: "dealer" };

const RESULTS = [
  { id: "WIN", label: "Ganhei" },
  { id: "LOSS", label: "Perdi" },
  { id: "PUSH", label: "Empate" },
  { id: "BLACKJACK", label: "Blackjack" },
  { id: "SURRENDER", label: "Desisti" },
] as const;

/**
 * Assistente de BlackJack. Tudo é calculado no aparelho (sem IA e sem rede por rodada). Em
 * partida real a recomendação fica desligada até a liderança confirmar regras e permissão
 * (league_config.live_tips); no modo Treino ela aparece sempre.
 */
export function Assistant({ rules, liveTips }: { rules: Rules; liveTips: boolean }) {
  const [state, setState] = useState<State>(EMPTY);
  const [history, setHistory] = useState<State[]>([]);
  const [mode, setMode] = useState<"real" | "treino">(liveTips ? "real" : "treino");
  const [logged, setLogged] = useState<string | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const showTips = mode === "treino" || liveTips;

  const push = (next: State) => {
    setHistory((h) => [...h.slice(-49), state]);
    setState(next);
  };

  const hand = state.hands[state.active];
  const ctx = { fromSplit: hand.fromSplit, hands: state.hands.length, splitAces: hand.splitAces };
  const info = evaluate(hand.cards, ctx, rules);
  const allowed = state.dealer ? allowedActions(hand.cards, ctx, rules) : [];
  const tip = state.dealer && showTips ? recommend(hand.cards, state.dealer, ctx, rules) : null;
  const isClosed = (h: Hand) => {
    const e = evaluate(h.cards, { fromSplit: h.fromSplit }, rules);
    return h.done || e.bust || e.blackjack || e.total === 21 || (h.splitAces && !rules.hitSplitAces && h.cards.length >= 2);
  };
  const handClosed = isClosed(hand);
  const roundOver = state.hands.every(isClosed);

  function pick(r: Rank) {
    setLogged(null);
    if (state.target === "dealer") {
      push({ ...state, dealer: r, target: "player" });
      return;
    }
    if (handClosed) return;
    const hands = state.hands.map((h, i) => (i === state.active ? { ...h, cards: [...h.cards, r] } : h));
    // Mão fechou (estourou, 21, ás dividido)? Passa sozinho para a próxima mão aberta.
    const next = isClosed(hands[state.active]) ? hands.findIndex((h, i) => i > state.active && !isClosed(h)) : -1;
    push({ ...state, hands, active: next === -1 ? state.active : next });
  }

  function split() {
    const [a, b] = hand.cards;
    const aces = a === "A";
    const hands = [...state.hands];
    hands.splice(
      state.active,
      1,
      { cards: [a], fromSplit: true, splitAces: aces, done: false },
      { cards: [b], fromSplit: true, splitAces: aces, done: false },
    );
    push({ ...state, hands });
  }

  function stand() {
    const hands = state.hands.map((h, i) => (i === state.active ? { ...h, done: true } : h));
    const next = hands.findIndex((h, i) => i > state.active && !h.done);
    push({ ...state, hands, active: next === -1 ? state.active : next });
  }

  function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setState(prev);
  }

  function reset() {
    push(EMPTY);
    setLogged(null);
  }

  async function log(result: (typeof RESULTS)[number]["id"]) {
    setLogError(null);
    const { error } = await supabaseBrowser().rpc("assistant_log_round", { p_id: crypto.randomUUID(), p_result: result });
    if (error) {
      setLogError(error.message);
      return;
    }
    setLogged(RESULTS.find((x) => x.id === result)?.label ?? "");
    setHistory([]);
    setState(EMPTY);
  }

  return (
    <>
      <div role="radiogroup" aria-label="Modo" className="grid grid-cols-2 gap-1 rounded-full bg-uva p-1">
        {(["real", "treino"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`h-10 rounded-full text-sm font-bold ${mode === m ? "bg-lilas text-tinta" : "text-texto-2"}`}
          >
            {m === "real" ? "Partida real" : "Treino"}
          </button>
        ))}
      </div>
      {mode === "real" && !liveTips ? (
        <Notice>
          Em partida real o Assistente só calcula a mão. As recomendações ficam desligadas até a liderança confirmar as regras do Sunday
          City e se é permitido usar durante o jogo. No Treino elas aparecem.
        </Notice>
      ) : null}

      {/* Mesa */}
      <section className="flex flex-col gap-4 rounded-3xl bg-gradient-to-b from-[#1d5b3f] to-[#0f3324] p-5 ring-1 ring-sol/20">
        <button
          type="button"
          onClick={() => setState((s) => ({ ...s, target: "dealer" }))}
          aria-pressed={state.target === "dealer"}
          className={`flex flex-col items-center gap-1 rounded-2xl p-2 ${state.target === "dealer" ? "bg-black/25 ring-2 ring-sol" : ""}`}
        >
          <span className="text-xs text-white/80">Carta visível da banca {state.target === "dealer" ? "· toque numa carta abaixo" : ""}</span>
          <PlayingCard rank={state.dealer ?? undefined} hidden={!state.dealer} i={3} size="lg" />
        </button>

        <div className="flex flex-col gap-2">
          {state.hands.map((h, i) => {
            const e = evaluate(h.cards, { fromSplit: h.fromSplit }, rules);
            const isActive = i === state.active;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setState((s) => ({ ...s, active: i, target: "player" }))}
                aria-pressed={isActive && state.target === "player"}
                className={`flex items-center gap-3 rounded-2xl p-2 text-left ${isActive && state.target === "player" ? "bg-black/25 ring-2 ring-sol" : "bg-black/10"}`}
              >
                <span className="flex min-h-[76px] flex-1 flex-wrap gap-1.5">
                  {h.cards.length ? h.cards.map((c, j) => <PlayingCard key={j} rank={c} i={j + i} />) : <PlayingCard hidden />}
                </span>
                <span className="flex flex-col items-end text-white">
                  {state.hands.length > 1 ? <span className="text-[11px] text-white/70">Mão {i + 1}</span> : null}
                  <strong className={`font-display text-2xl ${e.bust ? "text-coral" : e.blackjack ? "text-sol" : ""}`}>
                    {h.cards.length ? (e.blackjack ? "BJ" : e.total) : "–"}
                  </strong>
                  <span className="text-xs text-white/80">{h.cards.length ? e.label : "sua mão"}</span>
                  {h.done ? <span className="text-[11px] text-white/70">parou</span> : null}
                </span>
              </button>
            );
          })}
        </div>

        {/* Orientação */}
        <div className="min-h-14 rounded-2xl bg-black/30 p-3 text-center text-white" aria-live="polite">
          {!state.dealer ? (
            <span className="text-sm text-white/80">Comece pela carta da banca.</span>
          ) : hand.cards.length < 2 ? (
            <span className="text-sm text-white/80">Adicione as cartas da sua mão.</span>
          ) : info.bust ? (
            <strong className="text-coral">Estourou ({info.total}).</strong>
          ) : info.blackjack ? (
            <strong className="text-sol">Blackjack!</strong>
          ) : info.total === 21 ? (
            <strong>21: pare.</strong>
          ) : tip ? (
            <span className="flex flex-col">
              <span className="text-xs text-white/70">Estratégia básica com as regras configuradas</span>
              <strong className="font-display text-3xl text-sol">{ACTION_LABEL[tip]}</strong>
            </span>
          ) : showTips ? (
            <span className="text-sm text-white/80">Sem decisão a tomar nesta mão.</span>
          ) : (
            <span className="text-sm text-white/80">
              {info.label}. Ações possíveis: {allowed.map((a) => ACTION_LABEL[a]).join(", ") || "nenhuma"}.
            </span>
          )}
        </div>
      </section>

      {/* Teclado de cartas */}
      <div className="grid grid-cols-7 gap-1.5" aria-label={state.target === "dealer" ? "Escolher carta da banca" : "Adicionar carta à sua mão"}>
        {RANKS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => pick(r)}
            disabled={state.target === "player" && handClosed}
            className="flex h-12 items-center justify-center rounded-xl bg-[#fbf8ff] font-display text-lg font-bold text-tinta shadow active:scale-95 disabled:opacity-40"
          >
            {r}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="fantasma" size="md" onClick={undo} disabled={!history.length}>
          ↶ Desfazer
        </Button>
        <Button variant="fantasma" size="md" onClick={reset}>
          Limpar
        </Button>
        <Button variant="fantasma" size="md" onClick={stand} disabled={hand.cards.length < 2 || handClosed}>
          Parar mão
        </Button>
        {allowed.includes("P") ? (
          <Button variant="contorno" size="md" className="col-span-3" onClick={split}>
            Dividir o par
          </Button>
        ) : null}
      </div>

      {roundOver && hand.cards.length >= 2 ? (
        <section className="flex flex-col gap-2 rounded-3xl bg-uva p-4">
          <strong>Como terminou a rodada?</strong>
          <p className="text-xs text-texto-3">Estatística pessoal autodeclarada: não vale ponto da Liga nem saldo.</p>
          <div className="grid grid-cols-3 gap-2">
            {RESULTS.map((r) => (
              <Button key={r.id} size="md" variant="fantasma" onClick={() => log(r.id)}>
                {r.label}
              </Button>
            ))}
          </div>
          <Button size="md" variant="link" onClick={reset}>
            Nova rodada sem marcar
          </Button>
        </section>
      ) : null}
      {logged ? <Notice>Rodada marcada como “{logged}”. Nova rodada pronta.</Notice> : null}
      {logError ? <Notice tone="error">{logError}</Notice> : null}

      <details className="rounded-2xl bg-uva p-4 text-sm text-texto-2">
        <summary className="cursor-pointer font-bold text-texto">Regras configuradas</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>{rules.decks} baralhos · banca {rules.dealerHitsSoft17 ? "pede" : "para"} no 17 mole</li>
          <li>Dobrar: {rules.doubleOn === "ANY" ? "qualquer mão inicial" : `só com ${rules.doubleOn}`}{rules.doubleAfterSplit ? ", inclusive depois de dividir" : ", não depois de dividir"}</li>
          <li>Dividir: {rules.splitAllowed ? `até ${rules.maxHands} mãos${rules.resplitAces ? ", ases de novo" : ""}` : "desligado"}</li>
          <li>Desistência: {rules.surrender ? "permitida" : "não"} · A + figura depois de dividir {rules.blackjackAfterSplit ? "é blackjack" : "vale 21 comum"}</li>
        </ul>
        <p className="mt-2 text-xs">
          A orientação é educativa e não garante ganho. Nunca aumente apostas por causa dela: no BlackJack a banca tem vantagem no longo
          prazo.
        </p>
      </details>
    </>
  );
}
