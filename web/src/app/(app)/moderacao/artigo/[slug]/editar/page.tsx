import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireModAccess } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ArticleEditor } from "./editor";

export const metadata: Metadata = { title: "Editar página" };

export default async function EditarArtigoPage({ params }: PageProps<"/moderacao/artigo/[slug]/editar">) {
  const profile = await requireModAccess();
  const { slug } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("server_mod_articles").select("id, slug, title, body_md").eq("slug", slug).maybeSingle();
  if (!a) notFound();
  return (
    <>
      <Link href={`/moderacao/artigo/${a.slug}`} className="text-sm">
        ← Voltar sem salvar
      </Link>
      <ArticleEditor id={a.id} slug={a.slug} title={a.title} body={a.body_md} userId={profile.id} />
    </>
  );
}
