import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { EditProfileForm } from "./edit-form";

export const metadata: Metadata = { title: "Editar perfil" };

export default async function EditarPerfilPage() {
  const me = await requireProfile();
  return (
    <>
      <TopBar title="Editar perfil" />
      <Link href="/social/eu" className="self-start text-sm font-bold">
        ← Voltar ao perfil
      </Link>
      <EditProfileForm
        me={{
          id: me.id,
          nickname: me.nickname,
          username: me.username,
          avatar_url: me.avatar_url,
          role: me.role,
          bio: me.bio ?? "",
          status_text: me.status_text ?? "",
          birth_date: me.birth_date,
          instagram: me.instagram ?? "",
          game_tag: me.game_tag,
          external_link: me.external_link ?? "",
          availability: me.availability,
          username_changed_at: me.username_changed_at,
        }}
      />
    </>
  );
}
