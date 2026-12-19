import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { DEFAULT_LIMITS, type StickerLibrary } from "@/lib/stickers";
import { createClient } from "@/lib/supabase/server";
import { PackManager } from "./manager";

export const metadata: Metadata = { title: "Figurinhas" };

/** Bræts Stickers+: meus pacotes, oficiais (staff) e limites (Liderança). */
export default async function FigurinhasPage() {
  await requireProfile();
  const supabase = await createClient();
  const [{ data }, { data: leader }] = await Promise.all([supabase.rpc("sticker_library"), supabase.rpc("has_leader_powers")]);
  const lib = data as StickerLibrary | null;
  return (
    <>
      <TopBar title="Figurinhas" />
      <Link href="/social/chat" className="-mt-2 text-sm font-bold">
        ← Conversas
      </Link>
      <PackManager
        initial={lib ?? { packs: [], favorites: [], recents: [], limits: DEFAULT_LIMITS, can_manage_official: false }}
        leader={Boolean(leader)}
      />
    </>
  );
}
