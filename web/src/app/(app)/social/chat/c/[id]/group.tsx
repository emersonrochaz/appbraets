"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, RoleBadge, Spinner, textareaClass } from "@/components/ui";
import { GROUP_CATEGORY_LABEL, hourMinute, type ConversationHeader, type GroupMember } from "@/lib/chat";
import { compressImage } from "@/lib/image";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { AVAILABILITY_LABEL, type Role } from "@/lib/types";

const SILENCE_OPTIONS = [
  { label: "15 minutos", min: 15 },
  { label: "1 hora", min: 60 },
  { label: "8 horas", min: 480 },
  { label: "1 dia", min: 1440 },
  { label: "7 dias", min: 10080 },
];

const STAFF_ROLES: Role[] = ["LEADER", "ADMIN", "MODERATOR"];

const ACTION_LABEL: Record<string, string> = {
  DELETE_MESSAGE: "apagou uma mensagem de",
  PIN: "fixou uma mensagem de",
  UNPIN: "desafixou uma mensagem de",
  REMOVE_MEMBER: "removeu",
  MAKE_ADMIN: "tornou administrador(a)",
  REMOVE_ADMIN: "tirou de administrador(a)",
  SILENCE: "silenciou",
  UNSILENCE: "tirou o silêncio de",
  ONLY_ADMINS_ON: "deixou só administradores escreverem",
  ONLY_ADMINS_OFF: "liberou todos para escrever",
  INVITE_RESET: "trocou o link de convite",
  INVITE_REVOKED: "desativou o link de convite",
};

const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabaseBrowser().rpc(fn, args);
  if (error) throw new Error(errorMessage(error));
  return data;
}

/** Ações da administração na tela "Dados do grupo". */
export function GroupAdminTools({ header, meId, onChanged }: { header: ConversationHeader; meId: string; onChanged: () => void }) {
  const [open, setOpen] = useState<"edit" | "add" | "invite" | "log" | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const toast = useToast();
  const group = header.kind === "GROUP";

  const changePhoto = async (file: File) => {
    setPhotoBusy(true);
    try {
      const small = await compressImage(file, 512, 0.85);
      const supabase = supabaseBrowser();
      const folder = `${meId}/grupos`;
      const name = `${header.id}-${Date.now()}.${small.type === "image/webp" ? "webp" : "jpg"}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(`${folder}/${name}`, small, { contentType: small.type });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("avatars").getPublicUrl(`${folder}/${name}`);
      await rpc("set_group_avatar", { p_conv: header.id, p_url: data.publicUrl });
      // Apaga as fotos antigas deste grupo que você mesmo subiu.
      const { data: files } = await supabase.storage.from("avatars").list(folder, { limit: 100 });
      const old = (files ?? []).filter((f) => f.name.startsWith(`${header.id}-`) && f.name !== name).map((f) => `${folder}/${f.name}`);
      if (old.length) await supabase.storage.from("avatars").remove(old);
      toast("Foto do grupo trocada");
      onChanged();
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setPhotoBusy(false);
    }
  };

  const item = (label: string, icon: string, fn: () => void) => (
    <li key={label}>
      <button type="button" onClick={fn} className="flex min-h-12 w-full items-center gap-3 border-b border-uva-clara px-1 text-left">
        <span aria-hidden className="w-6 text-center">{icon}</span>
        <span className="flex-1">{label}</span>
      </button>
    </li>
  );

  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-sm font-bold text-texto-2">Administração</h4>
      <ul className="flex flex-col">
        {item(group ? "Editar nome, descrição e envio" : "Editar descrição e envio", "✏️", () => setOpen("edit"))}
        {group ? (
          <li>
            <label className={`flex min-h-12 w-full cursor-pointer items-center gap-3 border-b border-uva-clara px-1 ${photoBusy ? "pointer-events-none opacity-60" : ""}`}>
              <span aria-hidden className="w-6 text-center">🖼️</span>
              <span className="flex-1">Mudar a foto do grupo</span>
              {photoBusy ? <Spinner /> : null}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void changePhoto(f);
                }}
              />
            </label>
          </li>
        ) : null}
        {group ? item("Adicionar pessoas", "➕", () => setOpen("add")) : null}
        {group ? item("Link de convite", "🔗", () => setOpen("invite")) : null}
        {item("Registro de moderação", "🛡️", () => setOpen("log"))}
      </ul>
      <EditGroupSheet open={open === "edit"} header={header} onClose={() => setOpen(null)} onSaved={onChanged} />
      <AddMembersSheet open={open === "add"} conversationId={header.id} onClose={() => setOpen(null)} onAdded={onChanged} />
      <InviteSheet open={open === "invite"} conversationId={header.id} onClose={() => setOpen(null)} />
      <ModerationLogSheet open={open === "log"} conversationId={header.id} onClose={() => setOpen(null)} />
    </section>
  );
}

function EditGroupSheet({ open, header, onClose, onSaved }: { open: boolean; header: ConversationHeader; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(header.title ?? "");
  const [description, setDescription] = useState(header.description ?? "");
  const [onlyAdmins, setOnlyAdmins] = useState(header.only_admins);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const toast = useToast();
  // Ao abrir, começa com os dados atuais.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(header.title ?? "");
      setDescription(header.description ?? "");
      setOnlyAdmins(header.only_admins);
    }
  }
  const save = async () => {
    setBusy(true);
    try {
      await rpc("update_group", { p_conv: header.id, p_title: title, p_description: description, p_only_admins: onlyAdmins });
      toast("Grupo atualizado");
      onSaved();
      onClose();
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Editar grupo">
      {header.kind === "GROUP" ? (
        <Field label="Nome do grupo">
          <input className={inputClass} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      ) : null}
      <Field label="Descrição (regras, avisos)">
        <textarea className={textareaClass} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-uva-clara px-3">
        <span>Só administradores escrevem</span>
        <input type="checkbox" role="switch" checked={onlyAdmins} onChange={(e) => setOnlyAdmins(e.target.checked)} className="size-5 accent-roxo" />
      </label>
      <Button loading={busy} onClick={save}>
        Salvar
      </Button>
    </Sheet>
  );
}

export type Candidate = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; can_add: boolean };

/** Escolher pessoas (usado em "Novo grupo" e em "Adicionar pessoas"). */
export function PeoplePicker({ conversationId, picked, onChange }: { conversationId: string | null; picked: Candidate[]; onChange: (p: Candidate[]) => void }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Candidate[] | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      void supabaseBrowser()
        .rpc("group_candidates", { p_query: q, p_conv: conversationId })
        .then(({ data }) => alive && setList((data ?? []) as Candidate[]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, conversationId]);
  const ids = new Set(picked.map((p) => p.id));
  return (
    <div className="flex flex-col gap-2">
      {picked.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Escolhidas">
          {picked.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onChange(picked.filter((x) => x.id !== p.id))} className="flex h-9 items-center gap-1.5 rounded-full bg-roxo pl-1 pr-3 text-sm text-white">
                <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={32} />
                {p.nickname} <span aria-label="tirar">✕</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou @usuário" aria-label="Buscar pessoas" />
      {list === null ? (
        <span className="flex justify-center py-4 text-texto-2"><Spinner /></span>
      ) : !list.length ? (
        <p className="py-3 text-center text-sm text-texto-3">Ninguém encontrado.</p>
      ) : (
        <ul className="flex flex-col">
          {list.map((u) => (
            <li key={u.id}>
              <label className={`flex min-h-14 items-center gap-3 border-b border-uva-clara py-1.5 ${u.can_add ? "" : "opacity-60"}`}>
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={40} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate">{u.nickname}</strong>
                  <span className="truncate text-xs text-texto-3">{u.can_add ? `@${u.username}` : "Só aceita de amigos: mande o link de convite"}</span>
                </span>
                <input
                  type="checkbox"
                  disabled={!u.can_add}
                  checked={ids.has(u.id)}
                  onChange={(e) => onChange(e.target.checked ? [...picked, u] : picked.filter((x) => x.id !== u.id))}
                  className="size-5 accent-roxo"
                  aria-label={`Escolher ${u.nickname}`}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddMembersSheet({ open, conversationId, onClose, onAdded }: { open: boolean; conversationId: string; onClose: () => void; onAdded: () => void }) {
  const [picked, setPicked] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const close = () => {
    setPicked([]);
    onClose();
  };
  const add = async () => {
    setBusy(true);
    try {
      const n = (await rpc("add_group_members", { p_conv: conversationId, p_users: picked.map((p) => p.id) })) as number;
      toast(n === 1 ? "1 pessoa adicionada" : `${n} pessoas adicionadas`);
      onAdded();
      close();
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={close} title="Adicionar pessoas">
      {open ? <PeoplePicker conversationId={conversationId} picked={picked} onChange={setPicked} /> : null}
      <Button loading={busy} disabled={!picked.length} onClick={add}>
        Adicionar{picked.length ? ` (${picked.length})` : ""}
      </Button>
    </Sheet>
  );
}

function InviteSheet({ open, conversationId, onClose }: { open: boolean; conversationId: string; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("group_invite", { p_conv: conversationId })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) toast(errorMessage(error), "erro");
        else setCode(data as string);
      });
    return () => {
      alive = false;
    };
  }, [open, conversationId, toast]);
  const url = code ? `${window.location.origin}/social/chat/convite-grupo/${code}` : "";
  const run = async (args: { p_reset?: boolean; p_revoke?: boolean }, done: string) => {
    setBusy(true);
    try {
      setCode((await rpc("group_invite", { p_conv: conversationId, ...args })) as string | null);
      toast(done);
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setBusy(false);
      setConfirmRevoke(false);
    }
  };
  return (
    <>
      <Sheet open={open && !confirmRevoke} onClose={onClose} title="Link de convite">
        <p className="text-sm text-texto-2">Quem tiver o link e for da Bræts entra no grupo. Quem foi removido não volta pelo link.</p>
        {code ? (
          <>
            <code className="break-all rounded-xl bg-uva-clara p-3 text-sm">{url}</code>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="md"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    toast("Link copiado");
                  } catch {
                    toast("Não deu para copiar. Segure o link para copiar.", "erro");
                  }
                }}
              >
                Copiar
              </Button>
              <Button
                size="md"
                variant="contorno"
                onClick={() => {
                  if (navigator.share) void navigator.share({ title: "Convite para grupo da Bræts", url }).catch(() => {});
                  else void navigator.clipboard.writeText(url).then(() => toast("Link copiado"));
                }}
              >
                Compartilhar
              </Button>
            </div>
            <Button size="md" variant="fantasma" loading={busy} onClick={() => run({ p_reset: true }, "Link trocado. O antigo não vale mais.")}>
              Trocar o link
            </Button>
            <Button size="md" variant="fantasma" className="text-coral" onClick={() => setConfirmRevoke(true)}>
              Desativar o link
            </Button>
          </>
        ) : open ? (
          busy ? (
            <span className="flex justify-center py-4"><Spinner /></span>
          ) : (
            <Button loading={busy} onClick={() => run({ p_reset: true }, "Link criado")}>
              Criar link
            </Button>
          )
        ) : null}
      </Sheet>
      <Confirm
        open={confirmRevoke}
        title="Desativar o link?"
        message="Ninguém mais entra pelo link atual. Dá para criar outro depois."
        confirmLabel="Desativar"
        destructive
        loading={busy}
        onConfirm={() => run({ p_revoke: true }, "Link desativado")}
        onClose={() => setConfirmRevoke(false)}
      />
    </>
  );
}

type LogItem = { id: string; action: string; reason: string | null; details: { minutes?: number } | null; created_at: string; actor: string; target: string | null };

function ModerationLogSheet({ open, conversationId, onClose }: { open: boolean; conversationId: string; onClose: () => void }) {
  const [items, setItems] = useState<LogItem[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("moderation_log", { p_conv: conversationId })
      .then(({ data }) => alive && setItems((data ?? []) as LogItem[]));
    return () => {
      alive = false;
    };
  }, [open, conversationId]);
  return (
    <Sheet open={open} onClose={onClose} title="Registro de moderação">
      {items === null ? (
        <span className="flex justify-center py-4"><Spinner /></span>
      ) : !items.length ? (
        <p className="text-sm text-texto-3">Nenhuma ação de moderação ainda.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((l) => (
            <li key={l.id} className="rounded-xl bg-uva-clara px-3 py-2 text-sm">
              <strong>{l.actor}</strong> {ACTION_LABEL[l.action] ?? l.action.toLowerCase()} {l.target ? <strong>{l.target}</strong> : null}
              {l.action === "SILENCE" && l.details?.minutes ? ` por ${SILENCE_OPTIONS.find((o) => o.min === l.details?.minutes)?.label ?? `${l.details.minutes} min`}` : ""}
              {l.reason ? <span className="block text-texto-2">Motivo: {l.reason}</span> : null}
              <span className="block text-xs text-texto-3">{dateTime.format(new Date(l.created_at))}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** Integrante na lista: tocar abre as ações (perfil, mensagem e, para a administração, moderar). */
export function MemberRow({ u, meId, onOpen }: { u: GroupMember; meId: string; onOpen: (u: GroupMember) => void }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(u)} className="flex w-full items-center gap-3 border-b border-uva-clara py-2 text-left">
        <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={40} />
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="truncate">{u.id === meId ? `${u.nickname} (você)` : u.nickname}</strong>
          <span className="truncate text-xs text-texto-3">
            {u.silenced_until ? `🔇 silenciado(a) até ${hourMinute(u.silenced_until)}` : u.availability ? AVAILABILITY_LABEL[u.availability] : `@${u.username}`}
          </span>
        </span>
        {u.conv_role === "ADMIN" ? <span className="rounded-full bg-mar/20 px-2 py-0.5 text-xs font-bold text-mar">Admin</span> : null}
        <RoleBadge role={u.role} />
      </button>
    </li>
  );
}

export function MemberSheet({
  u,
  header,
  meId,
  onClose,
  onChanged,
}: {
  u: GroupMember | null;
  header: ConversationHeader;
  meId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [view, setView] = useState<"main" | "silence" | "remove">("main");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const close = () => {
    setView("main");
    setReason("");
    onClose();
  };
  if (!u) return <Sheet open={false} onClose={close} title="Integrante">{null}</Sheet>;
  const me = u.id === meId;
  const group = header.kind === "GROUP";
  const canModerate = header.is_admin && !me;
  const staffTarget = STAFF_ROLES.includes(u.role);
  const canSilence = canModerate && u.conv_role === "MEMBER" && !staffTarget;
  const canRemove = canModerate && group && (u.conv_role === "MEMBER" || header.is_owner);
  const canPromote = canModerate && group && u.conv_role === "MEMBER";
  const canDemote = group && u.conv_role === "ADMIN" && header.is_admin && (me || header.is_owner);

  const act = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await rpc(fn, { p_conv: header.id, p_user: u.id, ...args });
      toast(done);
      onChanged();
      close();
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setBusy(false);
    }
  };

  const item = (label: string, icon: string, fn: () => void, danger = false) => (
    <li key={label}>
      <button type="button" disabled={busy} onClick={fn} className={`flex min-h-12 w-full items-center gap-3 border-b border-uva-clara px-1 text-left disabled:opacity-60 ${danger ? "text-coral" : ""}`}>
        <span aria-hidden className="w-6 text-center">{icon}</span>
        {label}
      </button>
    </li>
  );

  return (
    <Sheet open={!!u} onClose={close} title={view === "silence" ? `Silenciar ${u.nickname} por…` : view === "remove" ? `Remover ${u.nickname}?` : u.nickname}>
      {view === "main" ? (
        <>
          <div className="flex items-center gap-3">
            <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={44} />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm text-texto-3">@{u.username}</span>
              {u.silenced_until ? <span className="text-sm text-sol">Silenciado(a) até {dateTime.format(new Date(u.silenced_until))}</span> : null}
            </span>
          </div>
          <ul className="flex flex-col">
            <li>
              <Link href={`/social/perfil/${u.username}`} className="flex min-h-12 items-center gap-3 border-b border-uva-clara px-1 text-texto no-underline">
                <span aria-hidden className="w-6 text-center">👤</span>Ver perfil
              </Link>
            </li>
            {!me ? (
              <li>
                <Link href={`/social/chat/${u.username}`} className="flex min-h-12 items-center gap-3 border-b border-uva-clara px-1 text-texto no-underline">
                  <span aria-hidden className="w-6 text-center">💬</span>Mandar mensagem
                </Link>
              </li>
            ) : null}
            {canPromote ? item("Tornar administrador(a)", "⭐", () => void act("set_group_admin", { p_admin: true }, `${u.nickname} agora é admin`)) : null}
            {canDemote ? item(me ? "Deixar de ser administrador(a)" : "Tirar de administrador(a)", "✩", () => void act("set_group_admin", { p_admin: false }, "Feito")) : null}
            {canSilence
              ? u.silenced_until
                ? item("Tirar o silêncio", "🔈", () => void act("silence_member", { p_minutes: 0, p_reason: null }, `${u.nickname} pode escrever de novo`))
                : item("Silenciar no grupo", "🔇", () => setView("silence"))
              : null}
            {canRemove ? item("Remover do grupo", "🚪", () => setView("remove"), true) : null}
          </ul>
          {canModerate && staffTarget && !canSilence && u.conv_role === "MEMBER" ? (
            <p className="text-xs text-texto-3">Pessoas da staff não podem ser silenciadas.</p>
          ) : null}
        </>
      ) : (
        <>
          <Field label="Motivo (opcional, fica no registro)">
            <input className={inputClass} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {view === "silence" ? (
            <ul className="flex flex-col">
              {SILENCE_OPTIONS.map((o) => item(o.label, "🔇", () => void act("silence_member", { p_minutes: o.min, p_reason: reason }, `${u.nickname} silenciado(a) por ${o.label}`)))}
            </ul>
          ) : (
            <>
              <p className="text-texto-2">{u.nickname} sai do grupo e não volta pelo link de convite (só se um administrador adicionar).</p>
              <Button variant="destrutivo" loading={busy} onClick={() => void act("remove_group_member", { p_reason: reason }, `${u.nickname} foi removido(a)`)}>
                Remover
              </Button>
            </>
          )}
          <Button variant="fantasma" onClick={() => setView("main")}>
            Voltar
          </Button>
        </>
      )}
    </Sheet>
  );
}

export function LeaveGroup({ conversationId, title }: { conversationId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Button variant="fantasma" className="text-coral" onClick={() => setOpen(true)}>
        🚪 Sair do grupo
      </Button>
      <Confirm
        open={open}
        title="Sair do grupo?"
        message={`Você deixa de receber as mensagens de "${title}". Para voltar, alguém precisa te adicionar ou mandar o link.`}
        confirmLabel="Sair"
        destructive
        loading={busy}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await rpc("leave_group", { p_conv: conversationId });
            toast("Você saiu do grupo");
            router.replace("/social/chat");
            router.refresh();
          } catch (e) {
            toast(errorMessage(e), "erro");
            setBusy(false);
          }
        }}
      />
    </>
  );
}

export function CategoryLabel({ header }: { header: ConversationHeader }) {
  if (header.kind !== "GROUP" || !header.category || header.category === "GERAL") return null;
  return <span className="rounded-full bg-uva-clara px-2.5 py-0.5 text-xs font-bold text-lilas">{GROUP_CATEGORY_LABEL[header.category]}</span>;
}
