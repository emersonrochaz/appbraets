"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button, Notice } from "@/components/ui";
import { ACTION_LABEL, evaluate, type Action, type Question, type Rules } from "@/lib/blackjack/engine";
import type { AttemptSummary } from "@/lib/blackjack/league";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { PlayingCard } from "../cards";
import { openChallenge, type OpenedAttempt } from "./actions";

type Result = OpenedAttempt & { points: number; why: string | null; repeat?: boolean };

const WHY: Record<string, string> = {
  NO_SEASON: "Treino: sem temporada em andamento (ou você não está no roster), então não vale ponto.",
  NOT_PASSED: "Não atingiu o mínimo de acertos desta vez, então não pontuou.",
  LIMIT_OR_CLOSED: "Limite de pontos desta atividade atingido hoje (ou a temporada fechou). Valeu como treino.",
  EXPIRED: "O tempo acabou antes do envio. A tentativa conta como não respondida.",
};

const KIND_INFO = {
  DAILY: { title: "Desafio diário", icon: "📅", size: 5 },
  STRATEGY: { title: "Desafio de estratégia", icon: "🧠", size: 10 },
  SIMULATOR: { title: "Simulador de decisões", icon: "🎮", size: 1 },
} as const;

const label = (q: Question, a: string | null | undefined) => (a == null ? "—" : q.kind === "DECISION" ? (ACTION_LABEL[a as Action] ?? a) : a);

const clock = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};

function TimeLeft({ until }: { until: string }) {
  const now = useSyncExternalStore(clock, () => Math.floor(Date.now() / 1000), () => 0);
  if (!now) return null;
  const left = Math.max(0, Math.floor(new Date(until).getTime() / 1000) - now);
  return (
    <span className={`tabular text-sm font-bold ${left < 30 ? "text-coral" : "text-texto-2"}`} aria-label="Tempo restante">
      ⏱ {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </span>
  );
}

export function Trainer({
  scoring,
  seasonActive,
  rules,
  mins,
  today,
  points,
}: {
  scoring: boolean;
  seasonActive: boolean;
  rules: Rules;
  mins: { daily: number; strategy: number };
  today: { daily: AttemptSummary | null; strategy: AttemptSummary | null; simCorrect: number; simPoints: number };
  points: { daily: number; strategy: number; sim: number; simMax: number };
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState<OpenedAttempt | null>(null);
  const [given, setGiven] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [sending, setSending] = useState(false);
  const [simSession, setSimSession] = useState({ right: 0, total: 0 });

  function open(kind: OpenedAttempt["kind"]) {
    setError(null);
    setResult(null);
    start(async () => {
      const r = await openChallenge(kind);
      if (r.error || !r.attempt) {
        setError(r.error ?? "Não foi possível abrir o desafio.");
        return;
      }
      if (r.attempt.status !== "OPEN") {
        setAttempt(null);
        setResult({ ...r.attempt, points: 0, why: r.attempt.status === "EXPIRED" ? "EXPIRED" : null, repeat: true });
        return;
      }
      setAttempt(r.attempt);
      setGiven([]);
    });
  }

  async function submit(all: string[], a: OpenedAttempt) {
    setSending(true);
    const { data, error: err } = await supabaseBrowser().rpc("league_submit_attempt", { p_attempt: a.id, p_given: all });
    setSending(false);
    if (err || !data) {
      setError(err?.message ?? "Não foi possível enviar. Tente de novo.");
      return;
    }
    const res = data as Result;
    setResult(res);
    setAttempt(null);
    if (a.kind === "SIMULATOR") setSimSession((s) => ({ right: s.right + (res.correct ?? 0), total: s.total + 1 }));
    router.refresh();
  }

  function answer(v: string) {
    if (!attempt || sending) return;
    const all = [...given, v];
    setGiven(all);
    if (all.length === attempt.questions.length) void submit(all, attempt);
  }

  // ---------- jogando ----------
  if (attempt) {
    const q = attempt.questions[given.length];
    const info = KIND_INFO[attempt.kind];
    if (!q) return <Notice>Enviando…</Notice>;
    const hand = evaluate(q.player);
    return (
      <section className="flex flex-col gap-4 rounded-3xl bg-gradient-to-b from-[#1d5b3f] to-[#0f3324] p-5 ring-1 ring-sol/20" aria-live="polite">
        <div className="flex items-center justify-between gap-2 text-white">
          <span className="text-sm font-bold">
            {info.icon} {info.title}
            {attempt.questions.length > 1 ? ` · ${given.length + 1} de ${attempt.questions.length}` : ""}
          </span>
          <TimeLeft until={attempt.expires_at} />
        </div>
        {attempt.questions.length > 1 ? (
          <div className="h-1.5 overflow-hidden rounded-full bg-black/30">
            <div className="h-full bg-sol transition-all" style={{ width: `${(given.length / attempt.questions.length) * 100}%` }} />
          </div>
        ) : null}
        {q.kind === "DECISION" ? (
          <>
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs text-white/70">Banca</span>
              <span className="flex gap-1.5">
                <PlayingCard rank={q.dealer} i={3} size="lg" />
                <PlayingCard hidden size="lg" />
              </span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="flex gap-1.5">
                {q.player.map((c, i) => (
                  <PlayingCard key={i} rank={c} i={i} size="lg" />
                ))}
              </span>
              <span className="text-sm font-bold text-white">Você: {hand.label}</span>
            </div>
            <p className="text-center text-white">Qual a melhor jogada pela estratégia básica?</p>
            <div className="grid grid-cols-2 gap-2">
              {q.options.map((o) => (
                <Button key={o} variant={o === "S" ? "destaque" : "primario"} disabled={sending} onClick={() => answer(o)}>
                  {ACTION_LABEL[o]}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-center gap-1.5 pt-2">
              {q.player.map((c, i) => (
                <PlayingCard key={i} rank={c} i={i} size="lg" />
              ))}
            </div>
            <p className="text-center text-white">Quanto vale esta mão?</p>
            <div className="grid grid-cols-2 gap-2">
              {q.options.map((o) => (
                <Button key={o} variant="primario" disabled={sending} onClick={() => answer(o)}>
                  {o}
                </Button>
              ))}
            </div>
          </>
        )}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </section>
    );
  }

  // ---------- menu e resultado ----------
  const dailyDone = today.daily && today.daily.status !== "OPEN";
  const strategyDone = today.strategy && today.strategy.status !== "OPEN";
  return (
    <>
      {!seasonActive ? (
        <Notice>Sem temporada em andamento: os desafios valem como treino (acertos e estatísticas contam, pontos da Liga não).</Notice>
      ) : !scoring ? (
        <Notice tone="warn">Você não está no roster desta temporada: os desafios valem como treino.</Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      {result ? <ResultCard result={result} onNext={result.kind === "SIMULATOR" ? () => open("SIMULATOR") : undefined} loading={pending} /> : null}

      <ul className="flex flex-col gap-3">
        <ChallengeCard
          icon="📅"
          title="Desafio diário"
          text={`5 perguntas (decisões e valor da mão). Acerte ${mins.daily} para concluir: ${points.daily} pontos, 1 vez por dia.`}
          status={today.daily}
          done={!!dailyDone}
          loading={pending}
          onOpen={() => open("DAILY")}
        />
        <ChallengeCard
          icon="🧠"
          title="Desafio de estratégia"
          text={`10 decisões com mãos moles e pares. Acerte ${mins.strategy}: ${points.strategy} pontos, 1 vez por dia.`}
          status={today.strategy}
          done={!!strategyDone}
          loading={pending}
          onOpen={() => open("STRATEGY")}
        />
        <li className="flex flex-col gap-3 rounded-3xl bg-uva p-5">
          <span className="flex items-center gap-3">
            <span aria-hidden className="text-3xl">🎮</span>
            <span className="flex flex-col">
              <strong>Simulador de decisões</strong>
              <span className="text-sm text-texto-2">
                Uma mão por vez. Cada acerto vale {points.sim} pontos, até {points.simMax} por dia; depois segue como treino livre.
              </span>
            </span>
          </span>
          <span className="flex items-center justify-between text-sm text-texto-2">
            <span>Hoje: {today.simCorrect} acerto(s) · {today.simPoints} pts</span>
            {simSession.total ? (
              <span>
                Sessão: {simSession.right}/{simSession.total}
              </span>
            ) : null}
          </span>
          <Button onClick={() => open("SIMULATOR")} loading={pending}>
            Jogar uma mão
          </Button>
        </li>
      </ul>
      <p className="text-xs text-texto-3">
        Regras da mesa usadas nas respostas: {rules.decks} baralhos, banca {rules.dealerHitsSoft17 ? "pede" : "para"} no 17 mole,
        dobra {rules.doubleOn === "ANY" ? "em qualquer mão" : `só com ${rules.doubleOn}`}
        {rules.surrender ? ", com desistência" : ", sem desistência"}. Cada pergunta é única e conferida no servidor; abrir de novo devolve a
        mesma pergunta.
      </p>
    </>
  );
}

function ChallengeCard({
  icon,
  title,
  text,
  status,
  done,
  loading,
  onOpen,
}: {
  icon: string;
  title: string;
  text: string;
  status: AttemptSummary | null;
  done: boolean;
  loading: boolean;
  onOpen: () => void;
}) {
  return (
    <li className={`flex flex-col gap-3 rounded-3xl p-5 ${done ? "bg-uva/60" : "bg-uva"}`}>
      <span className="flex items-center gap-3">
        <span aria-hidden className="text-3xl">
          {icon}
        </span>
        <span className="flex flex-col">
          <strong>{title}</strong>
          <span className="text-sm text-texto-2">{text}</span>
        </span>
      </span>
      {done && status ? (
        <span className={`rounded-xl px-3 py-2 text-sm font-bold ${status.passed ? "bg-sol/15 text-sol" : "bg-uva-clara text-texto-2"}`}>
          {status.status === "EXPIRED"
            ? "Tempo esgotado hoje. Volte amanhã."
            : status.passed
              ? `✓ Concluído hoje: ${status.correct}/${status.total}`
              : `Hoje: ${status.correct}/${status.total}. Volte amanhã.`}
        </span>
      ) : (
        <Button onClick={onOpen} loading={loading} variant={status?.status === "OPEN" ? "destaque" : "primario"}>
          {status?.status === "OPEN" ? "Continuar" : "Começar"}
        </Button>
      )}
    </li>
  );
}

function ResultCard({ result, onNext, loading }: { result: Result; onNext?: () => void; loading: boolean }) {
  const qs = result.questions ?? [];
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-uva p-5 ring-1 ring-lilas/30" aria-live="polite">
      <span className="flex items-center justify-between">
        <strong className="font-display text-2xl">
          {result.status === "EXPIRED" ? "Tempo esgotado" : result.passed ? "Mandou bem! ✓" : "Quase lá"}
        </strong>
        <span className="font-display text-2xl text-sol">
          {result.correct ?? 0}/{result.total}
        </span>
      </span>
      {result.points > 0 ? (
        <p className="rounded-xl bg-sol/15 px-3 py-2 text-sm font-bold text-sol">+{result.points} pontos competitivos para a sua equipe</p>
      ) : result.why ? (
        <p className="text-sm text-texto-2">{WHY[result.why] ?? ""}</p>
      ) : result.repeat ? (
        <p className="text-sm text-texto-2">Este desafio já foi feito hoje.</p>
      ) : null}
      {qs.length && result.answers ? (
        <ol className="flex flex-col gap-2">
          {qs.map((q, i) => {
            const mine = result.given?.[i];
            const right = result.answers?.[i];
            const ok = mine != null && mine === right;
            return (
              <li key={q.id ?? i} className="flex items-center gap-2 rounded-2xl bg-uva-clara/60 p-2 text-sm">
                <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-full font-bold ${ok ? "bg-sol text-tinta" : "bg-coral-escuro text-white"}`}>
                  {ok ? "✓" : "✕"}
                </span>
                <span className="flex gap-0.5">
                  {q.player.map((c, j) => (
                    <PlayingCard key={j} rank={c} i={j} size="sm" />
                  ))}
                </span>
                {q.kind === "DECISION" ? <span className="text-xs text-texto-3">× {q.dealer}</span> : null}
                <span className="ml-auto text-right">
                  <span className="block font-bold">{label(q, right)}</span>
                  {!ok ? <span className="block text-xs text-texto-3">você: {label(q, mine)}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {onNext ? (
        <Button onClick={onNext} loading={loading}>
          Próxima mão
        </Button>
      ) : null}
    </section>
  );
}
