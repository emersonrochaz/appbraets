"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice, Panel, textareaClass } from "@/components/ui";
import {
  CASE_ACTION_LABEL,
  ESCALATION_LABEL,
  formatMinutes,
  nextTier,
  type Analise,
  type CaseAction,
  type EscalationTarget,
} from "@/lib/moderation/schema";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { ModTier } from "@/lib/types";

export function CopyBlock({ title, text }: { title: string; text: string }) {
  const toast = useToast();
  return (
    <Panel className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">{title}</h3>
        <Button
          variant="fantasma"
          size="md"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast("Texto copiado");
            } catch {
              toast("Não deu para copiar. Selecione o texto.", "erro");
            }
          }}
        >
          Copiar
        </Button>
      </div>
      <p className="whitespace-pre-line rounded-xl bg-noite p-3 font-mono text-sm text-texto-2">{text}</p>
    </Panel>
  );
}

export function RetryButton({ caseId }: { caseId: string }) {
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <Button
      variant="contorno"
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          const res = await fetch("/api/moderacao/analisar", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ caseId }),
          });
          const data = await res.json();
          if (data.aiFailed) toast("A IA não analisou de novo. Você pode decidir sem a IA.", "erro");
          else if (data.error) toast(data.error, "erro");
          else toast("Análise pronta");
        } catch {
          toast("A conexão caiu. Tente de novo.", "erro");
        } finally {
          setLoading(false);
          router.replace(`/moderacao/casos/${caseId}`);
          router.refresh();
        }
      }}
    >
      {loading ? "Analisando os prints…" : "Tentar de novo"}
    </Button>
  );
}

const ACTION_FROM_AI: Record<Analise["acao_sugerida"], CaseAction> = {
  NENHUMA: "NONE",
  ADVERTENCIA: "WARNING",
  MUTE: "MUTE",
  APAGAR_MENSAGENS: "DELETE_MESSAGES",
  ESCALAR: "ESCALATED",
};

/** Registrar decisão (RN21): a ação de fato tomada no Discord, dentro do limite do tier. */
export function DecideButton({
  caseId,
  tier,
  muteLimit,
  onlyEscalate,
  hasAI,
  suggestion,
  label,
}: {
  caseId: string;
  tier: ModTier;
  muteLimit: number | null;
  onlyEscalate: boolean;
  hasAI: boolean;
  suggestion: { action: Analise["acao_sugerida"]; mute: number | null; escalateTo: EscalationTarget | null } | null;
  label: string;
}) {
  const initial: CaseAction = onlyEscalate ? "ESCALATED" : suggestion ? ACTION_FROM_AI[suggestion.action] : "NONE";
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<CaseAction>(initial);
  const [minutes, setMinutes] = useState(String(suggestion?.mute ?? 60));
  const [target, setTarget] = useState<EscalationTarget>(suggestion?.escalateTo ?? nextTier(tier));
  const [followed, setFollowed] = useState<boolean | null>(hasAI ? true : null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const mins = Number(minutes);
  const overLimit = action === "MUTE" && muteLimit !== null && mins > muteLimit;
  const actions: CaseAction[] = onlyEscalate ? ["ESCALATED"] : ["NONE", "WARNING", "MUTE", "DELETE_MESSAGES", "ESCALATED"];

  const save = async () => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("decide_case", {
      p_case: caseId,
      p_action: action,
      p_mute_minutes: action === "MUTE" ? mins : null,
      p_escalated_to: action === "ESCALATED" ? target : null,
      p_followed_ai: hasAI ? followed : null,
      p_note: note,
    });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Decisão registrada");
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <Button className="flex-1" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Registrar decisão">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-texto-2">O que você fez no Discord?</legend>
          {actions.map((a) => (
            <label key={a} className="flex min-h-11 items-center gap-3 rounded-xl bg-uva-clara px-3">
              <input type="radio" name="acao" checked={action === a} onChange={() => setAction(a)} className="size-5 accent-roxo" />
              {a === "ESCALATED" ? "Escalei o caso" : CASE_ACTION_LABEL[a]}
            </label>
          ))}
        </fieldset>

        {action === "MUTE" ? (
          <Field
            label="Duração do mute (minutos)"
            hint={muteLimit ? `Seu limite: ${formatMinutes(muteLimit)}.` : undefined}
            error={overLimit ? `Seu limite é mute de até ${muteLimit! / 60} h. Registre como escalado.` : null}
          >
            <input
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
              aria-invalid={overLimit}
              className={inputClass}
            />
          </Field>
        ) : null}

        {action === "ESCALATED" ? (
          <Field label="Para quem você passou o caso?">
            <select value={target} onChange={(e) => setTarget(e.target.value as EscalationTarget)} className={inputClass}>
              {(Object.keys(ESCALATION_LABEL) as EscalationTarget[]).map((t) => (
                <option key={t} value={t}>
                  {ESCALATION_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {hasAI ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold text-texto-2">Seguiu a sugestão da IA?</legend>
            <div className="flex gap-2">
              {[
                { v: true, l: "Sim" },
                { v: false, l: "Não" },
              ].map((o) => (
                <label key={o.l} className="flex min-h-11 flex-1 items-center gap-2 rounded-xl bg-uva-clara px-3">
                  <input type="radio" name="seguiu" checked={followed === o.v} onChange={() => setFollowed(o.v)} className="size-5 accent-roxo" />
                  {o.l}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <Field label="Observação (opcional)">
          <textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className={textareaClass} />
        </Field>
        {onlyEscalate ? <Notice tone="warn">Este caso envolve você: só dá para registrar como escalado.</Notice> : null}
        <Button loading={loading} disabled={overLimit || (action === "MUTE" && !(mins > 0))} onClick={save}>
          Registrar decisão
        </Button>
      </Sheet>
    </>
  );
}

export function ArchiveButton({ caseId }: { caseId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <>
      <Button variant="fantasma" onClick={() => setOpen(true)}>
        Arquivar
      </Button>
      <Confirm
        open={open}
        title="Arquivar este caso?"
        message="O caso sai da lista principal e fica em Arquivados. Nada é apagado."
        confirmLabel="Arquivar caso"
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setLoading(true);
          const { error } = await supabaseBrowser().rpc("archive_case", { p_case: caseId });
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          toast("Caso arquivado");
          setOpen(false);
          router.refresh();
        }}
      />
    </>
  );
}
