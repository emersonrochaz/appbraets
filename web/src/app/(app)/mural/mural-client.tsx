"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, Field, inputClass, LockIcon, Notice, textareaClass } from "@/components/ui";
import { brasiliaLocalToIso } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";

function useRpc() {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const run = async (fn: string, args: Record<string, unknown>, okMsg: string) => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc(fn, args);
    setLoading(false);
    if (error) {
      toast(errorMessage(error), "erro");
      return false;
    }
    toast(okMsg);
    router.refresh();
    return true;
  };
  return { run, loading };
}

/** Confirmar e cancelar presença (RN05). */
export function AttendButton({ eventId, confirmed, gems }: { eventId: string; confirmed: boolean; gems: number }) {
  const { run, loading } = useRpc();
  if (confirmed) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold text-mar">✓ Sua presença está confirmada</p>
        <Button variant="contorno" loading={loading} onClick={() => run("cancel_attendance", { p_event: eventId }, "Presença cancelada")}>
          Cancelar presença
        </Button>
      </div>
    );
  }
  const blocked = gems < 200;
  return (
    <div className="flex flex-col gap-2">
      <Button variant="destaque" disabled={blocked} loading={loading} onClick={() => run("attend_event", { p_event: eventId }, "Presença confirmada")}>
        Confirmar presença
      </Button>
      {blocked ? (
        <p className="flex items-center gap-2 text-sm text-sol">
          <LockIcon /> Você precisa de pelo menos 200 gemas. Atualize suas gemas na Início.
        </p>
      ) : null}
    </div>
  );
}

/** Criar evento (RN04) — só staff vê. */
export function CreateEventButton() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [when, setWhen] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const { run, loading } = useRpc();

  const submit = async () => {
    setErr(null);
    if (!title.trim() || !description.trim() || !when) return setErr("Preencha título, descrição e data e hora.");
    const ok = await run(
      "create_event",
      { p_title: title, p_description: description, p_scheduled_at: brasiliaLocalToIso(when) },
      "Evento publicado",
    );
    if (ok) {
      setOpen(false);
      setTitle("");
      setDescription("");
      setWhen("");
    }
  };

  return (
    <>
      <Button variant="destaque" onClick={() => setOpen(true)}>
        Criar evento
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Criar evento">
        <Field label="Título">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={inputClass} />
        </Field>
        <Field label="Descrição e regras">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} />
        </Field>
        <Field label="Data e hora (horário de Brasília)">
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputClass} />
        </Field>
        {err ? <Notice tone="error">{err}</Notice> : null}
        <Button variant="destaque" loading={loading} onClick={submit}>
          Publicar evento
        </Button>
      </Sheet>
    </>
  );
}

/** Encerrar e remover (RN06) — Líder e Admin. */
export function EventMenu({ id, title, open }: { id: string; title: string; open: boolean }) {
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<"close" | "delete" | null>(null);
  const { run, loading } = useRpc();
  return (
    <>
      <button
        type="button"
        aria-label={`Mais ações para ${title}`}
        onClick={() => setMenu(true)}
        className="flex size-11 items-center justify-center text-texto-2"
      >
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      <Sheet open={menu} onClose={() => setMenu(false)} title={title}>
        {open ? (
          <Button variant="fantasma" onClick={() => { setMenu(false); setConfirm("close"); }}>
            Encerrar evento
          </Button>
        ) : null}
        <Button variant="destrutivo" onClick={() => { setMenu(false); setConfirm("delete"); }}>
          Remover evento
        </Button>
      </Sheet>
      <Confirm
        open={confirm === "close"}
        title={`Encerrar ${title}?`}
        message="Ninguém mais confirma nem cancela presença. A lista de confirmados fica guardada."
        confirmLabel="Encerrar evento"
        loading={loading}
        onClose={() => setConfirm(null)}
        onConfirm={async () => { if (await run("close_event", { p_event: id }, "Evento encerrado")) setConfirm(null); }}
      />
      <Confirm
        open={confirm === "delete"}
        title={`Remover ${title}?`}
        message="O evento e a lista de confirmados somem do Mural e da Início. Não dá para desfazer."
        confirmLabel="Remover evento"
        destructive
        loading={loading}
        onClose={() => setConfirm(null)}
        onConfirm={async () => { if (await run("delete_event", { p_event: id }, "Evento removido")) setConfirm(null); }}
      />
    </>
  );
}
