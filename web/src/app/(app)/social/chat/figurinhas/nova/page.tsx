import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { DEFAULT_LIMITS, type StickerLibrary } from "@/lib/stickers";
import { createClient } from "@/lib/supabase/server";
import { StickerEditor } from "./editor";

export const metadata: Metadata = { title: "Nova figurinha" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function NovaFigurinhaPage({ searchParams }: PageProps<"/social/chat/figurinhas/nova">) {
  const me = await requireProfile();
  const sp = await searchParams;
  const conv = typeof sp.conv === "string" && UUID.test(sp.conv) ? sp.conv : null;
  const pack = typeof sp.pack === "string" && UUID.test(sp.pack) ? sp.pack : null;
  // Arquivos recebidos pelo menu Compartilhar: só da pasta de importação da própria pessoa.
  const imports = typeof sp.import === "string"
    ? sp.import.split(",").filter((p) => p.startsWith(`${me.id}/import/`) && !p.includes("..")).slice(0, 4)
    : [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("sticker_library");
  const lib = data as StickerLibrary | null;
  return (
    <>
      <TopBar title="Nova figurinha" />
      <Link href={conv ? `/social/chat/c/${conv}` : "/social/chat/figurinhas"} className="-mt-2 text-sm font-bold">
        ← Voltar
      </Link>
      <StickerEditor
        meId={me.id}
        packs={lib?.packs ?? []}
        canOfficial={lib?.can_manage_official ?? false}
        limits={lib?.limits ?? DEFAULT_LIMITS}
        conversationId={conv}
        initialPack={pack}
        importPaths={imports}
      />
    </>
  );
}
