import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Empty, PillTabs } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasLeaderPowers } from "@/lib/types";
import { ResolveReport } from "./resolve";

export const metadata: Metadata = { title: "Denúncias" };

type Report = {
  id: string;
  target_id: string;
  target_type: "USER" | "TESTIMONIAL" | "POST" | "COMMENT" | "MESSAGE" | "GIFT";
  snapshot: string | null;
  reason: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_nickname: string;
  target_nickname: string | null;
  target_username: string | null;
  resolver_nickname: string | null;
  content_exists: boolean;
};

const TYPE_LABEL: Record<Report["target_type"], string> = {
  USER: "Perfil",
  TESTIMONIAL: "Depoimento",
  POST: "Publicação",
  COMMENT: "Comentário",
  MESSAGE: "Mensagem do chat",
  GIFT: "Presente (mensagem)",
};

/** Denúncias da Social: o Líder, os Admins e o Moderador SC analisam. */
export default async function DenunciasPage({ searchParams }: PageProps<"/admin/denuncias">) {
  const me = await requireStaff();
  if (!hasLeaderPowers(me) && me.role !== "ADMIN") redirect("/admin?aviso=area");
  const { aba } = await searchParams;
  const open = aba !== "encerradas";
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_list_reports", { p_open: open });
  const reports = (data ?? []) as Report[];

  return (
    <>
      <TopBar title="Denúncias" />
      <PillTabs
        label="Denúncias"
        items={[
          { href: "/admin", label: "Membros", active: false },
          { href: "/admin/denuncias", label: "Abertas", active: open },
          { href: "/admin/denuncias?aba=encerradas", label: "Encerradas", active: !open },
        ]}
      />
      {reports.length === 0 ? (
        <Empty>{open ? "Nenhuma denúncia esperando análise." : "Nenhuma denúncia encerrada ainda."}</Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-2xl bg-uva p-4">
              <div className="flex items-baseline justify-between gap-2">
                <strong>
                  {TYPE_LABEL[r.target_type]}
                  {r.target_nickname ? ` de ${r.target_nickname}` : ""}
                </strong>
                <span className="shrink-0 text-xs text-texto-3">{dateTime(r.created_at)}</span>
              </div>
              {r.target_type === "POST" && r.content_exists ? (
                <Link href={`/social/post/${r.target_id}`} className="text-sm font-bold">
                  Ver a publicação
                </Link>
              ) : null}
              {r.snapshot ? (
                <blockquote className="whitespace-pre-line break-words rounded-xl bg-uva-clara px-3 py-2 text-texto-2">{r.snapshot}</blockquote>
              ) : null}
              <p className="text-sm">
                <span className="text-texto-3">Motivo ({r.reporter_nickname}): </span>
                {r.reason}
              </p>
              {!r.content_exists ? <p className="text-sm text-texto-3">O conteúdo já foi removido.</p> : null}
              {open ? (
                <ResolveReport id={r.id} removable={r.content_exists && r.target_type !== "USER" ? r.target_type : null} />
              ) : (
                <p className="text-sm text-texto-2">
                  {r.status === "RESOLVED" ? "Resolvida" : "Arquivada sem ação"}
                  {r.resolver_nickname ? ` por ${r.resolver_nickname}` : ""}
                  {r.resolved_at ? ` em ${dateTime(r.resolved_at)}` : ""}
                  {r.resolution_note ? `: ${r.resolution_note}` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
