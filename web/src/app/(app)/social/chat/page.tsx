import type { Metadata } from "next";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import { TopBar } from "@/components/shell/top-bar";
import type { ChatListItem } from "@/lib/chat";
import { requireProfile } from "@/lib/session";
import { isMemberRole } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { Inbox } from "./inbox";

export const metadata: Metadata = { title: "Chat" };

/** Central de conversas (RF-05): grupo Família Bræts e conversas privadas. */
export default async function ChatPage() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("chat_list");
  return (
    <>
      <TopBar title="Chat" />
      {isMemberRole(me.role) ? <SocialTabs /> : null}
      <Inbox initial={(data ?? []) as ChatListItem[]} meId={me.id} />
    </>
  );
}
