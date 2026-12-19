import type { Metadata } from "next";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { isStaffProfile } from "@/lib/types";
import { NewGroupForm } from "./new-group";

export const metadata: Metadata = { title: "Novo grupo" };

/** Criar grupo (RF-18): nome, descrição, categoria e integrantes. */
export default async function NovoGrupoPage() {
  const me = await requireProfile();
  return (
    <>
      <TopBar title="Novo grupo" />
      <NewGroupForm staff={isStaffProfile(me)} />
    </>
  );
}
