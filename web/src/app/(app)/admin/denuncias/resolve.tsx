"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, Field, textareaClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Encerrar uma denúncia: resolver (e, se for depoimento, remover) ou arquivar sem ação. */
export function ResolveReport({ id, canRemove }: { id: string; canRemove: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const finish = async (status: "RESOLVED" | "DISMISSED", remove: boolean, key: string, msg: string) => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc("resolve_report", {
      p_id: id,
      p_status: status,
      p_note: note,
      p_remove_content: remove,
    });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    setOpen(false);
    toast(msg);
    router.refresh();
  };

  return (
    <>
      <Button size="md" variant="fantasma" className="self-start" onClick={() => setOpen(true)}>
        Analisar
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Encerrar denúncia">
        <Field label="Anotação (opcional)">
          <textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={textareaClass} />
        </Field>
        {canRemove ? (
          <Button variant="destrutivo" loading={loading === "remove"} onClick={() => finish("RESOLVED", true, "remove", "Depoimento removido")}>
            Remover o depoimento
          </Button>
        ) : null}
        <Button loading={loading === "ok"} onClick={() => finish("RESOLVED", false, "ok", "Denúncia resolvida")}>
          Marcar como resolvida
        </Button>
        <Button variant="link" loading={loading === "no"} onClick={() => finish("DISMISSED", false, "no", "Denúncia arquivada")}>
          Arquivar sem ação
        </Button>
      </Sheet>
    </>
  );
}
