import type { Metadata } from "next";
import { ProfileView } from "../../profile-view";

export const metadata: Metadata = { title: "Perfil" };

export default async function PerfilPage({ params }: PageProps<"/social/perfil/[username]">) {
  const { username } = await params;
  return <ProfileView username={decodeURIComponent(username)} />;
}
