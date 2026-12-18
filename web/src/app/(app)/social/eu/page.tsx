import type { Metadata } from "next";
import { parseTab, ProfileView } from "../profile-view";

export const metadata: Metadata = { title: "Meu perfil" };

export default async function MeuPerfilPage({ searchParams }: PageProps<"/social/eu">) {
  const { aba } = await searchParams;
  return <ProfileView username={null} tab={parseTab(aba)} />;
}
