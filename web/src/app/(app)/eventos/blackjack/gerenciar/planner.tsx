"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, inputClass, Notice, Spinner } from "@/components/ui";
import { BLACKJACK_TEAM_LIMIT as LIMIT } from "@/lib/event-modules";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";

type Person = { id: string; nickname: string; name: string; avatar_url: string | null; role: Role; group: string | null };
type Team = { id: string; name: string };
/** Rascunho: pessoa → equipe nova (null = sem equipe). Só guarda o que difere do banco. */
type Draft = Record<string, string | null>;
type Filter = "all" | "none" | "with" | `g:${string}`;

const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

async function loadData(): Promise<{ people: Person[]; teams: Team[] }> {
  const sb = supabaseBrowser();
  const [{ data: users, error: e1 }, { data: groups, error: e2 }] = await Promise.all([
    sb.rpc("admin_list_users", { p_waitlist: false }),
    sb.from("blackjack_groups").select("id, name").order("name"),
  ]);
  if (e1 || e2) throw new Error(errorMessage((e1 ?? e2)!));
  const people = ((users ?? []) as { id: string; nickname: string; name: string; avatar_url: string | null; role: Role; blackjack_group_id: string | null }[]).map(
    (u) => ({ id: u.id, nickname: u.nickname, name: u.name, avatar_url: u.avatar_url, role: u.role, group: u.blackjack_group_id }),
  );
  people.sort((a, b) => a.nickname.localeCompare(b.nickname, "pt-BR"));
  return { people, teams: (groups ?? []) as Team[] };
}

/**
 * Planejamento das equipes BlackJack (Eventos 2.0, seção 06): pesquisa, filtros, seleção
 * múltipla e um rascunho local com as contagens projetadas. Nada vai para o banco até
 * "Salvar"; aí tudo é gravado de uma vez (apply_group_changes), que recusa se outra pessoa da
 * staff mexeu nas mesmas pessoas nesse meio tempo.
 */
export function Planner({ teamsVersion }: { teamsVersion: string }) {
  const toast = useToast();
  const [data, setData] = useState<{ people: Person[]; teams: Team[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [undo, setUndo] = useState<Draft[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [addTo, setAddTo] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "move" | "review">(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Pessoas que mudaram no banco depois que entraram no rascunho (outra pessoa da staff). */
  const [changedOutside, setChangedOutside] = useState<Set<string>>(new Set());

  /** Busca de novo no banco. Com keepDraft, o rascunho fica e é ajustado ao que mudou. */
  const reload = async (keepDraft: boolean) => {
    try {
      const fresh = await loadData();
      setLoadError(null);
      if (keepDraft && data) {
        const before = new Map(data.people.map((p) => [p.id, p.group]));
        const changed = new Set<string>();
        const next: Draft = {};
        for (const [id, to] of Object.entries(draft)) {
          const p = fresh.people.find((x) => x.id === id);
          if (!p) continue; // saiu do app
          if (before.get(id) !== p.group) changed.add(id);
          if (to !== null && !fresh.teams.some((t) => t.id === to)) continue; // equipe apagada
          if (p.group !== to) next[id] = to;
        }
        setDraft(next);
        setChangedOutside(changed);
      }
      setData(fresh);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  };

  useEffect(() => {
    let alive = true;
    loadData().then(
      (d) => alive && setData(d),
      (e: Error) => alive && setLoadError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);

  // Equipe criada, renomeada ou apagada logo abaixo: atualiza só a lista de equipes.
  const [seenVersion, setSeenVersion] = useState(teamsVersion);
  useEffect(() => {
    if (seenVersion === teamsVersion) return;
    let alive = true;
    void supabaseBrowser()
      .from("blackjack_groups")
      .select("id, name")
      .order("name")
      .then(({ data: teams }) => {
        if (!alive || !teams) return;
        setSeenVersion(teamsVersion);
        setData((d) => (d ? { ...d, teams: teams as Team[] } : d));
        setDraft((dr) => {
          const next: Draft = {};
          for (const [id, to] of Object.entries(dr)) if (to === null || teams.some((t) => t.id === to)) next[id] = to;
          return next;
        });
      });
    return () => {
      alive = false;
    };
  }, [teamsVersion, seenVersion]);

  // Sair da tela com rascunho: o navegador pergunta antes.
  const pending = Object.keys(draft).length;
  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  const teamName = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t.name])), [data]);
  const nameOf = (g: string | null) => (g ? (teamName.get(g) ?? "Equipe apagada") : "Sem equipe");
  const effective = useCallback((p: Person) => (p.id in draft ? draft[p.id] : p.group), [draft]);

  const counts = useMemo(() => {
    const now = new Map<string | null, number>();
    const projected = new Map<string | null, number>();
    for (const p of data?.people ?? []) {
      now.set(p.group, (now.get(p.group) ?? 0) + 1);
      const e = effective(p);
      projected.set(e, (projected.get(e) ?? 0) + 1);
    }
    return { now, projected };
  }, [data, effective]);

  const visible = useMemo(() => {
    const term = fold(q.trim());
    return (data?.people ?? []).filter((p) => {
      const e = effective(p);
      if (filter === "none" && e !== null) return false;
      if (filter === "with" && e === null) return false;
      if (filter.startsWith("g:") && e !== filter.slice(2)) return false;
      return !term || fold(p.nickname).includes(term) || fold(p.name).includes(term);
    });
  }, [data, q, filter, effective]);

  const allVisibleSelected = visible.length > 0 && visible.every((p) => selected.has(p.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allVisibleSelected) visible.forEach((p) => n.delete(p.id));
      else visible.forEach((p) => n.add(p.id));
      return n;
    });

  /** Põe no rascunho: estas pessoas vão para `to` (null = sem equipe). */
  const plan = (ids: string[], to: string | null) => {
    if (!data || !ids.length) return;
    setUndo((u) => [...u.slice(-29), draft]);
    setDraft((d) => {
      const next = { ...d };
      for (const id of ids) {
        const p = data.people.find((x) => x.id === id);
        if (!p) continue;
        if (p.group === to) delete next[id];
        else next[id] = to;
      }
      return next;
    });
    setSelected(new Set());
    setSaveError(null);
  };

  const selectedPeople = (data?.people ?? []).filter((p) => selected.has(p.id));
  const selectedWithTeam = selectedPeople.filter((p) => effective(p) !== null);

  const changes = useMemo(() => {
    if (!data) return [];
    return data.people.filter((p) => p.id in draft).map((p) => ({ person: p, from: p.group, to: draft[p.id] }));
  }, [data, draft]);

  const grouped = useMemo(() => {
    const m = new Map<string, { from: string | null; to: string | null; names: string[] }>();
    for (const c of changes) {
      const k = `${c.from}>${c.to}`;
      const g = m.get(k) ?? { from: c.from, to: c.to, names: [] };
      g.names.push(c.person.nickname);
      m.set(k, g);
    }
    return [...m.values()];
  }, [changes]);

  const save = async () => {
    if (saving || !changes.length) return;
    setSaving(true);
    setSaveError(null);
    const { data: res, error } = await supabaseBrowser().rpc("apply_group_changes", {
      p_changes: changes.map((c) => ({ user: c.person.id, from: c.from, to: c.to })),
    });
    setSaving(false);
    if (error) {
      setSaveError(errorMessage(error)); // rascunho e seleção continuam
      return;
    }
    const r = res as { applied: number; already: number };
    setDraft({});
    setUndo([]);
    setChangedOutside(new Set());
    setSheet(null);
    toast(
      `${r.applied} ${r.applied === 1 ? "alteração salva" : "alterações salvas"}${r.already ? ` (${r.already} já estava${r.already === 1 ? "" : "m"} assim)` : ""}`,
    );
    await reload(false);
  };

  if (loadError && !data) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="error">Não deu para carregar as equipes: {loadError}</Notice>
        <Button onClick={() => void reload(false)}>Tentar de novo</Button>
      </div>
    );
  }
  if (!data) {
    return (
      <span className="flex justify-center py-10 text-texto-2">
        <Spinner />
      </span>
    );
  }

  const focusTeam = filter.startsWith("g:") ? filter.slice(2) : null;
  const projOf = (g: string) => counts.projected.get(g) ?? 0;
  const slotsLabel = (n: number) => (n > LIMIT ? "acima do limite" : n === LIMIT ? "completa" : `${LIMIT - n} ${LIMIT - n === 1 ? "vaga" : "vagas"}`);
  // Equipes que recebem gente no rascunho e passariam de 4 (o banco também recusa).
  const incoming = new Set(changes.map((c) => c.to).filter((t): t is string => t !== null));
  const overTeams = data.teams.filter((t) => incoming.has(t.id) && projOf(t.id) > LIMIT);
  const addFree = addTo ? LIMIT - projOf(addTo) : 0;
  const addCount = addTo ? selectedPeople.filter((p) => effective(p) !== addTo).length : 0;
  const withTeam = data.people.length - (counts.projected.get(null) ?? 0);
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: `Todos ${data.people.length}` },
    { id: "none", label: `Sem equipe ${counts.projected.get(null) ?? 0}` },
    { id: "with", label: `Com equipe ${withTeam}` },
  ];

  return (
    <div className="flex flex-col gap-4 pb-40">
      {/* Visão geral: equipes com contagem atual e, se houver rascunho, a projetada */}
      <section aria-label="Equipes" className="flex flex-col gap-2">
        <p className="text-sm text-texto-2">
          {data.people.length} membros: <strong className="text-texto">{data.people.length - (counts.now.get(null) ?? 0)} com equipe</strong> e{" "}
          <strong className="text-texto">{counts.now.get(null) ?? 0} sem equipe</strong>.
        </p>
        {data.teams.length === 0 ? (
          <Notice>Nenhuma equipe cadastrada ainda. Crie uma em “Criar, renomear e apagar equipes” abaixo.</Notice>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {data.teams.map((t) => {
              const now = counts.now.get(t.id) ?? 0;
              const proj = counts.projected.get(t.id) ?? 0;
              const active = focusTeam === t.id;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setFilter(active ? "all" : `g:${t.id}`);
                      setAddTo(null);
                      setSelected(new Set());
                    }}
                    className={`flex w-full flex-col items-start rounded-2xl border p-3 text-left ${active ? "border-lilas bg-roxo/30" : "border-borda bg-uva"}`}
                  >
                    <strong className="w-full truncate">{t.name}</strong>
                    <span className="text-sm text-texto-2">
                      {now} de {LIMIT}
                      {proj !== now ? (
                        <span className={`font-bold ${proj > LIMIT ? "text-coral" : "text-sol"}`}>
                          {" "}
                          → {proj}
                        </span>
                      ) : null}
                    </span>
                    <span className={`text-xs font-bold ${proj > LIMIT ? "text-coral" : proj === LIMIT ? "text-sol" : "text-texto-3"}`}>{slotsLabel(proj)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Manutenção rápida da equipe aberta */}
      {focusTeam && !addTo ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-uva p-3">
          <strong>Equipe {nameOf(focusTeam)}</strong>
          <div className="grid grid-cols-3 gap-2">
            <Button
              size="md"
              disabled={projOf(focusTeam) >= LIMIT}
              onClick={() => {
                setAddTo(focusTeam);
                setFilter("none");
                setSelected(new Set());
              }}
            >
              Adicionar
            </Button>
            <Button size="md" variant="contorno" disabled={!selected.size} onClick={() => setSheet("move")}>
              Transferir
            </Button>
            <Button size="md" variant="contorno" disabled={!selectedWithTeam.length} onClick={() => plan(selectedWithTeam.map((p) => p.id), null)}>
              Remover
            </Button>
          </div>
          <span className="text-xs text-texto-3">
            {projOf(focusTeam) >= LIMIT
              ? `Equipe ${slotsLabel(projOf(focusTeam))} (limite de ${LIMIT}). Para pôr alguém, tire ou transfira um integrante antes.`
              : "Marque os integrantes abaixo para transferir ou remover."}
          </span>
        </div>
      ) : null}
      {addTo ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-roxo/30 p-3">
          <span className="text-sm">
            Adicionando à equipe <strong>{nameOf(addTo)}</strong>: marque quem vai entrar ({addFree > 0 ? `${addFree} ${addFree === 1 ? "vaga" : "vagas"}` : "sem vagas"}).
          </span>
          <Button
            size="md"
            variant="fantasma"
            onClick={() => {
              setFilter(`g:${addTo}`);
              setAddTo(null);
              setSelected(new Set());
            }}
          >
            Cancelar
          </Button>
        </div>
      ) : null}

      {/* Pesquisa e filtros */}
      <div className="flex flex-col gap-2">
        <label htmlFor="busca-integrantes" className="sr-only">
          Pesquisar por nome ou nickname
        </label>
        <input
          id="busca-integrantes"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Pesquisar por nome ou nickname"
          className={inputClass}
          autoComplete="off"
        />
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filtrar integrantes">
          {[...filters, ...data.teams.map((t) => ({ id: `g:${t.id}` as Filter, label: `${t.name} ${counts.projected.get(t.id) ?? 0}` }))].map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                if (addTo && f.id !== "none") setAddTo(null);
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold ${filter === f.id ? "border-lilas bg-roxo text-white" : "border-borda text-texto-2"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {changedOutside.size ? (
        <Notice tone="warn">
          Outra pessoa da staff mudou {changedOutside.size === 1 ? "1 pessoa" : `${changedOutside.size} pessoas`} do seu rascunho (marcadas com ⚠). Confira antes de salvar.
        </Notice>
      ) : null}

      {/* Lista com seleção */}
      {visible.length === 0 ? (
        <p className="py-6 text-center text-texto-2">{q ? "Ninguém encontrado com essa pesquisa." : "Ninguém neste filtro."}</p>
      ) : (
        <div className="flex flex-col">
          <label className="flex min-h-11 items-center gap-3 border-b border-uva-clara px-1 text-sm">
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} className="size-5 accent-[var(--color-roxo)]" />
            <span>
              {visible.length === 1
                ? "Selecionar o único resultado"
                : `Selecionar todos os ${visible.length} ${q || filter !== "all" ? "resultados deste filtro" : "membros"}`}
            </span>
          </label>
          <ul className="flex flex-col">
            {visible.map((p) => {
              const e = effective(p);
              const moved = p.id in draft;
              return (
                <li key={p.id}>
                  <label className={`flex min-h-14 items-center gap-3 border-b border-uva-clara px-1 py-2 ${selected.has(p.id) ? "bg-roxo/20" : ""}`}>
                    <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Selecionar ${p.nickname}`} className="size-5 shrink-0 accent-[var(--color-roxo)]" />
                    <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={40} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="truncate">
                        {changedOutside.has(p.id) ? "⚠ " : ""}
                        {p.nickname}
                      </strong>
                      {moved ? (
                        <span className="truncate text-xs">
                          <span className="text-texto-3 line-through">{nameOf(p.group)}</span> <span className="font-bold text-sol">→ {nameOf(e)}</span>
                        </span>
                      ) : (
                        <span className="truncate text-xs text-texto-2">{nameOf(p.group)}</span>
                      )}
                    </span>
                    {moved ? (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          setUndo((u) => [...u.slice(-29), draft]);
                          setDraft((d) => {
                            const n = { ...d };
                            delete n[p.id];
                            return n;
                          });
                        }}
                        className="shrink-0 rounded-full px-2 py-1 text-xs text-texto-2 underline"
                        aria-label={`Desfazer a mudança de ${p.nickname}`}
                      >
                        desfazer
                      </button>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Barra de ações + rascunho, presa acima da barra inferior */}
      <div className="fixed inset-x-0 z-30 px-3" style={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}>
        <div className="mx-auto flex max-w-[480px] flex-col gap-2 rounded-2xl border border-borda bg-uva p-3 shadow-2xl">
          {selected.size ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm">
                <strong>{selected.size}</strong> {selected.size === 1 ? "selecionado" : "selecionados"}
              </span>
              {addTo ? (
                <Button size="md" disabled={addCount > addFree} onClick={() => plan([...selected], addTo)}>
                  {addCount > addFree ? `Só ${addFree === 1 ? "cabe 1" : `cabem ${Math.max(addFree, 0)}`} em ${nameOf(addTo)}` : `Adicionar a ${nameOf(addTo)}`}
                </Button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button size="md" onClick={() => setSheet("move")} disabled={!data.teams.length}>
                    Mover para…
                  </Button>
                  <Button size="md" variant="contorno" disabled={!selectedWithTeam.length} onClick={() => plan(selectedWithTeam.map((p) => p.id), null)}>
                    Tirar da equipe
                  </Button>
                </div>
              )}
            </div>
          ) : null}
          {pending ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm">
                Rascunho: <strong>{pending}</strong> {pending === 1 ? "mudança" : "mudanças"} (nada salvo ainda)
              </span>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  size="md"
                  variant="fantasma"
                  disabled={!undo.length}
                  onClick={() => {
                    setDraft(undo[undo.length - 1] ?? {});
                    setUndo((u) => u.slice(0, -1));
                  }}
                >
                  Desfazer
                </Button>
                <Button
                  size="md"
                  variant="fantasma"
                  onClick={() => {
                    setUndo((u) => [...u.slice(-29), draft]);
                    setDraft({});
                  }}
                >
                  Descartar
                </Button>
                <Button size="md" onClick={() => setSheet("review")}>
                  Revisar
                </Button>
              </div>
            </div>
          ) : !selected.size ? (
            <span className="text-center text-sm text-texto-2">Marque integrantes para montar as equipes. Nada é salvo até você revisar.</span>
          ) : null}
        </div>
      </div>

      {/* Escolher a equipe de destino */}
      <Sheet open={sheet === "move"} onClose={() => setSheet(null)} title={`Mover ${selected.size} para…`}>
        <ul className="flex flex-col">
          {data.teams.map((t) => {
            const already = selectedPeople.filter((p) => effective(p) === t.id).length;
            const proj = counts.projected.get(t.id) ?? 0;
            const after = proj + selectedPeople.length - already;
            const full = after > LIMIT && after > proj;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={already === selectedPeople.length || full}
                  onClick={() => {
                    plan(selectedPeople.map((p) => p.id), t.id);
                    setSheet(null);
                  }}
                  className="flex min-h-14 w-full items-center justify-between gap-2 border-b border-uva-clara px-1 text-left disabled:opacity-50"
                >
                  <strong>{t.name}</strong>
                  <span className="text-sm text-texto-2">
                    {already === selectedPeople.length
                      ? "já estão nela"
                      : full
                        ? proj >= LIMIT
                          ? `${slotsLabel(proj)} (${proj} de ${LIMIT})`
                          : `só ${LIMIT - proj === 1 ? "cabe 1" : `cabem ${LIMIT - proj}`}`
                        : `${proj} → ${after} de ${LIMIT}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      {/* Revisão antes de gravar */}
      <Sheet open={sheet === "review"} onClose={() => !saving && setSheet(null)} title="Revisar e salvar">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-texto-2">
            {pending} {pending === 1 ? "pessoa muda" : "pessoas mudam"} de equipe. Confira antes de salvar:
          </p>
          <ul className="flex flex-col gap-2">
            {grouped.map((g) => (
              <li key={`${g.from}>${g.to}`} className="rounded-xl bg-uva-clara p-3">
                <span className="text-sm">
                  <strong>{nameOf(g.from)}</strong> → <strong className="text-sol">{nameOf(g.to)}</strong> · {g.names.length}
                </span>
                <p className="text-sm text-texto-2">{g.names.join(", ")}</p>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-1 rounded-xl border border-borda p-3 text-sm">
            <strong>Como as equipes ficam</strong>
            {[...data.teams.map((t) => ({ id: t.id as string | null, name: t.name })), { id: null, name: "Sem equipe" }].map((t) => {
              const now = counts.now.get(t.id) ?? 0;
              const proj = counts.projected.get(t.id) ?? 0;
              const over = t.id !== null && proj > LIMIT;
              return (
                <span key={t.id ?? "sem"} className="flex justify-between">
                  <span>{t.name}</span>
                  <span className={over ? "font-bold text-coral" : proj !== now ? "font-bold text-sol" : "text-texto-2"}>
                    {now}
                    {proj !== now ? ` → ${proj}` : ""}
                  </span>
                </span>
              );
            })}
          </div>
          {overTeams.length ? (
            <Notice tone="error">
              {overTeams.map((t) => `${t.name} ficaria com ${projOf(t.id)}`).join(", ")}. O limite é {LIMIT} integrantes por equipe: tire alguém antes de salvar.
            </Notice>
          ) : null}
          {saveError ? (
            <div className="flex flex-col gap-2">
              <Notice tone="error">{saveError}</Notice>
              <Button variant="contorno" onClick={() => void reload(true).then(() => setSaveError(null))}>
                Atualizar dados e revisar
              </Button>
            </div>
          ) : null}
          <Button loading={saving} disabled={!pending || overTeams.length > 0} onClick={() => void save()}>
            Salvar {pending} {pending === 1 ? "mudança" : "mudanças"}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

/** Últimas mudanças de equipe (histórico gravado pelo banco). */
export function ChangeLog() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ changed_at: string; user_nickname: string; by_nickname: string | null; from_name: string | null; to_name: string | null }[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("group_change_log", { p_limit: 50 })
      .then(({ data }) => alive && setRows((data ?? []) as typeof rows));
    return () => {
      alive = false;
    };
  }, [open]);
  return (
    <details className="rounded-2xl bg-uva p-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-bold">Últimas mudanças de equipe</summary>
      {rows === null ? (
        <span className="flex justify-center py-4 text-texto-2">
          <Spinner />
        </span>
      ) : rows.length === 0 ? (
        <p className="pt-2 text-sm text-texto-2">Nenhuma mudança registrada ainda.</p>
      ) : (
        <ul className="flex flex-col pt-2">
          {rows.map((r, i) => (
            <li key={i} className="border-b border-uva-clara py-2 text-sm last:border-0">
              <strong>{r.user_nickname}</strong>: {r.from_name ?? "Sem equipe"} → {r.to_name ?? "Sem equipe"}
              <span className="block text-xs text-texto-3">
                {new Date(r.changed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}
                {r.by_nickname ? ` · por ${r.by_nickname}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
