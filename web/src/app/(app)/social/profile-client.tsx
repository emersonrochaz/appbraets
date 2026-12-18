"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, RoleBadge, Spinner, textareaClass } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";

function useRefreshing() {
  const router = useRouter();
  const toast = useToast();
  return { router, toast };
}

// ---------------------------------------------------------------- Status (RF-01)

/** Balão acima da foto. No próprio perfil, toca para criar, trocar ou apagar. */
export function StatusBubble({ text, isMe }: { text: string | null; isMe: boolean }) {
  const [open, setOpen] = useState(false);
  if (!isMe) {
    return text ? <Bubble>{text}</Bubble> : null;
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={text ? "Mudar status" : "Adicionar status"}>
        {text ? <Bubble>{text}</Bubble> : <Bubble muted>+ Adicionar status</Bubble>}
      </button>
      <StatusSheet open={open} onClose={() => setOpen(false)} current={text} />
    </>
  );
}

function Bubble({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <span
      className={`relative inline-block max-w-[260px] break-words rounded-2xl px-3.5 py-2 text-sm ${
        muted ? "border border-dashed border-borda text-texto-3" : "bg-uva-clara text-texto"
      }`}
    >
      {children}
      <span
        aria-hidden
        className={`absolute -bottom-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 ${muted ? "hidden" : "bg-uva-clara"}`}
      />
    </span>
  );
}

export function StatusSheet({ open, onClose, current }: { open: boolean; onClose: () => void; current: string | null }) {
  const [text, setText] = useState(current ?? "");
  const [loading, setLoading] = useState<"save" | "clear" | null>(null);
  const { router, toast } = useRefreshing();
  const save = async (value: string, key: "save" | "clear") => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc("set_status", { p_text: value });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    toast(value.trim() ? "Status publicado por 24 horas" : "Status apagado");
    if (!value.trim()) setText("");
    onClose();
    router.refresh();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Seu status">
      <p className="text-sm text-texto-2">Aparece acima da sua foto e some sozinho depois de 24 horas.</p>
      <Field label={`Status (${text.length}/60)`}>
        <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder="No que você está pensando?" className={inputClass} />
      </Field>
      <Button loading={loading === "save"} disabled={!text.trim()} onClick={() => save(text, "save")}>
        Publicar status
      </Button>
      {current ? (
        <Button variant="link" className="text-coral" loading={loading === "clear"} onClick={() => save("", "clear")}>
          Apagar status
        </Button>
      ) : null}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Contadores (RF-03, RF-04, RF-05)

function Counter({ value, label, dot, onClick, href }: { value: number; label: string; dot?: boolean; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="relative font-display text-2xl leading-none tabular">
        {value}
        {dot ? <span aria-label="novas" className="absolute -right-2.5 top-0 size-2 rounded-full bg-coral" /> : null}
      </span>
      <span className="text-xs text-texto-2">{label}</span>
    </>
  );
  const cls = "flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 text-texto no-underline active:bg-uva-clara";
  if (href) {
    return (
      <Link href={href} scroll={false} className={cls}>
        {inner}
      </Link>
    );
  }
  if (!onClick) return <div className={cls}>{inner}</div>;
  return (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

type Visitor = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; visited_at: string; is_new: boolean };

export function ProfileCounters({
  posts,
  friends,
  visits,
  newVisits,
  isMe,
  postsHref,
}: {
  posts: number;
  friends: number;
  visits: number;
  newVisits: number;
  isMe: boolean;
  postsHref: string;
}) {
  const [sheet, setSheet] = useState<"visits" | "friends" | null>(null);
  const [visitors, setVisitors] = useState<Visitor[] | null>(null);
  const [seen, setSeen] = useState(false);
  const { toast } = useRefreshing();

  const openVisits = async () => {
    setSheet("visits");
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.rpc("my_visitors");
    if (error) {
      setVisitors([]);
      return toast(errorMessage(error), "erro");
    }
    setVisitors((data ?? []) as Visitor[]);
    setSeen(true);
    void supabase.rpc("mark_visits_seen");
  };

  return (
    <>
      <div className="flex w-full divide-x divide-uva-clara rounded-2xl">
        <Counter value={posts} label="Publicações" href={postsHref} />
        <Counter value={friends} label="Amigos" onClick={() => setSheet("friends")} />
        <Counter value={visits} label="Visitas" dot={isMe && newVisits > 0 && !seen} onClick={isMe ? openVisits : undefined} />
      </div>

      <Sheet open={sheet === "visits"} onClose={() => setSheet(null)} title="Quem visitou seu perfil">
        <p className="text-sm text-texto-2">
          As 5 visitas mais recentes, uma por pessoa. Só você vê esta lista. O total conta no máximo uma visita de cada pessoa a cada 24 horas.
        </p>
        {visitors === null ? (
          <span className="flex justify-center py-6 text-texto-2">
            <Spinner />
          </span>
        ) : visitors.length === 0 ? (
          <p className="py-4 text-texto-2">Ninguém visitou ainda.</p>
        ) : (
          <ul className="flex flex-col">
            {visitors.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/social/perfil/${v.username}`}
                  onClick={() => setSheet(null)}
                  className="flex items-center gap-3 border-b border-uva-clara py-2.5 text-texto no-underline"
                >
                  <Avatar name={v.nickname} url={v.avatar_url} role={v.role} size={44} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <strong className="truncate">{v.nickname}</strong>
                      {v.is_new ? <span className="rounded-full bg-coral/20 px-1.5 text-[11px] font-bold text-coral">nova</span> : null}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-texto-3">
                      <RoleBadge role={v.role} />
                      {dateTime(v.visited_at)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet open={sheet === "friends"} onClose={() => setSheet(null)} title="Amigos">
        <p className="text-texto-2">
          As amizades (pedir, aceitar e ver a lista completa) chegam na próxima etapa do Bræts Social, junto com o feed.
        </p>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- Compartilhar (RF-13)

export function ShareProfile({ username, nickname }: { username: string; nickname: string }) {
  const { toast } = useRefreshing();
  const share = async () => {
    const url = `${window.location.origin}/social/perfil/${username}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: `${nickname} no Braets`, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link do perfil copiado");
    } catch {
      toast(url);
    }
  };
  return (
    <Button variant="fantasma" size="md" onClick={share} className="flex-1">
      Compartilhar
    </Button>
  );
}

// ---------------------------------------------------------------- Denunciar

export function ReportButton({
  type,
  targetId,
  label = "Denunciar",
  className,
}: {
  type: "USER" | "TESTIMONIAL";
  targetId: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const { toast } = useRefreshing();
  const send = async () => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("report_content", { p_type: type, p_target: targetId, p_reason: reason });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setOpen(false);
    setReason("");
    toast("Denúncia enviada. A staff vai analisar.");
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? "text-sm text-texto-3"}>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={type === "USER" ? "Denunciar perfil" : "Denunciar depoimento"}>
        <p className="text-sm text-texto-2">O Líder, os Admins e o Moderador SC recebem a denúncia. Quem foi denunciado não fica sabendo quem denunciou.</p>
        <Field label="O que aconteceu?">
          <textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className={textareaClass} />
        </Field>
        <Button variant="destrutivo" loading={loading} disabled={reason.trim().length < 3} onClick={send}>
          Enviar denúncia
        </Button>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- Depoimentos (RF-09)

export function TestimonialOwnerActions({ id, author, pending }: { id: string; author: string; pending: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState<"ok" | "del" | null>(null);
  const { router, toast } = useRefreshing();
  const approve = async () => {
    setLoading("ok");
    const { error } = await supabaseBrowser().rpc("approve_testimonial", { p_id: id });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    toast("Depoimento publicado no seu perfil");
    router.refresh();
  };
  const remove = async () => {
    setLoading("del");
    const { error } = await supabaseBrowser().from("testimonials").delete().eq("id", id);
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    setConfirm(false);
    toast(pending ? "Depoimento recusado" : "Depoimento apagado");
    router.refresh();
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <ReportButton type="TESTIMONIAL" targetId={id} />
      {pending ? (
        <>
          <Button size="md" variant="fantasma" loading={loading === "del"} onClick={remove}>
            Recusar
          </Button>
          <Button size="md" loading={loading === "ok"} onClick={approve}>
            Aceitar
          </Button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="text-sm text-coral">
          Apagar
        </button>
      )}
      <Confirm
        open={confirm}
        title="Apagar este depoimento?"
        message={`O depoimento de ${author} some do seu perfil.`}
        confirmLabel="Apagar depoimento"
        destructive
        loading={loading === "del"}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
      />
    </div>
  );
}

export function WithdrawTestimonial({ id }: { id: string }) {
  const [loading, setLoading] = useState(false);
  const { router, toast } = useRefreshing();
  return (
    <Button
      variant="link"
      size="md"
      loading={loading}
      className="text-coral"
      onClick={async () => {
        setLoading(true);
        const { error } = await supabaseBrowser().from("testimonials").delete().eq("id", id);
        setLoading(false);
        if (error) return toast(errorMessage(error), "erro");
        toast("Depoimento retirado");
        router.refresh();
      }}
    >
      Retirar
    </Button>
  );
}

// ---------------------------------------------------------------- Presentes (RF-08)

export function GiftOwnerMenu({ id, favorite, hidden, children }: { id: string; favorite: boolean; hidden: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const { router, toast } = useRefreshing();
  const set = async (key: string, fav: boolean | null, hid: boolean | null, msg: string) => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc("set_gift_flags", { p_id: id, p_favorite: fav, p_hidden: hid });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    setOpen(false);
    toast(msg);
    router.refresh();
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="w-full text-left">
        {children}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Presente">
        <Button variant="fantasma" loading={loading === "fav"} onClick={() => set("fav", !favorite, null, favorite ? "Tirado dos favoritos" : "Marcado como favorito")}>
          {favorite ? "Tirar dos favoritos" : "Marcar como favorito ⭐"}
        </Button>
        <Button variant="fantasma" loading={loading === "hid"} onClick={() => set("hid", null, !hidden, hidden ? "O presente voltou para a vitrine" : "O presente ficou escondido")}>
          {hidden ? "Mostrar na vitrine" : "Esconder da vitrine"}
        </Button>
        <p className="text-sm text-texto-3">Presentes escondidos só aparecem para você e para quem mandou.</p>
      </Sheet>
    </>
  );
}
