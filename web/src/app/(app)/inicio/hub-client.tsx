"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Countdown } from "@/components/countdown";
import { errorMessage, useToast } from "@/components/overlay";
import { Button } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";

// ---------------------------------------------------------------- Seções recolhíveis

const KEY = "braets:hub-recolhidas";
const subs = new Set<() => void>();
const readCollapsed = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/** Cartão de conteúdo secundário que a pessoa pode recolher; a escolha fica guardada no aparelho. */
export function HubSection({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  const stored = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    readCollapsed,
    () => "",
  );
  const collapsed = stored.split(",").includes(id);
  const toggle = () => {
    const set = new Set(readCollapsed().split(",").filter(Boolean));
    if (collapsed) set.delete(id);
    else set.add(id);
    try {
      localStorage.setItem(KEY, [...set].join(","));
    } catch {
      /* sem armazenamento: só nesta tela */
    }
    subs.forEach((f) => f());
  };
  return (
    <section aria-labelledby={`hub-${id}`} className="flex flex-col gap-2.5">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls={`hub-${id}-body`}
          className="flex min-h-11 flex-1 items-center gap-2 text-left"
        >
          <h2 id={`hub-${id}`} className="font-display text-xl leading-tight">
            {title}
          </h2>
          <svg
            aria-hidden
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={`text-texto-3 transition-transform motion-reduce:transition-none ${collapsed ? "-rotate-90" : ""}`}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {aside}
      </div>
      <div id={`hub-${id}-body`} hidden={collapsed} className="flex flex-col gap-2.5">
        {children}
      </div>
    </section>
  );
}

/** Falha ao buscar uma seção: avisa (não mostra zero) e deixa tentar de novo. */
export function RetryCard({ what }: { what: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-uva p-3 text-sm text-texto-2">
      <span>Não deu para carregar {what}.</span>
      <Button
        variant="fantasma"
        size="md"
        loading={loading}
        onClick={() => {
          setLoading(true);
          router.refresh();
          setTimeout(() => setLoading(false), 1500);
        }}
      >
        Tentar de novo
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- Check-in

export type HubSummary = {
  checkins_today: number;
  points_today: number;
  streak_days: number;
  last_checkins: { at: string; delta: number }[];
  missions: { checkin: boolean; box: boolean; cycle_complete: boolean; social: boolean };
  box_rank: { position: number; found: number; participants: number } | null;
};

/**
 * Check-in (RN10): usa o do_checkin de sempre. O servidor decide se está liberado, quanto vale
 * e quando libera de novo; a tela só mostra e espera a resposta (cliques repetidos são recusados lá).
 */
export function HubCheckin({ nextAt, summary }: { nextAt: string | null; summary: HubSummary | null }) {
  // Sem ler o relógio na renderização: se o horário já passou, a contagem chega a zero e libera o botão.
  const [ready, setReady] = useState(!nextAt);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const checkin = async () => {
    if (loading) return;
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("do_checkin");
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Check-in feito: +10 pontos");
    setReady(false);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-uva p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-bold text-texto-2">Check-in</span>
          {ready ? (
            <span className="font-bold text-mar">Disponível agora</span>
          ) : (
            <span className="text-sm text-texto-2">
              Próximo em{" "}
              <strong className="text-texto">{nextAt ? <Countdown to={nextAt} onDone={() => setReady(true)} /> : "…"}</strong>
            </span>
          )}
        </div>
        <Button variant="destaque" size="md" disabled={!ready} loading={loading} onClick={checkin} className="shrink-0">
          {ready ? "Fazer check-in" : "Aguarde"}
        </Button>
      </div>
      {summary ? (
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Sequência" value={`${summary.streak_days} ${summary.streak_days === 1 ? "dia" : "dias"}`} gold={summary.streak_days >= 3} />
          <Stat label="Hoje" value={`${summary.checkins_today}×`} />
          <Stat label="Pontos hoje" value={`+${summary.points_today}`} />
        </div>
      ) : (
        <p className="text-xs text-texto-3">Sequência e histórico indisponíveis no momento.</p>
      )}
      {summary?.last_checkins.length ? (
        <>
          <button type="button" onClick={() => setHistory((v) => !v)} aria-expanded={history} className="min-h-11 self-start text-sm font-bold text-lilas">
            {history ? "Esconder histórico" : "Ver histórico"}
          </button>
          {history ? (
            <ul className="flex flex-col gap-1 text-sm text-texto-2">
              {summary.last_checkins.map((c) => (
                <li key={c.at} className="flex justify-between border-b border-uva-clara py-1.5">
                  <span>{dateTime(c.at)}</span>
                  <span className="text-sol">+{c.delta}</span>
                </li>
              ))}
              <li className="pt-1">
                <Link href="/inicio/carteira" className="font-bold">
                  Ver extrato completo
                </Link>
              </li>
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Stat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className="flex flex-col rounded-2xl bg-uva-clara px-2 py-2">
      <span className={`font-display text-lg leading-tight tabular ${gold ? "text-sol" : "text-texto"}`}>{value}</span>
      <span className="text-[11px] text-texto-3">{label}</span>
    </div>
  );
}
