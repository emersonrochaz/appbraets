"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/components/overlay";
import { Button, Field, inputClass, Notice, textareaClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX = 5 * 1024 * 1024;

type Pick = { file: File; url: string };

/** Ocorrência (RN20): 1 a 5 prints + contexto → análise da IA → abre o caso. */
export function IncidentForm({ userId }: { userId: string }) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [context, setContext] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [nick, setNick] = useState("");
  const [conflict, setConflict] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<null | "upload" | "analise">(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const urls = useRef<string[]>([]);
  useEffect(() => {
    urls.current = picks.map((p) => p.url);
  }, [picks]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const next = [...picks];
    for (const f of Array.from(files)) {
      if (!TYPES.includes(f.type)) {
        setError(`"${f.name}" não é PNG, JPG nem WEBP.`);
        continue;
      }
      if (f.size > MAX) {
        setError(`"${f.name}" passa de 5 MB.`);
        continue;
      }
      if (next.length >= 5) {
        setError("Cada caso aceita no máximo 5 prints.");
        break;
      }
      next.push({ file: f, url: URL.createObjectURL(f) });
    }
    setPicks(next);
    if (input.current) input.current.value = "";
  };

  const remove = (i: number) => {
    URL.revokeObjectURL(picks[i].url);
    setPicks((p) => p.filter((_, j) => j !== i));
  };

  const submit = async () => {
    setError(null);
    setStage("upload");
    const supabase = supabaseBrowser();
    const images: { path: string; mediaType: string; size: number }[] = [];
    // Os prints vão direto para o bucket privado, na pasta de quem envia.
    for (const p of picks) {
      const ext = p.file.type.split("/")[1];
      const path = `${userId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("mod-evidence").upload(path, p.file, { contentType: p.file.type });
      if (upErr) {
        setStage(null);
        setError(errorMessage(upErr));
        return;
      }
      images.push({ path, mediaType: p.file.type, size: p.file.size });
    }
    setStage(conflict ? "upload" : "analise");
    try {
      const res = await fetch("/api/moderacao/analisar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ images, context, discordId, nick, conflict }),
      });
      const data = await res.json();
      if (data.caseId) {
        router.push(`/moderacao/casos/${data.caseId}${data.aiFailed ? "?ia=falhou" : ""}`);
        return;
      }
      setStage(null);
      setError(data.error ?? "Não deu para analisar agora.");
    } catch {
      setStage(null);
      setError("A conexão caiu durante a análise. Confira em Casos se o caso foi criado.");
    }
  };

  if (stage === "analise") {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-live="polite">
        <p className="font-bold">Analisando os prints…</p>
        <p className="text-sm text-texto-2">Isso pode levar até alguns minutos. Não feche esta tela.</p>
        {[80, 56, 64, 40, 72].map((w, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-2xl bg-uva p-4">
            <span className="h-3 w-24 animate-pulse rounded bg-uva-clara" />
            <span className="h-3 animate-pulse rounded bg-uva-clara" style={{ width: `${w}%` }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="font-bold">Prints da ocorrência (até 5)</span>
        <div className="flex flex-wrap gap-2">
          {picks.length < 5 ? (
            <button
              type="button"
              onClick={() => input.current?.click()}
              aria-label="Adicionar print"
              className="flex size-[72px] items-center justify-center rounded-xl border-2 border-dashed border-borda text-3xl text-texto-2"
            >
              +
            </button>
          ) : null}
          {picks.map((p, i) => (
            <div key={p.url} className="relative size-[72px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Print ${i + 1}`} className="size-full rounded-xl object-cover" />
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Tirar o print ${i + 1}`}
                className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full bg-coral-escuro text-sm text-white"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => add(e.target.files)} />
        <span className="text-xs text-texto-3">PNG, JPG ou WEBP, até 5 MB cada. Os prints ficam guardados por 90 dias.</span>
      </div>

      <Field label="O que aconteceu? (opcional)" hint="Canal, quem denunciou, o que veio antes do print.">
        <textarea value={context} maxLength={4000} onChange={(e) => setContext(e.target.value)} className={textareaClass} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Nick do envolvido">
          <input value={nick} maxLength={64} onChange={(e) => setNick(e.target.value)} className={inputClass} />
        </Field>
        <Field label="ID do Discord">
          <input value={discordId} maxLength={32} inputMode="numeric" onChange={(e) => setDiscordId(e.target.value.trim())} className={inputClass} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-bold">O caso envolve você, um amigo ou parente?</legend>
        <div className="flex gap-2">
          {[
            { v: true, l: "Sim" },
            { v: false, l: "Não" },
          ].map((o) => (
            <label key={o.l} className="flex min-h-11 flex-1 items-center gap-2 rounded-xl bg-uva-clara px-3">
              <input type="radio" name="conflito" checked={conflict === o.v} onChange={() => setConflict(o.v)} className="size-5 accent-roxo" />
              {o.l}
            </label>
          ))}
        </div>
        {conflict ? <Notice tone="warn">O app não sugere punição quando o caso envolve você. Ele registra o caso para você passar a um tier acima.</Notice> : null}
      </fieldset>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button loading={stage === "upload"} disabled={picks.length === 0} onClick={submit}>
        {conflict ? "Registrar caso" : "Analisar"}
      </Button>
    </div>
  );
}
