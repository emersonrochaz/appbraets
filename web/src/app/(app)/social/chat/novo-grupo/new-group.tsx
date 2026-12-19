"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass, textareaClass } from "@/components/ui";
import { GROUP_CATEGORY_LABEL, STAFF_CATEGORIES, type GroupCategory } from "@/lib/chat";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { PeoplePicker, type Candidate } from "../c/[id]/group";

export function NewGroupForm({ staff }: { staff: boolean }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<GroupCategory>("GERAL");
  const [picked, setPicked] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  const categories = (Object.keys(GROUP_CATEGORY_LABEL) as GroupCategory[]).filter((c) => staff || !STAFF_CATEGORIES.includes(c));

  const create = async () => {
    setError(null);
    if (!title.trim()) return setError("Dê um nome ao grupo.");
    if (!picked.length) return setError("Escolha pelo menos uma pessoa.");
    setBusy(true);
    const { data, error: e } = await supabaseBrowser().rpc("create_group", {
      p_title: title,
      p_description: description,
      p_category: category,
      p_members: picked.map((p) => p.id),
    });
    if (e) {
      setBusy(false);
      setError(errorMessage(e));
      return;
    }
    toast("Grupo criado");
    router.replace(`/social/chat/c/${data as string}`);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <Field label="Nome do grupo">
        <input className={inputClass} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Equipe do evento de sábado" />
      </Field>
      <Field label="Descrição (opcional)" hint="Regras, objetivo ou avisos. Dá para mudar depois.">
        <textarea className={textareaClass} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-texto-2">Tipo de grupo</legend>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={`h-9 rounded-full px-3.5 text-sm font-bold ${category === c ? "bg-lilas text-tinta" : "bg-uva text-texto-2"}`}
            >
              {GROUP_CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        {!staff ? <span className="text-xs text-texto-3">Grupos de Administração e Moderação são criados pela staff.</span> : null}
      </fieldset>
      <section className="flex flex-col gap-1.5">
        <h2 className="text-sm font-semibold text-texto-2">Integrantes ({picked.length})</h2>
        <PeoplePicker conversationId={null} picked={picked} onChange={setPicked} />
        <span className="text-xs text-texto-3">Quem só aceita mensagens de amigos entra pelo link de convite (em Dados do grupo).</span>
      </section>
      {error ? <p role="alert" className="text-sm text-coral">{error}</p> : null}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] flex flex-col gap-2 bg-noite/95 py-2">
        <Button type="submit" loading={busy}>
          Criar grupo
        </Button>
        <Link href="/social/chat" className="self-center text-sm">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
