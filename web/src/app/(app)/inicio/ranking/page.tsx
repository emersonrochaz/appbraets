import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, Notice } from "@/components/ui";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export const metadata: Metadata = { title: "Ranking" };

type Row = { pos: number; user_id: string; username: string; nickname: string; avatar_url: string | null; role: Role; found: number };

const MONTH = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", month: "long" });

/** Ranking do mês: quem mais achou BOX (cycle_boxes). Só reconhecimento, sem prêmio. */
export default async function RankingPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_box_ranking", { p_limit: 30 });
  const rows = (data ?? []) as Row[];
  const medal = (p: number) => (p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : null);

  return (
    <>
      <TopBar title="Ranking" />
      <p className="text-texto-2">
        Quem mais achou BOX em <strong className="text-texto">{MONTH.format(new Date())}</strong>. Zera no começo de cada mês.
      </p>
      {error ? (
        <Notice tone="error">Não deu para carregar o ranking agora. Tente de novo em instantes.</Notice>
      ) : rows.length ? (
        <ol className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.user_id}>
              <Link
                href={r.user_id === profile.id ? "/social/eu" : `/social/perfil/${r.username}`}
                className={`flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2 text-texto! no-underline ${
                  r.user_id === profile.id ? "bg-roxo/35 ring-1 ring-lilas" : "bg-uva"
                }`}
              >
                <span className={`w-8 text-center font-display text-xl tabular ${r.pos <= 3 ? "text-sol" : "text-texto-2"}`}>
                  {medal(r.pos) ?? `${r.pos}º`}
                </span>
                <Avatar name={r.nickname} url={r.avatar_url} role={r.role} size={40} />
                <strong className="min-w-0 flex-1 truncate">{r.user_id === profile.id ? `${r.nickname} (você)` : r.nickname}</strong>
                <span className="font-display text-xl tabular">{r.found}</span>
                <span className="text-xs text-texto-3">{r.found === 1 ? "box" : "boxes"}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <Empty action={<Link href="/box" className="font-bold">Abrir o mapa</Link>}>Ninguém achou BOX este mês ainda. Seja o primeiro!</Empty>
      )}
    </>
  );
}
