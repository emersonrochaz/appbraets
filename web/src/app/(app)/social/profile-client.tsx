"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, RoleBadge, Spinner, textareaClass } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { GiftArt, RarityTag } from "@/components/gift-art";
import { CATEGORY_LABEL } from "@/lib/gifts";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { AVAILABILITY_COLOR, AVAILABILITY_LABEL, type Role, type ShownAvailability } from "@/lib/types";
import { fire } from "@/lib/supabase/fire";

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

function Counter({ value, label, dot, onClick, href }: { value: number | null; label: string; dot?: boolean; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="relative font-display text-2xl leading-none tabular">
        {value ?? "—"}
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

type Friend = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; availability: ShownAvailability | null; accepted_at: string };

export function ProfileCounters({
  posts,
  friends,
  visits,
  newVisits,
  friendRequests,
  isMe,
  postsHref,
  userId,
  username,
  meId,
}: {
  posts: number;
  /** null: a pessoa escondeu a lista de amigos. */
  friends: number | null;
  visits: number;
  newVisits: number;
  friendRequests: number;
  isMe: boolean;
  postsHref: string;
  userId: string;
  username: string;
  meId: string;
}) {
  const [sheet, setSheet] = useState<"visits" | "friends" | null>(null);
  const [visitors, setVisitors] = useState<Visitor[] | null>(null);
  const [friendList, setFriendList] = useState<Friend[] | null>(null);

  const openFriends = async () => {
    setSheet("friends");
    const { data, error } = await supabaseBrowser().rpc("friends_of", { p_user: userId, p_limit: 5 });
    if (error) {
      setFriendList([]);
      return toast(errorMessage(error), "erro");
    }
    setFriendList((data ?? []) as Friend[]);
  };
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
    fire(supabase.rpc("mark_visits_seen"));
  };

  return (
    <>
      <div className="flex w-full divide-x divide-uva-clara rounded-2xl">
        <Counter value={posts} label="Publicações" href={postsHref} />
        <Counter value={friends} label="Amigos" dot={isMe && friendRequests > 0} onClick={friends === null ? undefined : openFriends} />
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
        {isMe && friendRequests > 0 ? (
          <Link href="/social/amigos/eu" onClick={() => setSheet(null)} className="rounded-xl bg-coral/15 px-3 py-2 text-sm font-bold text-coral no-underline">
            {friendRequests === 1 ? "1 pedido de amizade esperando você" : `${friendRequests} pedidos de amizade esperando você`}
          </Link>
        ) : null}
        {friendList === null ? (
          <span className="flex justify-center py-6 text-texto-2">
            <Spinner />
          </span>
        ) : friendList.length === 0 ? (
          <p className="py-4 text-texto-2">{isMe ? "Você ainda não tem amigos aqui. Adicione pelos perfis." : "Ainda sem amigos."}</p>
        ) : (
          <FriendRows friends={friendList} meId={meId} onPick={() => setSheet(null)} />
        )}
        <Link href={`/social/amigos/${isMe ? "eu" : username}`} onClick={() => setSheet(null)} className="self-center py-2 font-bold">
          Ver todos os amigos
        </Link>
      </Sheet>
    </>
  );
}

export function FriendRows({ friends, meId, onPick }: { friends: Friend[]; meId: string; onPick?: () => void }) {
  return (
    <ul className="flex flex-col">
      {friends.map((f) => (
        <li key={f.id} className="flex items-center gap-3 border-b border-uva-clara py-2.5">
          <Link href={f.id === meId ? "/social/eu" : `/social/perfil/${f.username}`} onClick={onPick} className="flex min-w-0 flex-1 items-center gap-3 text-texto no-underline">
            <span className="relative">
              <Avatar name={f.nickname} url={f.avatar_url} role={f.role} size={44} />
              {f.availability && f.availability !== "OFFLINE" ? (
                <span aria-hidden className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-uva" style={{ background: AVAILABILITY_COLOR[f.availability] }} />
              ) : null}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <strong className="truncate">{f.nickname}</strong>
              <span className="flex items-center gap-2 text-xs text-texto-3">
                <RoleBadge role={f.role} />
                {f.availability ? AVAILABILITY_LABEL[f.availability] : null}
              </span>
            </span>
          </Link>
          {f.id !== meId ? (
            <Link href={`/social/chat/${f.username}`} onClick={onPick} aria-label={`Conversar com ${f.nickname}`} className="flex size-11 items-center justify-center text-lilas">
              <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 5h16v11H9l-5 4z" />
              </svg>
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- Amizade (RF-05)

export function FriendButton({ userId, nickname, state }: { userId: string; nickname: string; state: "none" | "friends" | "sent" | "received" }) {
  const [current, setCurrent] = useState(state);
  const [loading, setLoading] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { router, toast } = useRefreshing();
  const call = async (key: string, fn: string, args: Record<string, unknown>, next: typeof current, msg: string) => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc(fn, args);
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    setCurrent(next);
    setConfirm(false);
    toast(msg);
    router.refresh();
  };

  if (current === "received") {
    return (
      <div className="flex w-full gap-2">
        <Button size="md" className="flex-1" loading={loading === "ok"} onClick={() => call("ok", "respond_friend_request", { p_user: userId, p_accept: true }, "friends", `Agora vocês são amigos`)}>
          Aceitar amizade
        </Button>
        <Button size="md" variant="fantasma" loading={loading === "no"} onClick={() => call("no", "respond_friend_request", { p_user: userId, p_accept: false }, "none", "Pedido recusado")}>
          Recusar
        </Button>
      </div>
    );
  }
  if (current === "sent") {
    return (
      <Button size="md" variant="fantasma" className="w-full" loading={loading === "cancel"} onClick={() => call("cancel", "remove_friend", { p_user: userId }, "none", "Pedido cancelado")}>
        Pedido enviado · cancelar
      </Button>
    );
  }
  if (current === "friends") {
    return (
      <>
        <Button size="md" variant="fantasma" className="w-full" onClick={() => setConfirm(true)}>
          ✓ Amigos
        </Button>
        <Confirm
          open={confirm}
          title={`Desfazer a amizade com ${nickname}?`}
          message="Vocês deixam de aparecer na lista de amigos um do outro e de ver o que for só para amigos."
          confirmLabel="Desfazer amizade"
          destructive
          loading={loading === "rm"}
          onClose={() => setConfirm(false)}
          onConfirm={() => call("rm", "remove_friend", { p_user: userId }, "none", "Amizade desfeita")}
        />
      </>
    );
  }
  return (
    <Button size="md" className="w-full" loading={loading === "add"} onClick={() => call("add", "send_friend_request", { p_user: userId }, "sent", "Pedido de amizade enviado")}>
      Adicionar amigo
    </Button>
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

const REPORT_TITLE = {
  USER: "Denunciar perfil",
  TESTIMONIAL: "Denunciar depoimento",
  POST: "Denunciar publicação",
  COMMENT: "Denunciar comentário",
  MESSAGE: "Denunciar mensagem",
  GIFT: "Denunciar presente",
} as const;

export function ReportButton({
  type,
  targetId,
  label = "Denunciar",
  className,
}: {
  type: keyof typeof REPORT_TITLE;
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
      <Sheet open={open} onClose={() => setOpen(false)} title={REPORT_TITLE[type]}>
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

// ---------------------------------------------------------------- Bloquear

/** Bloquear: a pessoa deixa de ver você e você deixa de ver ela; a amizade é desfeita. */
export function BlockButton({ userId, nickname, className }: { userId: string; nickname: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const { router, toast } = useRefreshing();
  const block = async () => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("block_user", { p_user: userId });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setOpen(false);
    toast(`${nickname} foi bloqueado(a)`);
    router.push("/social");
    router.refresh();
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? "text-sm text-texto-3"}>
        Bloquear
      </button>
      <Confirm
        open={open}
        title={`Bloquear ${nickname}?`}
        message="Vocês deixam de ver o perfil, as publicações e os stories um do outro, e não podem mais trocar mensagens, presentes ou depoimentos. A amizade é desfeita. Ninguém é avisado. Dá para desbloquear em Configurações."
        confirmLabel="Bloquear"
        destructive
        loading={loading}
        onConfirm={block}
        onClose={() => setOpen(false)}
      />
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

export type ReceivedGift = {
  id: string;
  name: string;
  emoji: string | null;
  rarity: string | null;
  category: string | null;
  image: string | null;
  sent_at: string;
  message: string | null;
  is_favorite: boolean;
  is_hidden: boolean;
  sender: { nickname: string; username: string } | null;
};

/** Presente recebido: toque abre o detalhe; quem recebeu favorita, esconde, mostra no chat ou denuncia. */
export function GiftReceived({ gift: g, owner, children }: { gift: ReceivedGift; owner: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const { router, toast } = useRefreshing();
  const set = async (key: string, fav: boolean | null, hid: boolean | null, msg: string) => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc("set_gift_flags", { p_id: g.id, p_favorite: fav, p_hidden: hid });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    setOpen(false);
    toast(msg);
    router.refresh();
  };
  const share = async () => {
    setLoading("chat");
    const { data, error } = await supabaseBrowser().rpc("share_gift_card", { p_user_gift: g.id, p_client_id: crypto.randomUUID() });
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    router.push(`/social/chat/c/${data as string}`);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="w-full text-left">
        {children}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={g.name}>
        <div className="mx-auto w-40">
          {open ? <GiftArt src={g.image} emoji={g.emoji} name={g.name} rarity={g.rarity} size="full" enter /> : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {g.category ? <span className="text-xs text-texto-2">{CATEGORY_LABEL[g.category as keyof typeof CATEGORY_LABEL] ?? ""}</span> : null}
          <RarityTag rarity={g.rarity} />
        </div>
        <p className="text-center text-sm text-texto-2">
          De{" "}
          {g.sender ? (
            <Link href={`/social/perfil/${g.sender.username}`} className="font-bold">
              {g.sender.nickname}
            </Link>
          ) : (
            "alguém"
          )}{" "}
          · {dateTime(g.sent_at)}
        </p>
        {g.message ? <p className="rounded-xl bg-uva-clara p-3 text-center italic">“{g.message}”</p> : null}
        {owner ? (
          <>
            <Button variant="fantasma" loading={loading === "fav"} onClick={() => set("fav", !g.is_favorite, null, g.is_favorite ? "Tirado dos favoritos" : "Marcado como favorito")}>
              {g.is_favorite ? "Tirar dos favoritos" : "Marcar como favorito ⭐"}
            </Button>
            <Button variant="fantasma" loading={loading === "hid"} onClick={() => set("hid", null, !g.is_hidden, g.is_hidden ? "O presente voltou para a vitrine" : "O presente ficou escondido")}>
              {g.is_hidden ? "Mostrar na vitrine" : "Esconder da vitrine"}
            </Button>
            {g.sender ? (
              <Button variant="fantasma" loading={loading === "chat"} onClick={share}>
                Mostrar no chat com {g.sender.nickname}
              </Button>
            ) : null}
            <p className="text-sm text-texto-3">Presentes escondidos só aparecem para você e para quem mandou.</p>
            <ReportButton type="GIFT" targetId={g.id} label="Denunciar este presente" className="text-sm text-texto-3" />
          </>
        ) : null}
      </Sheet>
    </>
  );
}
