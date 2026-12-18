import type { Metadata } from "next";
import { requireModAccess } from "@/lib/session";
import { IncidentForm } from "./incident-form";

export const metadata: Metadata = { title: "Ocorrência" };

export default async function OcorrenciaPage() {
  const profile = await requireModAccess();
  return <IncidentForm userId={profile.id} />;
}
