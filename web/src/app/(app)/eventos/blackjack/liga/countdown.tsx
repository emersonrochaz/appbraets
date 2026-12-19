"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};

/** Contagem regressiva (dias, horas, minutos) até um horário. */
export function Countdown({ to, label }: { to: string; label: string }) {
  const now = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 1000), () => 0);
  if (!now) return null;
  const left = Math.max(0, Math.floor(new Date(to).getTime() / 1000) - now);
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const sec = left % 60;
  return (
    <p className="mt-2 text-sm text-white/90" aria-live="off">
      {label}{" "}
      <strong className="font-display text-lg tabular text-white">
        {d > 0 ? `${d}d ` : ""}
        {String(h).padStart(2, "0")}h {String(m).padStart(2, "0")}m {d === 0 ? `${String(sec).padStart(2, "0")}s` : ""}
      </strong>
    </p>
  );
}
