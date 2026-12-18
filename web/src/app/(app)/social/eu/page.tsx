import type { Metadata } from "next";
import { ProfileView } from "../profile-view";

export const metadata: Metadata = { title: "Meu perfil" };

export default function MeuPerfilPage() {
  return <ProfileView username={null} />;
}
