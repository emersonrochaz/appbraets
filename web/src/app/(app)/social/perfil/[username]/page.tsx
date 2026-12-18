import type { Metadata } from "next";
import { parseTab, ProfileView } from "../../profile-view";

export const metadata: Metadata = { title: "Perfil" };

export default async function PerfilPage({ params, searchParams }: PageProps<"/social/perfil/[username]">) {
  const [{ username }, { aba }] = await Promise.all([params, searchParams]);
  return <ProfileView username={decodeURIComponent(username)} tab={parseTab(aba)} />;
}
