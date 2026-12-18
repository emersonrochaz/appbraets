import type { Metadata } from "next";
import Link from "next/link";
import { Avatar, Badge, Empty } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { CASE_STATUS, type CaseStatus } from "@/lib/moderation/schema";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Casos" };

const FILTERS: { key: string; label: string; status: CaseStatus | null }[] = [
  { key: "todos", label: "Todos", status: null },
  { key: "analise", label: "Em análise", status: "ANALYZING" },
  { key: "escalados", label: "Escalados", status: "ESCALATED" },
  { key: "decididos", label: "Decididos", status: "DECIDED" },
  { key: "arquivados", label: "Arquivados", status: "ARCHIVED" },
];

/** Casos (RN21): todos os casos de quem tem acesso, com filtro e busca por ID do Discord ou nick. */
export default async function CasosPage({ searchParams }: PageProps<"/moderacao/casos">) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.status) ?? FILTERS[0];
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const supabase = await createClient();

  let query = supabase
    .from("server_mod_cases")
    .select("id, offender_nick, offender_discord_id, context, status, created_at, opener:users!server_mod_cases_opened_by_fkey(nickname)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (filter.status) query = query.eq("status", filter.status);
  else query = query.neq("status", "ARCHIVED");
  if (q) {
    const safe = q.replace(/[\\%_,()]/g, "");
    query = query.or(`offender_discord_id.ilike.%${safe}%,offender_nick.ilike.%${safe}%`);
  }
  const { data: cases } = await query;

  const href = (key: string) => {
    const p = new URLSearchParams();
    if (key !== "todos") p.set("status", key);
    if (q) p.set("q", q);
    const s = p.toString();
    return `/moderacao/casos${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <nav aria-label="Filtrar casos" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={href(f.key)}
            aria-current={f.key === filter.key ? "page" : undefined}
            className={`flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-bold no-underline ${
              f.key === filter.key ? "bg-roxo text-white" : "bg-uva text-texto-2"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <form role="search" action="/moderacao/casos" className="flex gap-2">
        {filter.key !== "todos" ? <input type="hidden" name="status" value={filter.key} /> : null}
        <label htmlFor="busca-caso" className="sr-only">
          Buscar por ID do Discord ou nick
        </label>
        <input
          id="busca-caso"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="ID do Discord ou nick"
          className="h-12 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3.5 text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
        />
        <button type="submit" className="h-12 shrink-0 rounded-xl bg-roxo px-4 font-bold text-white">
          Buscar
        </button>
      </form>

      {cases?.length ? (
        <ul className="flex flex-col">
          {cases.map((c) => {
            const st = CASE_STATUS[c.status as CaseStatus];
            const who = c.offender_nick || c.offender_discord_id || "Sem identificação";
            return (
              <li key={c.id}>
                <Link href={`/moderacao/casos/${c.id}`} className="flex items-center gap-3 border-b border-uva-clara py-3 text-texto no-underline">
                  <Avatar name={who} size={40} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center justify-between gap-2">
                      <strong className="truncate">{who}</strong>
                      <Badge color={st.color}>{st.label}</Badge>
                    </span>
                    <span className="truncate text-sm text-texto-2">
                      {c.context ? `${c.context.slice(0, 60)}, ` : ""}
                      {dateTime(c.created_at)}
                    </span>
                    <span className="text-xs text-texto-3">
                      Aberto por {(c.opener as unknown as { nickname: string } | null)?.nickname ?? "—"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          action={
            <Link href="/moderacao/ocorrencia" className="font-bold">
              Registrar uma ocorrência
            </Link>
          }
        >
          {q ? `Nenhum caso com “${q}”.` : "Nenhum caso aqui ainda."}
        </Empty>
      )}
    </>
  );
}
