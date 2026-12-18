import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { storyUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { HighlightDetail } from "@/lib/types";
import { HighlightViewer } from "../highlight-client";

export const metadata: Metadata = { title: "Destaque" };

export default async function DestaquePage({ params }: PageProps<"/social/destaques/[id]">) {
  const me = await requireProfile();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc("highlight_detail", { p_highlight: id });
  const h = data as HighlightDetail | null;
  if (!h || !h.items.length) notFound();
  const urls = await storyUrls(supabase, h.items.map((i) => i.path));
  return <HighlightViewer highlight={{ ...h, items: h.items.map((i) => ({ ...i, url: urls.get(i.path) })) }} isMe={h.owner_id === me.id} />;
}
