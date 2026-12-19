"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Countdown } from "@/components/countdown";
import { Confirm, errorMessage, useToast } from "@/components/overlay";
import { Button, Notice, Panel, textareaClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { fire } from "@/lib/supabase/fire";

/** Check-in: +10 pontos a cada 1 hora (RN10, Presentes 2.2). */
export function CheckinPanel({ points, nextAt }: { points: number; nextAt: string | null }) {
  const [loading, setLoading] = useState(false);
  // Sem ler o relógio na renderização: se o horário já passou, a contagem chega a zero e libera o botão.
  const [ready, setReady] = useState(!nextAt);
  const toast = useToast();
  const router = useRouter();

  const checkin = async () => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("do_checkin");
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Check-in feito: +10 pontos");
    setReady(false);
    router.refresh();
  };

  return (
    <Panel className="flex items-center justify-between gap-3">
      <div className="flex flex-col">
        <span className="text-sm text-texto-2">Seus pontos</span>
        <span className="font-display text-4xl leading-none text-sol tabular">{points}</span>
      </div>
      {ready ? (
        <Button variant="destaque" loading={loading} onClick={checkin}>
          Fazer check-in
        </Button>
      ) : (
        <span className="text-right text-sm text-texto-2">
          Próximo check-in em
          <br />
          <strong className="text-texto">
            {nextAt ? <Countdown to={nextAt} onDone={() => setReady(true)} /> : null}
          </strong>
        </span>
      )}
    </Panel>
  );
}

/** Escrever depoimento (RN09). */
export function WriteTestimonial({ targetId, targetName }: { targetId: string; targetName: string }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const submit = async () => {
    if (!text.trim()) return;
    setLoading(true);
    const { error } = await supabaseBrowser().from("testimonials").insert({ target_id: targetId, content: text.trim() });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setText("");
    toast(`Depoimento enviado. Ele aparece quando ${targetName} aprovar.`);
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="depoimento" className="sr-only">
        Escrever depoimento
      </label>
      <textarea
        id="depoimento"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Escreva um depoimento"
        className={textareaClass}
      />
      <Button variant="primario" size="md" loading={loading} disabled={!text.trim()} onClick={submit} className="self-end">
        Enviar depoimento
      </Button>
    </div>
  );
}

/** Desativar o próprio perfil (RN00.4). */
export function DeactivateSelf({ isLeader }: { isLeader: boolean }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  if (isLeader) {
    return <Notice>Para desativar seu perfil, passe a liderança antes, em Admin.</Notice>;
  }
  return (
    <>
      <Button variant="link" onClick={() => setOpen(true)} className="self-start text-coral">
        Desativar meu perfil
      </Button>
      <Confirm
        open={open}
        title="Desativar seu perfil?"
        message="Você some das listas e da Social. Seu cargo, pontos, equipe e histórico ficam guardados, e você pode reativar quando quiser."
        confirmLabel="Desativar perfil"
        destructive
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setLoading(true);
          const { error } = await supabaseBrowser().rpc("deactivate_self");
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          router.replace("/reativar");
        }}
      />
    </>
  );
}

/** Registra a visita ao perfil de outra pessoa (RN08). */
export function VisitTracker({ profileId }: { profileId: string }) {
  useEffect(() => {
    fire(supabaseBrowser().rpc("visit_profile", { p_profile: profileId }));
  }, [profileId]);
  return null;
}
