"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, buttonClass, inputClass, Notice, Spinner } from "@/components/ui";
import type { ChatListItem } from "@/lib/chat";
import { eventDate, time, timeAgo } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  discordEventUrl,
  officialGroup,
  officialImageUrl,
  placeText,
  recurrenceText,
  type OfficialEvent,
} from "@/lib/sunday-city";
import { ConvAvatar } from "../social/chat/c/[id]/sheets";
import { importOfficial, refreshOfficial, removeOfficial } from "./actions";

// ----------------------------------------------------------------- relógio (sem diferença servidor × aparelho)

const subscribeClock = (cb: () => void) => {
  const t = setInterval(cb, 1000);
  return () => clearInterval(t);
};
const clockNow = () => Math.floor(Date.now() / 1000) * 1000;
const serverClock = () => null;
/** Agora (atualiza a cada segundo); null na renderização do servidor. */
export function useNow() {
  return useSyncExternalStore(subscribeClock, clockNow, serverClock);
}

function span(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  if (m >= 10) return `${m} min`;
  return `${m} min ${String(s % 60).padStart(2, "0")} s`;
}

function Countdown({ e }: { e: OfficialEvent }) {
  const now = useNow();
  if (now === null) return <span className="text-sm text-texto-3">…</span>;
  const g = officialGroup(e, now);
  const start = new Date(e.starts_at).getTime();
  if (g === "now") {
    const end = e.ends_at ? new Date(e.ends_at).getTime() : null;
    return <span className="text-sm font-bold text-[#3ddc84]">{end && end > now ? `Termina em ${span(end - now)}` : "Acontecendo agora"}</span>;
  }
  if (g !== "next") return null;
  if (start > now) return <span className="text-sm font-bold text-sol">Começa em {span(start - now)}</span>;
  return <span className="text-sm font-bold text-sol">Aguardando começar no Discord</span>;
}

// ----------------------------------------------------------------- cartão

const STATUS: Record<string, { label: string; className: string }> = {
  now: { label: "Acontecendo agora", className: "bg-[#3ddc84]/15 text-[#3ddc84]" },
  next: { label: "Agendado", className: "bg-lilas/15 text-lilas" },
  done: { label: "Encerrado", className: "bg-texto-3/15 text-texto-3" },
  canceled: { label: "Cancelado", className: "bg-coral/15 text-coral" },
};

function whenText(e: OfficialEvent) {
  if (!e.ends_at) return eventDate(e.starts_at);
  const sameDay = new Date(e.starts_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) === new Date(e.ends_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return sameDay ? `${eventDate(e.starts_at)} até ${time(e.ends_at)}` : `${eventDate(e.starts_at)} até ${eventDate(e.ends_at).toLowerCase()}`;
}

export function OfficialCard({
  e,
  reminded,
  canRemove,
  serverNow,
  staff = false,
}: {
  e: OfficialEvent;
  reminded: boolean;
  canRemove: boolean;
  serverNow: number;
  staff?: boolean;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const [share, setShare] = useState(false);
  const group = officialGroup(e, serverNow);
  const st = STATUS[group];
  const img = officialImageUrl(e);
  const translated = e.name_pt && e.name_pt.trim().toLowerCase() !== e.name.trim().toLowerCase();
  const desc = showOriginal ? e.description : (e.description_pt ?? e.description);
  const stale = e.sync_failed_at && (!e.synced_at || e.sync_failed_at > e.synced_at);
  const rec = recurrenceText(e.recurrence);
  const closed = group === "done" || group === "canceled";

  return (
    <article id={`oficial-${e.id}`} className={`overflow-hidden rounded-3xl border bg-uva ${group === "now" ? "border-[#3ddc84]/60" : "border-borda"} ${closed ? "opacity-80" : ""}`}>
      {img && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" loading="lazy" onError={() => setImgOk(false)} className="aspect-[5/2] w-full bg-uva-clara object-cover" />
      ) : null}
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-roxo/30 px-2.5 py-0.5 text-[13px] font-bold text-lilas">
            <DiscordIcon /> Sunday City
          </span>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-bold ${st.className}`}>
            {group === "now" ? <span aria-hidden className="size-2 animate-pulse rounded-full bg-[#3ddc84]" /> : null}
            {st.label}
          </span>
          {e.removed_at ? <span className="text-xs text-texto-3">saiu da agenda do Discord</span> : null}
        </div>

        <div className="flex flex-col gap-1">
          <h3 className="font-display text-[22px] leading-tight">{translated && !showOriginal ? e.name_pt : e.name}</h3>
          {translated ? <span className="text-xs text-texto-3">{showOriginal ? `Tradução: ${e.name_pt}` : `Original: ${e.name}`}</span> : null}
          <span className="text-sm text-texto-2">{whenText(e)}</span>
          <Countdown e={e} />
        </div>

        <ul className="flex flex-col gap-1 text-sm text-texto-2">
          <li>📍 {placeText(e)}</li>
          {e.user_count !== null ? <li>⭐ {e.user_count} {e.user_count === 1 ? "interessado" : "interessados"} no Discord</li> : null}
          {rec ? <li>🔁 {rec}</li> : null}
        </ul>

        {desc ? (
          <div className="flex flex-col gap-1">
            <p className={`whitespace-pre-line break-words text-texto-2 ${expanded ? "" : "line-clamp-5"}`}>{desc}</p>
            <div className="flex flex-wrap gap-x-4">
              {desc.length > 220 ? (
                <button type="button" onClick={() => setExpanded((x) => !x)} className="text-sm font-bold text-lilas">
                  {expanded ? "Mostrar menos" : "Ler tudo"}
                </button>
              ) : null}
              {e.description_pt ? (
                <button type="button" onClick={() => setShowOriginal((x) => !x)} className="text-sm font-bold text-lilas">
                  {showOriginal ? "Ver tradução" : "Ver original (inglês)"}
                </button>
              ) : e.description ? (
                <span className="text-xs text-texto-3">
                  Tradução automática pendente; mostrando o original. O app tenta de novo a cada 5 min.
                  {staff && e.sync_error?.startsWith("Tradução:") ? <span className="block text-sol">Staff: {e.sync_error}</span> : null}
                </span>
              ) : null}
            </div>
            {e.description_pt && !showOriginal ? <span className="text-xs text-texto-3">Tradução automática.</span> : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <a href={discordEventUrl(e)} target="_blank" rel="noopener noreferrer" className={buttonClass("primario", "md", "text-white! no-underline")}>
            Abrir no Discord
          </a>
          <Button size="md" variant="fantasma" onClick={() => setShare(true)}>
            Compartilhar
          </Button>
          {!closed ? <ReminderButton id={e.id} on={reminded} /> : null}
          {canRemove ? <RemoveButton id={e.id} name={e.name_pt ?? e.name} /> : null}
        </div>

        <span className="text-xs text-texto-3">
          {stale ? (
            <span className="text-sol">
              ⚠ Não deu para atualizar com o Discord {e.sync_failed_at ? timeAgo(e.sync_failed_at) : ""}. Mostrando os últimos dados válidos
              {e.synced_at ? ` (de ${eventDate(e.synced_at).toLowerCase()})` : ""}.
            </span>
          ) : e.synced_at ? (
            `Sincronizado com o Discord ${timeAgo(e.synced_at)}`
          ) : null}
        </span>
      </div>
      <ShareSheet e={e} open={share} onClose={() => setShare(false)} />
    </article>
  );
}

function ReminderButton({ id, on }: { id: string; on: boolean }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <Button
      size="md"
      variant={on ? "contorno" : "fantasma"}
      loading={busy}
      aria-pressed={on}
      onClick={async () => {
        setBusy(true);
        const { data, error } = await supabaseBrowser().rpc("toggle_official_reminder", { p_event: id });
        setBusy(false);
        if (error) return toast(errorMessage(error), "erro");
        toast(data ? "Combinado: você recebe um aviso 15 min antes e se o horário mudar." : "Lembrete desligado");
        router.refresh();
      }}
    >
      {on ? "✓ Lembrete ligado" : "🔔 Lembrar-me"}
    </Button>
  );
}

function RemoveButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button size="md" variant="fantasma" className="text-coral!" onClick={() => setOpen(true)}>
        Tirar do Mural
      </Button>
      <Confirm
        open={open}
        title={`Tirar ${name} do Mural?`}
        message="Só a cópia do app sai (e os lembretes dela). O evento continua no Discord do Sunday City; o app nunca altera nem apaga nada lá."
        confirmLabel="Tirar do Mural"
        destructive
        loading={busy}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          const r = await removeOfficial(id);
          setBusy(false);
          if (r.error) return toast(r.error, "erro");
          setOpen(false);
          toast("Evento tirado do Mural");
        }}
      />
    </>
  );
}

// ----------------------------------------------------------------- compartilhar no Bræts Chat

function ShareSheet({ e, open, onClose }: { e: OfficialEvent; open: boolean; onClose: () => void }) {
  const [list, setList] = useState<ChatListItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  // Conversas para escolher (carrega ao abrir).
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("chat_list")
      .then(({ data }) => alive && setList(((data ?? []) as ChatListItem[]).filter((c) => !c.archived)));
    return () => {
      alive = false;
    };
  }, [open]);

  const close = () => {
    setPicked([]);
    onClose();
  };
  const url = discordEventUrl(e);
  const title = e.name_pt ?? e.name;
  const send = async () => {
    setBusy(true);
    const content = `📅 ${title}\n${eventDate(e.starts_at)} (horário de Brasília)\n${url}`;
    const sb = supabaseBrowser();
    let fail: string | null = null;
    for (const conv of picked) {
      const { error } = await sb.rpc("send_text", {
        p_conv: conv,
        p_client_id: crypto.randomUUID(),
        p_content: content,
        p_reply_to: null,
        p_link: { url, title, description: `Evento oficial do Sunday City · ${eventDate(e.starts_at)}`, site: "Discord · Sunday City" },
      });
      if (error) fail = errorMessage(error);
    }
    setBusy(false);
    if (fail) return toast(fail, "erro");
    toast(picked.length === 1 ? "Enviado no chat" : `Enviado em ${picked.length} conversas`);
    close();
  };
  const shareOutside = async () => {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) await nav.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copiado");
      }
    } catch {
      // cancelado
    }
  };

  return (
    <Sheet open={open} onClose={close} title="Compartilhar no Bræts Chat">
      {list === null ? (
        <span className="flex justify-center py-6 text-texto-2">
          <Spinner />
        </span>
      ) : list.length === 0 ? (
        <p className="text-texto-2">Você ainda não tem conversas no chat.</p>
      ) : (
        <ul className="flex max-h-[45vh] flex-col overflow-y-auto">
          {list.map((c) => {
            const on = picked.includes(c.conversation_id);
            return (
              <li key={c.conversation_id}>
                <label className="flex min-h-14 items-center gap-3 border-b border-uva-clara">
                  <ConvAvatar c={c} size={40} />
                  <span className="min-w-0 flex-1 truncate font-bold">{c.title}</span>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && picked.length >= 5}
                    onChange={() => setPicked((p) => (on ? p.filter((x) => x !== c.conversation_id) : [...p, c.conversation_id]))}
                    className="size-5 accent-roxo"
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <Button loading={busy} disabled={!picked.length} onClick={send}>
        Enviar{picked.length ? ` (${picked.length})` : ""}
      </Button>
      <Button variant="fantasma" onClick={shareOutside}>
        Compartilhar fora do app
      </Button>
    </Sheet>
  );
}

// ----------------------------------------------------------------- staff: importar e atualizar

export function ImportOfficial() {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const submit = async () => {
    setErr(null);
    setBusy(true);
    const r = await importOfficial(link);
    setBusy(false);
    if (r.error) return setErr(r.error);
    toast(r.existed ? "Evento atualizado com o Discord" : "Evento do Sunday City importado");
    setLink("");
    setOpen(false);
  };
  return (
    <>
      <Button variant="contorno" onClick={() => setOpen(true)}>
        Importar evento do Discord
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Importar evento do Sunday City">
        <p className="text-sm text-texto-2">
          No Discord do Sunday City, abra o evento → <strong>Compartilhar</strong> → <strong>Copiar link</strong>, e cole aqui. Daí em diante o app confere esse
          evento sozinho a cada 5 minutos (horário, descrição, status e interessados).
        </p>
        <label htmlFor="link-evento" className="sr-only">
          Link do evento
        </label>
        <input
          id="link-evento"
          value={link}
          onChange={(ev) => setLink(ev.target.value)}
          placeholder="https://discord.gg/playsundaycity?event=…"
          inputMode="url"
          autoComplete="off"
          className={inputClass}
        />
        {err ? <Notice tone="error">{err}</Notice> : null}
        <Button loading={busy} disabled={!link.trim()} onClick={submit}>
          Importar
        </Button>
      </Sheet>
    </>
  );
}

export function RefreshOfficial() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Button
      size="md"
      variant="link"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const r = await refreshOfficial();
        setBusy(false);
        if (r.error) return toast(r.error, "erro");
        toast(r.skipped ? "Já foi atualizado há menos de 1 minuto" : "Atualizado com o Discord");
      }}
    >
      Atualizar agora
    </Button>
  );
}

function DiscordIcon() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.4C.6 9 0 13.6.3 18.1A19.8 19.8 0 0 0 6.3 21l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14 14 0 0 0 11.8 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.4-5.2-.7-9.8-3.4-13.6ZM8.5 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4Z" />
    </svg>
  );
}
