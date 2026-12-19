import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Empty, Notice, Panel } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Carteira" };

type Entry = { id: number; delta: number; balance_after: number; reason: "CHECKIN" | "GIFT_SENT" | "WELCOME_BONUS" | "ADJUST" | "LEAGUE_PRIZE" | "LEAGUE_ADJUST"; created_at: string };

const REASON: Record<Entry["reason"], string> = {
  CHECKIN: "Check-in",
  GIFT_SENT: "Presente enviado",
  WELCOME_BONUS: "Bônus de boas-vindas",
  ADJUST: "Ajuste da staff",
  LEAGUE_PRIZE: "Prêmio da Liga BlackJack",
  LEAGUE_ADJUST: "Correção de prêmio da Liga",
};

/** Carteira: saldo e extrato de pontos (points_ledger, só da própria pessoa). Gemas são informadas por ela. */
export default async function CarteiraPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("points_ledger")
    .select("id, delta, balance_after, reason, created_at")
    .order("created_at", { ascending: false })
    .limit(60);
  const list = (data ?? []) as Entry[];

  return (
    <>
      <TopBar title="Carteira" />
      <div className="grid grid-cols-2 gap-2">
        <Panel className="flex flex-col">
          <span className="text-sm text-texto-2">Pontos</span>
          <span className="font-display text-4xl leading-none text-sol tabular">{profile.checkin_points}</span>
        </Panel>
        <Panel className="flex flex-col">
          <span className="text-sm text-texto-2">Gemas</span>
          <span className="font-display text-4xl leading-none tabular">{profile.gems_count}</span>
        </Panel>
      </div>
      <p className="text-sm text-texto-2">
        Pontos vêm do check-in (10 a cada 1 hora) e servem para mandar <Link href="/social/presentes">presentes</Link>. As gemas são as
        do jogo, informadas por você na Início.
      </p>
      <h2 className="font-display text-xl">Extrato</h2>
      {error ? (
        <Notice tone="error">Não deu para carregar o extrato agora. O saldo acima é o atual.</Notice>
      ) : list.length ? (
        <ul className="flex flex-col">
          {list.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 border-b border-uva-clara py-2.5">
              <span className="flex flex-col">
                <strong className="text-sm">{REASON[e.reason]}</strong>
                <span className="text-xs text-texto-3">{dateTime(e.created_at)}</span>
              </span>
              <span className="flex flex-col items-end">
                <strong className={`tabular ${e.delta > 0 ? "text-mar" : "text-coral"}`}>
                  {e.delta > 0 ? "+" : ""}
                  {e.delta}
                </strong>
                <span className="text-xs text-texto-3 tabular">saldo {e.balance_after}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>O extrato começa a contar a partir da atualização dos Presentes 2.2.</Empty>
      )}
    </>
  );
}
