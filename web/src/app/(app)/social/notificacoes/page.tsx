import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { AppNotification } from "@/lib/types";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notificações" };

/** Notificações da Social. Abrir a tela marca tudo como lido. */
export default async function NotificacoesPage() {
  await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_notifications", { p_limit: 80 });
  return (
    <>
      <TopBar title="Notificações" />
      <div className="flex items-center justify-between">
        <Link href="/social" className="text-sm font-bold">
          ← Voltar ao feed
        </Link>
        <Link href="/social/eu/configuracoes#notificacoes" className="text-sm font-bold">
          Preferências
        </Link>
      </div>
      <NotificationList initial={(data ?? []) as AppNotification[]} />
    </>
  );
}
