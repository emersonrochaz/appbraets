import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { StoryComposer } from "./story-composer";

export const metadata: Metadata = { title: "Novo story" };

export default async function NovoStoryPage() {
  const me = await requireProfile();
  return (
    <>
      <TopBar title="Novo story" />
      <Link href="/social" className="self-start text-sm font-bold">
        ← Voltar ao feed
      </Link>
      <StoryComposer meId={me.id} />
    </>
  );
}
