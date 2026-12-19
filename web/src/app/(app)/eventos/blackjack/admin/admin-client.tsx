"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, inputClass, Notice, Panel } from "@/components/ui";
import { type Rules } from "@/lib/blackjack/engine";
import { num, PLAN_LABEL, SEASON_STATUS, seasonTime, type SeasonInfo, type Standings } from "@/lib/blackjack/league";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type Overview = {
  config: Record<string, number | boolean | string> & { enabled: boolean; live_tips: boolean; timezone: string; rules: unknown };
  categories: { code: string; label: string; points: number; scope: string; period: string; max_per_period: number; active: boolean }[];
  seasons: (SeasonInfo & { roster: number; paid: number })[];
  audit: { at: string; action: string; details: Record<string, unknown>; actor: string | null; season: string | null }[];
  economy: { league_total: number; league_30d: number; checkin_30d: number; spent_30d: number; avg_balance: number | null };
};

const TIMEZONES = ["America/Manaus", "America/Sao_Paulo", "America/Belem", "America/Fortaleza", "America/Cuiaba", "America/Rio_Branco"];

/** Chama uma RPC, mostra erro/sucesso e atualiza a tela. */
function useRpc() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc(fn, args);
    setBusy(false);
    if (error) {
      setMsg({ tone: "error", text: error.message });
      return null;
    }
    setMsg({ tone: "info", text: ok });
    router.refresh();
    return data ?? true;
  }
  const note = msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null;
  return { busy, call, note };
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="flex flex-col">
        <span className="font-bold">{label}</span>
        {hint ? <span className="text-xs text-texto-3">{hint}</span> : null}
      </span>
      <input type="checkbox" className="size-6 accent-[var(--color-roxo)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function NumField({ label, value, onChange, min, max }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-texto-2">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={inputClass}
      />
    </label>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-2xl bg-uva p-4">
      <summary className="cursor-pointer font-bold">{title}</summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

const PARAMS: { key: string; label: string; min: number; max: number }[] = [
  { key: "min_team_size", label: "Mínimo de integrantes por equipe", min: 1, max: 4 },
  { key: "eligibility_min_days", label: "Dias com desafio para ter prêmio", min: 1, max: 7 },
  { key: "daily_min_correct", label: "Acertos para concluir o diário (de 5)", min: 1, max: 5 },
  { key: "strategy_min_correct", label: "Acertos na estratégia (de 10)", min: 1, max: 10 },
  { key: "team_mission_days", label: "Missão coletiva: dias de todos", min: 1, max: 7 },
  { key: "team_goal_pct", label: "Meta de participação (%)", min: 1, max: 100 },
  { key: "master_accuracy", label: "Mestre das Cartas: acerto (%)", min: 50, max: 100 },
  { key: "master_min_answers", label: "Mestre das Cartas: mínimo de respostas", min: 1, max: 10000 },
  { key: "elite_challenges", label: "Blackjack Elite: desafios aprovados", min: 1, max: 10000 },
  { key: "hall_titles", label: "Hall da Fama: títulos", min: 1, max: 50 },
  { key: "title_days", label: "Dias de destaque do título", min: 1, max: 60 },
];

export function ConfigForm({ config, rules }: { config: Overview["config"]; rules: Rules }) {
  const [c, setC] = useState(config);
  const [r, setR] = useState<Rules>(rules);
  const { busy, call, note } = useRpc();
  const set = (k: string, v: unknown) => setC((x) => ({ ...x, [k]: v as never }));
  const setRule = <K extends keyof Rules>(k: K, v: Rules[K]) => setR((x) => ({ ...x, [k]: v }));

  return (
    <Panel className="flex flex-col gap-3">
      <Toggle
        label="Liga ligada para os membros"
        hint="Feature flag do lançamento. Desligada, só a administração vê."
        checked={c.enabled}
        onChange={(v) => set("enabled", v)}
      />
      <Toggle
        label="Recomendações em partida real"
        hint="Só ligue depois de confirmar regras do Sunday City e se é permitido usar durante o jogo."
        checked={c.live_tips}
        onChange={(v) => set("live_tips", v)}
      />
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-texto-2">Fuso horário da Liga (dias e fechamento)</span>
        <select value={c.timezone} onChange={(e) => set("timezone", e.target.value)} className={inputClass}>
          {TIMEZONES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      <Box title="Regras da mesa (Assistente e desafios)">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-texto-2">Baralhos</span>
          <select value={r.decks} onChange={(e) => setRule("decks", Number(e.target.value) as Rules["decks"])} className={inputClass}>
            {[4, 6, 8].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <Toggle label="Banca pede no 17 mole (H17)" checked={r.dealerHitsSoft17} onChange={(v) => setRule("dealerHitsSoft17", v)} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-texto-2">Dobrar</span>
          <select value={r.doubleOn} onChange={(e) => setRule("doubleOn", e.target.value as Rules["doubleOn"])} className={inputClass}>
            <option value="ANY">Qualquer mão inicial</option>
            <option value="9-11">Só 9, 10 e 11</option>
            <option value="10-11">Só 10 e 11</option>
          </select>
        </label>
        <Toggle label="Dobrar depois de dividir" checked={r.doubleAfterSplit} onChange={(v) => setRule("doubleAfterSplit", v)} />
        <Toggle label="Dividir pares" checked={r.splitAllowed} onChange={(v) => setRule("splitAllowed", v)} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-texto-2">Máximo de mãos ao dividir</span>
          <select value={r.maxHands} onChange={(e) => setRule("maxHands", Number(e.target.value) as Rules["maxHands"])} className={inputClass}>
            {[2, 3, 4].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <Toggle label="Dividir ases de novo" checked={r.resplitAces} onChange={(v) => setRule("resplitAces", v)} />
        <Toggle label="Pedir carta depois de dividir ases" checked={r.hitSplitAces} onChange={(v) => setRule("hitSplitAces", v)} />
        <Toggle label="Desistência (surrender)" checked={r.surrender} onChange={(v) => setRule("surrender", v)} />
        <Toggle label="A + figura depois de dividir é blackjack" checked={r.blackjackAfterSplit} onChange={(v) => setRule("blackjackAfterSplit", v)} />
        <p className="text-xs text-texto-3">Valem para as próximas temporadas e para treino; a temporada em andamento usa o retrato do início.</p>
      </Box>
      <Box title="Competição e conquistas">
        <div className="grid grid-cols-2 gap-2">
          {PARAMS.map((p) => (
            <NumField key={p.key} label={p.label} min={p.min} max={p.max} value={Number(c[p.key])} onChange={(v) => set(p.key, v)} />
          ))}
        </div>
      </Box>
      <Button
        loading={busy}
        onClick={() =>
          call(
            "league_save_config",
            { p: { ...Object.fromEntries(PARAMS.map((p) => [p.key, c[p.key]])), enabled: c.enabled, live_tips: c.live_tips, timezone: c.timezone, rules: r } },
            "Configuração salva e registrada na auditoria.",
          )
        }
      >
        Salvar configuração
      </Button>
      {note}
    </Panel>
  );
}

export function CategoriesForm({ categories }: { categories: Overview["categories"] }) {
  const [rows, setRows] = useState(categories);
  const { busy, call, note } = useRpc();
  return (
    <Panel className="flex flex-col gap-2">
      {rows.map((k, i) => (
        <div key={k.code} className="flex flex-col gap-1 border-b border-uva-clara pb-2 last:border-0">
          <span className="flex items-center justify-between text-sm">
            <strong>{k.label}</strong>
            <label className="flex items-center gap-1 text-xs text-texto-2">
              <input
                type="checkbox"
                checked={k.active}
                onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, active: e.target.checked } : y)))}
              />
              ativa
            </label>
          </span>
          <span className="grid grid-cols-2 gap-2">
            <NumField label="Pontos" min={0} max={1000} value={k.points} onChange={(v) => setRows((x) => x.map((y, j) => (j === i ? { ...y, points: v } : y)))} />
            <NumField
              label={`Limite por ${k.period === "DAY" ? "dia" : "semana"}${k.scope === "TEAM" ? " (equipe)" : ""}`}
              min={1}
              max={100}
              value={k.max_per_period}
              onChange={(v) => setRows((x) => x.map((y, j) => (j === i ? { ...y, max_per_period: v } : y)))}
            />
          </span>
          {JSON.stringify(k) !== JSON.stringify(categories[i]) ? (
            <Button
              size="md"
              variant="contorno"
              loading={busy}
              onClick={() => call("league_save_category", { p_code: k.code, p_points: k.points, p_max: k.max_per_period, p_active: k.active }, "Categoria salva.")}
            >
              Salvar {k.label.toLowerCase()}
            </Button>
          ) : null}
        </div>
      ))}
      <p className="text-xs text-texto-3">Mudanças valem para temporadas que começarem depois.</p>
      {note}
    </Panel>
  );
}

/** "2026-12-21T09:00" a partir de uma data (horário do aparelho). */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function SeasonForm({ defaultTz, edit, onDone }: { defaultTz: string; edit?: SeasonInfo; onDone?: () => void }) {
  const base = new Date();
  base.setMinutes(0, 0, 0);
  base.setHours(base.getHours() + 1);
  const [name, setName] = useState(edit?.name ?? "");
  const [start, setStart] = useState(localInput(edit ? new Date(edit.starts_at) : base));
  const [end, setEnd] = useState(localInput(edit ? new Date(edit.ends_at) : new Date(base.getTime() + 7 * 86400000)));
  const [tz, setTz] = useState(edit?.timezone ?? defaultTz);
  const [p, setP] = useState({
    first: edit?.prize_first ?? 500,
    second: edit?.prize_second ?? 300,
    third: edit?.prize_third ?? 150,
    mvp: edit?.prize_mvp ?? 100,
    cap: edit?.prize_cap ?? 1050,
  });
  const { busy, call, note } = useRpc();
  const total = p.first + p.second + p.third + p.mvp;
  const form = (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-texto-2">Nome</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ex.: Semana 1" className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-texto-2">Começa</span>
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-texto-2">Termina</span>
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
        </label>
      </div>
      <p className="text-xs text-texto-3">Horário do seu aparelho. O fuso abaixo define a virada dos dias (limites diários).</p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-texto-2">Fuso da temporada</span>
        <select value={tz} onChange={(e) => setTz(e.target.value)} className={inputClass}>
          {TIMEZONES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-5 gap-1.5">
        <NumField label="1º" min={0} max={1050} value={p.first} onChange={(v) => setP({ ...p, first: v })} />
        <NumField label="2º" min={0} max={1050} value={p.second} onChange={(v) => setP({ ...p, second: v })} />
        <NumField label="3º" min={0} max={1050} value={p.third} onChange={(v) => setP({ ...p, third: v })} />
        <NumField label="MVP" min={0} max={1050} value={p.mvp} onChange={(v) => setP({ ...p, mvp: v })} />
        <NumField label="Teto" min={0} max={1050} value={p.cap} onChange={(v) => setP({ ...p, cap: v })} />
      </div>
      <p className={`text-xs ${total > p.cap ? "text-coral" : "text-texto-3"}`}>
        Soma {total} de {p.cap} (teto máximo 1.050). Valores aprovados: 500 / 300 / 150 / 100. Mudanças ficam na auditoria.
      </p>
      <Button
        loading={busy}
        disabled={!name.trim() || total > p.cap}
        onClick={async () => {
          const ok = await call(
            "league_save_season",
            {
              p_id: edit?.id ?? null,
              p_name: name,
              p_starts: new Date(start).toISOString(),
              p_ends: new Date(end).toISOString(),
              p_tz: tz,
              p_first: p.first,
              p_second: p.second,
              p_third: p.third,
              p_mvp: p.mvp,
              p_cap: p.cap,
            },
            edit ? "Temporada atualizada." : "Rascunho criado. Agende quando estiver pronto.",
          );
          if (ok) onDone?.();
        }}
      >
        {edit ? "Salvar alterações" : "Criar rascunho"}
      </Button>
      {note}
    </div>
  );
  return edit ? form : <Box title="+ Nova temporada">{form}</Box>;
}

export function SeasonList({ seasons, focus }: { seasons: Overview["seasons"]; focus?: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const { busy, call, note } = useRpc();
  if (!seasons.length) return <p className="text-sm text-texto-3">Nenhuma temporada criada.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {seasons.map((s) => (
        <li key={s.id} className={`flex flex-col gap-2 rounded-2xl p-4 ${s.id === focus ? "bg-roxo/25 ring-1 ring-lilas" : "bg-uva"}`}>
          <span className="flex items-center justify-between gap-2">
            <Link href={`/eventos/blackjack/admin?t=${s.id}`} className="font-bold">
              {s.name}
            </Link>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${SEASON_STATUS[s.status].tone}`}>{SEASON_STATUS[s.status].label}</span>
          </span>
          <span className="text-xs text-texto-3">
            {seasonTime(s.starts_at, s.timezone)} → {seasonTime(s.ends_at, s.timezone)} · prêmios {s.prize_first}/{s.prize_second}/{s.prize_third}/
            {s.prize_mvp} (teto {s.prize_cap}) · roster {s.roster} · pago {s.paid}
          </span>
          <span className="flex flex-wrap gap-2">
            {s.status === "DRAFT" ? (
              <Button size="md" loading={busy} onClick={() => call("league_season_action", { p_id: s.id, p_action: "SCHEDULE", p_reason: null }, "Temporada agendada: o roster congela no início.")}>
                Agendar
              </Button>
            ) : null}
            {s.status === "SCHEDULED" ? (
              <Button size="md" variant="fantasma" loading={busy} onClick={() => call("league_season_action", { p_id: s.id, p_action: "UNSCHEDULE", p_reason: null }, "Voltou para rascunho.")}>
                Voltar a rascunho
              </Button>
            ) : null}
            {s.status === "DRAFT" || s.status === "SCHEDULED" ? (
              <Button size="md" variant="fantasma" onClick={() => setEditing(editing === s.id ? null : s.id)}>
                Editar
              </Button>
            ) : null}
            {["DRAFT", "SCHEDULED", "ACTIVE", "REVIEW"].includes(s.status) ? (
              <Button
                size="md"
                variant="destrutivo"
                loading={busy}
                onClick={() => {
                  const reason = window.prompt("Motivo do cancelamento (fica na auditoria; temporada cancelada não paga prêmios):");
                  if (reason) void call("league_season_action", { p_id: s.id, p_action: "CANCEL", p_reason: reason }, "Temporada cancelada.");
                }}
              >
                Cancelar
              </Button>
            ) : null}
          </span>
          {editing === s.id ? <SeasonForm defaultTz={s.timezone} edit={s} onDone={() => setEditing(null)} /> : null}
        </li>
      ))}
      {note}
    </ul>
  );
}

export function SeasonOps({ season, preview }: { season: SeasonInfo; preview: Standings & { rewards: { id: string; category: string; nickname: string; amount: number }[] } }) {
  const { busy, call, note } = useRpc();
  const [target, setTarget] = useState("");
  const [pts, setPts] = useState(0);
  const [reason, setReason] = useState("");
  const [edu, setEdu] = useState<string[]>([]);
  const [eduReason, setEduReason] = useState("");
  const [comp, setComp] = useState<{ id: string; delta: number; reason: string }>({ id: "", delta: 0, reason: "" });
  const members = preview.members ?? [];

  return (
    <Panel className="flex flex-col gap-4">
      <strong className="font-display text-xl">
        {season.name} · {SEASON_STATUS[season.status].label}
      </strong>

      {season.status === "ACTIVE" || season.status === "REVIEW" ? (
        <Box title="Ajustar pontos competitivos (com motivo)">
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} aria-label="Quem recebe o ajuste">
            <option value="">Escolha pessoa ou equipe</option>
            <optgroup label="Equipes (bônus coletivo)">
              {preview.teams.map((t) => (
                <option key={t.group_id} value={`g:${t.group_id}`}>
                  {t.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Pessoas do roster">
              {members.map((m) => (
                <option key={m.user_id} value={`u:${m.user_id}`}>
                  {m.nickname}
                </option>
              ))}
            </optgroup>
          </select>
          <NumField label="Pontos (negativo para retirar)" min={-500} max={500} value={pts} onChange={setPts} />
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo e evidência (obrigatório)" className={inputClass + " h-20 py-2"} />
          <Button
            size="md"
            loading={busy}
            disabled={!target || !pts || reason.trim().length < 10}
            onClick={() =>
              call(
                "league_adjust_score",
                {
                  p_season: season.id,
                  p_user: target.startsWith("u:") ? target.slice(2) : null,
                  p_group: target.startsWith("g:") ? target.slice(2) : null,
                  p_points: pts,
                  p_reason: reason,
                },
                "Ajuste registrado na auditoria.",
              )
            }
          >
            Registrar ajuste
          </Button>
        </Box>
      ) : null}

      {season.status === "ACTIVE" ? (
        <Box title="Validar participação em evento educativo">
          <ul className="flex max-h-60 flex-col overflow-y-auto rounded-xl bg-uva-clara/50 p-2">
            {members.map((m) => (
              <li key={m.user_id}>
                <label className="flex items-center gap-2 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={edu.includes(m.user_id)}
                    onChange={(e) => setEdu((x) => (e.target.checked ? [...x, m.user_id] : x.filter((y) => y !== m.user_id)))}
                  />
                  {m.nickname}
                </label>
              </li>
            ))}
          </ul>
          <textarea value={eduReason} onChange={(e) => setEduReason(e.target.value)} placeholder="Evento e evidência (obrigatório)" className={inputClass + " h-20 py-2"} />
          <Button
            size="md"
            loading={busy}
            disabled={!edu.length || eduReason.trim().length < 10}
            onClick={async () => {
              const r = (await call("league_grant_edu", { p_season: season.id, p_users: edu, p_reason: eduReason }, "Participações validadas.")) as {
                granted: number;
                skipped: number;
              } | null;
              if (r) setEdu([]);
            }}
          >
            Validar {edu.length || ""} participação(ões)
          </Button>
          <p className="text-xs text-texto-3">1 por pessoa por temporada; quem já recebeu é pulado.</p>
        </Box>
      ) : null}

      {season.status === "REVIEW" || season.status === "SETTLED" ? (
        <div className="flex flex-col gap-2">
          <strong>{season.status === "REVIEW" ? "Prévia da liquidação" : "Prêmios pagos"}</strong>
          {season.status === "REVIEW" ? (
            <>
              {(preview.plan ?? []).length ? (
                <ul className="flex flex-col gap-2">
                  {(preview.plan ?? []).map((l) => (
                    <li key={l.category} className="rounded-xl bg-uva-clara/60 p-3 text-sm">
                      <span className="flex justify-between font-bold">
                        <span>
                          {PLAN_LABEL[l.category]} {l.team ? `· ${l.team}` : ""}
                        </span>
                        <span className="text-sol">{l.amount}</span>
                      </span>
                      <span className="text-xs text-texto-2">{l.recipients.map((r) => `${r.nickname} ${r.amount}`).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-texto-2">Nenhum prêmio a pagar (sem equipe pontuando ou sem integrantes elegíveis).</p>
              )}
              <p className="text-sm">
                Total: <strong>{preview.plan_total ?? 0}</strong> de {season.prize_cap ?? 1050}. Equipes sem elegíveis não recebem e o valor não é redistribuído.
              </p>
              {preview.needs_draw?.team ? (
                <Button size="md" variant="contorno" loading={busy} onClick={() => call("league_draw", { p_season: season.id, p_target: "TEAM" }, "Sorteio de equipes feito e auditado.")}>
                  Sortear desempate de equipes
                </Button>
              ) : null}
              {preview.needs_draw?.mvp ? (
                <Button size="md" variant="contorno" loading={busy} onClick={() => call("league_draw", { p_season: season.id, p_target: "MVP" }, "Sorteio do MVP feito e auditado.")}>
                  Sortear desempate do MVP
                </Button>
              ) : null}
              <Button
                variant="destaque"
                loading={busy}
                disabled={preview.needs_draw?.team || preview.needs_draw?.mvp}
                onClick={() => {
                  if (window.confirm(`Aprovar e creditar ${preview.plan_total ?? 0} pontos Bræts nas carteiras? Não dá para desfazer (só com lançamento compensatório).`))
                    void call("league_settle", { p_season: season.id, p_hash: preview.hash }, "Temporada liquidada: prêmios creditados e resultado publicado no Feed.");
                }}
              >
                Aprovar e pagar prêmios
              </Button>
            </>
          ) : (
            <>
              <ul className="flex flex-col gap-1 text-sm">
                {preview.rewards.map((w) => (
                  <li key={w.id} className="flex justify-between">
                    <span>
                      {PLAN_LABEL[w.category as keyof typeof PLAN_LABEL]} · {w.nickname}
                    </span>
                    <strong className="text-sol">{w.amount}</strong>
                  </li>
                ))}
              </ul>
              {preview.rewards.length ? (
                <Box title="Lançamento compensatório na carteira">
                  <select value={comp.id} onChange={(e) => setComp({ ...comp, id: e.target.value })} className={inputClass} aria-label="Prêmio a corrigir">
                    <option value="">Escolha o prêmio</option>
                    {preview.rewards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {PLAN_LABEL[w.category as keyof typeof PLAN_LABEL]} · {w.nickname} ({w.amount})
                      </option>
                    ))}
                  </select>
                  <NumField label="Pontos (+ ou −)" min={-1050} max={1050} value={comp.delta} onChange={(v) => setComp({ ...comp, delta: v })} />
                  <textarea value={comp.reason} onChange={(e) => setComp({ ...comp, reason: e.target.value })} placeholder="Motivo (obrigatório)" className={inputClass + " h-20 py-2"} />
                  <Button
                    size="md"
                    loading={busy}
                    disabled={!comp.id || !comp.delta || comp.reason.trim().length < 10}
                    onClick={() => call("league_wallet_adjust", { p_reward: comp.id, p_delta: comp.delta, p_reason: comp.reason }, "Lançamento registrado no extrato e na auditoria.")}
                  >
                    Lançar correção
                  </Button>
                </Box>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {preview.teams.length ? (
        <div className="text-xs text-texto-2">
          {preview.teams.map((t) => (
            <p key={t.group_id}>
              {t.position ?? "–"}º {t.name}: índice {num(t.index)} · bruto {t.raw_total} · roster {t.roster_size}
              {t.tied ? " · empatada" : ""}
            </p>
          ))}
        </div>
      ) : null}
      {note}
    </Panel>
  );
}

export function Economy({ e }: { e: Overview["economy"] }) {
  const items = [
    ["Liga (total)", e.league_total],
    ["Liga (30 dias)", e.league_30d],
    ["Check-in (30 dias)", e.checkin_30d],
    ["Gasto em presentes (30 dias)", e.spent_30d],
    ["Saldo médio dos membros", e.avg_balance ?? 0],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map(([l, v]) => (
        <Panel key={l} className="flex flex-col p-4">
          <span className="text-xs text-texto-2">{l}</span>
          <strong className="font-display text-2xl tabular">{Number(v).toLocaleString("pt-BR")}</strong>
        </Panel>
      ))}
    </div>
  );
}

const ACTION: Record<string, string> = {
  CONFIG: "Configuração alterada",
  CATEGORY: "Categoria alterada",
  SEASON_CREATED: "Temporada criada",
  SEASON_EDITED: "Temporada editada",
  SEASON_SCHEDULE: "Temporada agendada",
  SEASON_UNSCHEDULE: "Agendamento desfeito",
  SEASON_CANCEL: "Temporada cancelada",
  SEASON_ACTIVE: "Temporada começou (roster congelado)",
  SEASON_CLOSED: "Temporada fechada",
  SCORE_ADJUST: "Ajuste de pontos",
  EDU_EVENT: "Evento educativo validado",
  DRAW_TEAM: "Sorteio de equipes",
  DRAW_MVP: "Sorteio do MVP",
  SETTLED: "Prêmios pagos",
  WALLET_ADJUST: "Correção na carteira",
};

export function AuditList({ items }: { items: Overview["audit"] }) {
  if (!items.length) return <p className="text-sm text-texto-3">Nada registrado ainda.</p>;
  return (
    <ul className="flex flex-col rounded-2xl bg-uva px-4">
      {items.map((a, i) => (
        <li key={i} className="flex flex-col border-b border-uva-clara py-2 text-sm last:border-0">
          <span className="flex justify-between gap-2">
            <strong>{ACTION[a.action] ?? a.action}</strong>
            <span className="shrink-0 text-xs text-texto-3">{new Date(a.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
          </span>
          <span className="text-xs text-texto-3">
            {a.actor ?? "Sistema"}
            {a.season ? ` · ${a.season}` : ""}
            {typeof a.details?.reason === "string" ? ` · “${a.details.reason}”` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
