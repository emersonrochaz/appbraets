"use client";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { countdown } from "@/lib/format";

// Relógio compartilhado: um tique por segundo.
const subscribe = (cb: () => void) => {
  const t = setInterval(cb, 1000);
  return () => clearInterval(t);
};
const getNow = () => Math.floor(Date.now() / 1000) * 1000;
const getServerNow = () => null;

/** Contagem regressiva; ao chegar a zero, recarrega a tela (virada do ciclo, check-in liberado). */
export function Countdown({ to, onDone }: { to: string; onDone?: () => void }) {
  const router = useRouter();
  const now = useSyncExternalStore(subscribe, getNow, getServerNow);
  const left = now === null ? null : new Date(to).getTime() - now;
  const finished = left !== null && left <= 0;

  useEffect(() => {
    if (!finished) return;
    if (onDone) onDone();
    else router.refresh();
    // só quando cruza o zero
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  return <span className="tabular">{left === null ? "…" : countdown(Math.max(0, left))}</span>;
}
