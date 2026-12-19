import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { Composer } from "./composer";
import { ReelComposer } from "./reel-composer";

export const metadata: Metadata = { title: "Nova publicação" };

/** Nova publicação: fotos (carrossel) ou reel (vídeo em pé). Story tem tela própria. */
export default async function PublicarPage({ searchParams }: PageProps<"/social/publicar">) {
  const me = await requireProfile();
  const { tipo } = await searchParams;
  const reel = tipo === "reel";
  const tabs = [
    { href: "/social/publicar", label: "📷 Fotos", active: !reel },
    { href: "/social/publicar?tipo=reel", label: "🎬 Reel", active: reel },
    { href: "/social/stories/novo", label: "⭕ Story", active: false },
  ];
  return (
    <>
      <TopBar title={reel ? "Novo reel" : "Nova publicação"} />
      <Link href="/social" className="self-start text-sm font-bold">
        ← Voltar ao feed
      </Link>
      <nav aria-label="Tipo de publicação" className="flex gap-1 rounded-full bg-uva p-1">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            replace
            aria-current={t.active ? "page" : undefined}
            className={`flex h-10 flex-1 items-center justify-center rounded-full text-sm font-bold no-underline ${t.active ? "bg-roxo text-white!" : "text-texto-2!"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {reel ? <ReelComposer key="reel" meId={me.id} /> : <Composer key="fotos" meId={me.id} />}
    </>
  );
}
