import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Notice } from "@/components/ui";
import { GROUP_CATEGORY_LABEL, type GroupCategory } from "@/lib/chat";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { JoinButton } from "./join";

export const metadata: Metadata = { title: "Convite para grupo" };

type Invite = {
  id: string;
  title: string;
  description: string | null;
  avatar_url: string | null;
  category: GroupCategory | null;
  members_count: number;
  member: boolean;
  banned: boolean;
};

/** Link de convite de grupo: mostra o grupo e pede confirmação antes de entrar. */
export default async function ConviteGrupoPage({ params }: PageProps<"/social/chat/convite-grupo/[code]">) {
  await requireProfile();
  const { code } = await params;
  const supabase = await createClient();
  const { data } = /^[0-9a-f]{20,64}$/.test(code) ? await supabase.rpc("group_by_invite", { p_code: code }) : { data: null };
  const g = data as Invite | null;
  if (g?.member) redirect(`/social/chat/c/${g.id}`);
  return (
    <>
      <TopBar title="Convite para grupo" />
      {!g ? (
        <>
          <Notice tone="warn">Esse link de convite não vale mais. Peça um novo para quem administra o grupo.</Notice>
          <Link href="/social/chat" className="self-start font-bold">
            Voltar ao chat
          </Link>
        </>
      ) : (
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-uva p-5 text-center">
          <Avatar name={g.title} url={g.avatar_url} size={88} />
          <h2 className="font-display text-2xl">{g.title}</h2>
          <span className="text-sm text-texto-3">
            {g.category && g.category !== "GERAL" ? `${GROUP_CATEGORY_LABEL[g.category]} · ` : ""}
            {g.members_count} integrantes
          </span>
          {g.description ? <p className="whitespace-pre-line text-texto-2">{g.description}</p> : null}
          {g.banned ? (
            <Notice tone="warn">Você foi removido desse grupo. Peça para um administrador te adicionar.</Notice>
          ) : (
            <JoinButton code={code} />
          )}
        </section>
      )}
    </>
  );
}
