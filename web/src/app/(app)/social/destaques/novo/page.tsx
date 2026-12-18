import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { HighlightDetail } from "@/lib/types";
import { HighlightComposer } from "./highlight-composer";

export const metadata: Metadata = { title: "Novo destaque" };

/** Criar um destaque com fotos do celular, ou (`?id=`) adicionar fotos a um que já existe. */
export default async function NovoDestaquePage({ searchParams }: PageProps<"/social/destaques/novo">) {
  const me = await requireProfile();
  const { id } = await searchParams;
  let existing: { id: string; title: string } | null = null;
  if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("highlight_detail", { p_highlight: id });
    const h = data as HighlightDetail | null;
    if (h && h.owner_id === me.id) existing = { id: h.id, title: h.title };
  }
  return (
    <>
      <TopBar title={existing ? "Adicionar fotos" : "Novo destaque"} />
      <Link href="/social/eu" className="self-start text-sm font-bold">
        ← Voltar ao perfil
      </Link>
      <HighlightComposer meId={me.id} existing={existing} />
    </>
  );
}
