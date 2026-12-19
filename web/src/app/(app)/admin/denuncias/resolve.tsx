"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet, useToast } from "@/components/overlay";
import { Button, Field, textareaClass } from "@/components/ui";
import { resolveReport } from "./actions";

/** Encerrar uma denúncia: resolver (e, se for depoimento, remover) ou arquivar sem ação. */
const REMOVE_LABEL = { TESTIMONIAL: "Remover o depoimento", POST: "Remover a publicação", COMMENT: "Remover o comentário", MESSAGE: "Apagar a mensagem para todos", GIFT: "Esconder o presente e apagar o recado" } as const;

export function ResolveReport({ id, removable }: { id: string; removable: keyof typeof REMOVE_LABEL | null }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const finish = async (status: "RESOLVED" | "DISMISSED", remove: boolean, key: string, msg: string) => {
    setLoading(key);
    const { error } = await resolveReport(id, status, note, remove);
    setLoading(null);
    if (error) return toast(error, "erro");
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
        {removable ? (
          <Button variant="destrutivo" loading={loading === "remove"} onClick={() => finish("RESOLVED", true, "remove", "Conteúdo removido")}>
            {REMOVE_LABEL[removable]}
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
