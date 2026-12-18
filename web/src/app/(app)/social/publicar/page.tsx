import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { Composer } from "./composer";

export const metadata: Metadata = { title: "Nova publicação" };

export default async function PublicarPage() {
  const me = await requireProfile();
  return (
    <>
      <TopBar title="Nova publicação" />
      <Link href="/social" className="self-start text-sm font-bold">
        ← Voltar ao feed
      </Link>
      <Composer meId={me.id} />
    </>
  );
}
