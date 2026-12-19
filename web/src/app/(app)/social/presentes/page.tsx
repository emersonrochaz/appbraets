import type { Metadata } from "next";
import { TopBar } from "@/components/shell/top-bar";
import type { CatalogGift } from "@/lib/gifts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { ProfileDetails } from "@/lib/types";
import { GiftStore, type Recipient, type SentGift } from "./store-client";

export const metadata: Metadata = { title: "Presentes" };

/** Loja de presentes 2.2: aberta pelo perfil (?para=usuario) ou pelo chat (&conversa=id). */
export default async function PresentesPage({ searchParams }: PageProps<"/social/presentes">) {
  const me = await requireProfile();
  const { para, aba, conversa } = await searchParams;
  const supabase = await createClient();

  const username = typeof para === "string" ? para.slice(0, 50) : null;
  const [{ data: catalog }, { data: sent }, recipient] = await Promise.all([
    supabase
      .from("gifts_catalog")
      .select("id, code, name, emoji, category, rarity, cost_points, enabled, purchase_mode, asset_path, thumb_path, sort_order, created_at")
      .not("code", "is", null)
      .neq("category", "CLASSICO")
      .order("sort_order"),
    aba === "enviados" ? supabase.rpc("my_sent_gifts", { p_limit: 60 }) : Promise.resolve({ data: null }),
    username && username !== me.username
      ? supabase.rpc("profile_details", { p_username: username }).then(({ data }) => {
          const p = data as ProfileDetails | null;
          return p
            ? ({ id: p.id, username: p.username, nickname: p.nickname, avatar_url: p.avatar_url, role: p.role, allow_gifts: p.allow_gifts } satisfies Recipient)
            : null;
        })
      : Promise.resolve(null),
  ]);

  return (
    <>
      <TopBar title="Presentes" />
      <GiftStore
        catalog={(catalog ?? []) as CatalogGift[]}
        points={me.checkin_points}
        meId={me.id}
        initialRecipient={recipient}
        shareToChat={typeof conversa === "string"}
        tab={aba === "enviados" ? "enviados" : "loja"}
        sent={(sent ?? []) as SentGift[]}
      />
    </>
  );
}
