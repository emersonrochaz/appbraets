import type { Metadata } from "next";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, DateBlock, Empty } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { isMemberRole, type PublicUser } from "@/lib/types";

export const metadata: Metadata = { title: "Aniversários" };

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Aniversariantes do mês (RN17): só dia e mês, nunca o ano. */
export default async function AniversariosPage() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("birthdays_this_month");
  const list = (data ?? []) as (PublicUser & { day: number; month: number })[];
  const month = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", month: "numeric" }).format(new Date()));

  return (
    <>
      <TopBar title="Aniversários" />
      {isMemberRole(me.role) ? <SocialTabs /> : null}
      <p className="text-texto-2">Quem faz aniversário em {MONTHS[month - 1]}.</p>
      {list.length ? (
        <ul className="flex flex-col">
          {list.map((b) => (
            <li key={b.id}>
              <Link
                href={b.id === me.id ? "/social/eu" : `/social/perfil/${b.username}`}
                className="flex items-center gap-3 border-b border-uva-clara py-3 text-texto no-underline"
              >
                <DateBlock top={SHORT[b.month - 1]} day={String(b.day).padStart(2, "0")} />
                <Avatar name={b.nickname} url={b.avatar_url} role={b.role} size={40} />
                <strong>{b.nickname}</strong>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Ninguém faz aniversário este mês.</Empty>
      )}
    </>
  );
}
