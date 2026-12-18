"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BoxTrail } from "@/components/box-trail";
import { Countdown } from "@/components/countdown";
import { errorMessage, useToast } from "@/components/overlay";
import { Button } from "@/components/ui";
import { time } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type BoxMark = {
  box_number: number;
  coord_x: number;
  coord_y: number;
  created_at: string;
  users: { nickname: string } | null;
};

export function BoxClient({ cycleStart, nextCycle, initial }: { cycleStart: string; nextCycle: string; initial: BoxMark[] }) {
  const [marks, setMarks] = useState<BoxMark[]>(initial);
  const [selected, setSelected] = useState<number | null>(null);
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const morning = new Date(cycleStart).getUTCHours() === 12;

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("cycle_boxes")
      .select("box_number, coord_x, coord_y, created_at, users:found_by(nickname)")
      .eq("cycle_started_at", cycleStart)
      .order("created_at", { ascending: true });
    if (data) setMarks(data as unknown as BoxMark[]);
  }, [cycleStart]);

  // Pinos ao vivo para todos (RN12).
  useEffect(() => {
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel(`box-${cycleStart}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "cycle_boxes" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [cycleStart, load]);

  const found = new Map(marks.map((m) => [m.box_number, m]));
  const complete = marks.length >= 20;

  const tapMap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selected) {
      setInfo("Escolha primeiro o número do box.");
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setPending({
      x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)),
    });
  };

  const confirm = async () => {
    if (!selected || !pending) return;
    setSaving(true);
    const { error } = await supabaseBrowser().rpc("mark_box", { p_box: selected, p_x: pending.x, p_y: pending.y });
    setSaving(false);
    setPending(null);
    if (error) {
      toast(errorMessage(error), "erro");
      await load();
      return;
    }
    toast(`Box ${selected} marcado`);
    setSelected(null);
    await load();
  };

  const route = marks.map((m) => `${m.coord_x},${m.coord_y}`).join(" ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <span className="font-bold">
            Ciclo da {morning ? "manhã" : "noite"} <span className="ml-1 text-sm text-mar">● ao vivo</span>
          </span>
          <span className="text-sm text-texto-2">Vira às {morning ? "21h" : "9h"}</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="font-display text-4xl text-sol tabular">
            {marks.length} <span className="text-xl text-texto-2">de 20</span>
          </span>
          <span className="text-sm text-texto-2">
            faltam <Countdown to={nextCycle} onDone={() => router.refresh()} />
          </span>
        </div>
        <BoxTrail found={marks.length} />
      </div>

      <div
        className="relative w-full cursor-crosshair overflow-hidden rounded-3xl bg-uva"
        onClick={tapMap}
        role="application"
        aria-label="Mapa dos boxes. Escolha o número do box e toque onde ele estava."
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mapa-box.webp" alt="" className="block w-full select-none" draggable={false} />
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {marks.length > 1 ? (
            <>
              <polyline points={route} fill="none" stroke="#140C2B" strokeWidth="1.4" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 6 }} />
              <polyline points={route} fill="none" stroke="#FFC83D" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
            </>
          ) : null}
        </svg>
        {marks.map((m, i) => (
          <Pin key={m.box_number} x={m.coord_x} y={m.coord_y} n={m.box_number} last={i === marks.length - 1}
            label={`Box ${m.box_number}, marcado por ${m.users?.nickname ?? "alguém"} às ${time(m.created_at)}`} />
        ))}
        {pending && selected ? <Pin x={pending.x} y={pending.y} n={selected} provisional label={`Box ${selected}, provisório`} /> : null}
      </div>

      {pending && selected ? (
        <div className="flex items-center gap-2 rounded-2xl bg-uva p-3">
          <span className="flex-1 font-bold">O box {selected} estava aqui?</span>
          <Button variant="fantasma" size="md" onClick={() => setPending(null)}>
            Mover
          </Button>
          <Button size="md" loading={saving} onClick={confirm}>
            Marcar
          </Button>
        </div>
      ) : null}

      {complete ? (
        <p className="rounded-2xl bg-mar/15 p-4 font-bold text-mar">
          Ciclo completo! O próximo começa às {morning ? "21h" : "9h"}.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <h2 className="font-bold">Qual box você encontrou?</h2>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => {
              const f = found.get(n);
              const sel = selected === n;
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => {
                    if (f) {
                      setInfo(`Box ${n}: achado por ${f.users?.nickname ?? "alguém"} às ${time(f.created_at)}`);
                      return;
                    }
                    setInfo(null);
                    setPending(null);
                    setSelected(sel ? null : n);
                  }}
                  className={`h-11 rounded-xl text-base font-bold tabular ${
                    f ? "bg-mar/15 text-mar" : sel ? "bg-roxo text-white" : "border-2 border-borda text-texto"
                  }`}
                >
                  {f ? "✓" : ""}
                  {n}
                </button>
              );
            })}
          </div>
          <p className="min-h-5 text-sm text-texto-2" aria-live="polite">
            {info ?? (selected ? `Agora toque no mapa onde o box ${selected} estava.` : "Escolha o número e depois toque no mapa.")}
          </p>
        </div>
      )}
    </div>
  );
}

function Pin({ x, y, n, last, provisional, label }: { x: number; y: number; n: number; last?: boolean; provisional?: boolean; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className="pointer-events-none absolute flex size-7 -translate-x-1/2 -translate-y-full items-center justify-center"
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <span
        className={`absolute inset-0 rotate-45 rounded-[50%_50%_0_50%] border-2 ${
          provisional ? "border-dashed border-white bg-roxo/60" : last ? "border-white bg-sol" : "border-white bg-roxo"
        }`}
        style={{ transform: "rotate(45deg)" }}
      />
      <span className={`relative font-display text-sm ${last && !provisional ? "text-tinta" : "text-white"}`}>{n}</span>
    </span>
  );
}
