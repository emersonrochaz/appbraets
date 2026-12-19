"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, inputClass, LockIcon } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Minhas gemas (RN01): abaixo de 200 não dá para confirmar presença. */
export function GemsForm({ initial, compact }: { initial: number; compact?: boolean }) {
  const [value, setValue] = useState(String(initial));
  const [saved, setSaved] = useState(initial);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const save = async () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) return toast("Informe um número inteiro de gemas.", "erro");
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("set_gems", { p_gems: n });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setSaved(n);
    toast("Gemas salvas");
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="gems" className={compact ? "text-sm font-bold text-texto-2" : "font-bold"}>
        {compact ? "Atualizar minhas gemas" : "Minhas gemas"}
      </label>
      <div className="flex gap-2">
        <input
          id="gems"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
          className={inputClass + " tabular text-right"}
        />
        <Button onClick={save} loading={loading} disabled={String(saved) === value} className="shrink-0">
          Salvar
        </Button>
      </div>
      {saved < 200 ? (
        <p className="flex items-center gap-2 text-sm text-sol">
          <LockIcon /> Com menos de 200 gemas você não consegue confirmar presença nos eventos.
        </p>
      ) : null}
    </div>
  );
}
