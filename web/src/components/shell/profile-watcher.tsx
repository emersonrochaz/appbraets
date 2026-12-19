"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { MyProfile } from "@/lib/types";
import { setUnreadChats, setUnreadMessages } from "@/lib/unread";
import { fire } from "@/lib/supabase/fire";

/**
 * Mudança de cargo ou de acesso feita pelo Líder vale na hora (CA-17, CA-23, CA-31, CA-32):
 * confere o perfil a cada 15 s e quando o app volta ao primeiro plano; se mudou, recarrega a tela,
 * e as checagens do servidor levam a pessoa para onde ela pode ficar.
 */
export function ProfileWatcher({ watchKey }: { watchKey: string }) {
  const router = useRouter();
  const current = useRef(watchKey);
  useEffect(() => {
    current.current = watchKey;
  }, [watchKey]);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        // Presença (RF-12): o banco só grava uma vez por minuto.
        fire(supabase.rpc("touch_presence"));
        const [{ data }, msgs] = await Promise.all([supabase.rpc("my_profile"), supabase.rpc("chat_unread_messages")]);
        const p = data as MyProfile | null;
        if (!p) return router.refresh();
        setUnreadChats(p.unread_chats ?? 0);
        setUnreadMessages(msgs.error ? null : ((msgs.data as number | null) ?? 0));
        const key = [p.role, p.is_active, p.server_mod_access, p.server_mod_tier].join("|");
        if (key !== current.current) router.refresh();
      } finally {
        busy = false;
      }
    };
    void check();
    const timer = setInterval(check, 15000);
    // Mensagem nova ou conversa lida em outro aparelho: o contador do chat atualiza na hora
    // (o RLS só entrega eventos das conversas de que a pessoa participa).
    let soon: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (soon) clearTimeout(soon);
      soon = setTimeout(check, 800);
    };
    const channel = supabase
      .channel("unread-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_reads" }, schedule)
      .subscribe();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("braets:profile-check", check);
    return () => {
      window.removeEventListener("braets:profile-check", check);
      clearInterval(timer);
      if (soon) clearTimeout(soon);
      void supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  return null;
}
