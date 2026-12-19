import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Notice } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { ProfileDetails } from "@/lib/types";

export const metadata: Metadata = { title: "Conversa" };

/** Link antigo /social/chat/<usuário> (perfil, notificações): abre a conversa privada certa. */
export default async function ConversaPorUsuario({ params }: PageProps<"/social/chat/[username]">) {
  const me = await requireProfile();
  const { username } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_details", { p_username: decodeURIComponent(username) });
  const partner = data as ProfileDetails | null;
  if (!partner) notFound();
  if (partner.id === me.id) redirect("/social/chat");
  const { data: conv } = await supabase.rpc("get_or_create_direct", { p_user: partner.id });
  if (conv) redirect(`/social/chat/c/${conv as string}`);
  return (
    <>
      <TopBar title="Conversa" />
      <Notice>{partner.nickname} só recebe mensagens de amigos. Peça amizade pelo perfil para conversar.</Notice>
      <Link href={`/social/perfil/${partner.username}`} className="self-start font-bold">
        Ver o perfil de {partner.nickname}
      </Link>
    </>
  );
}
