"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice } from "@/components/ui";
import { BLACKJACK_TEAM_LIMIT } from "@/lib/event-modules";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { deleteAccount } from "./actions";
import { isMemberRole, ROLE_LABEL, type ModTier, type Role } from "@/lib/types";

export type AdminUser = {
  id: string;
  nickname: string;
  role: Role;
  groupId: string | null;
  modAccess: boolean;
  modTier: ModTier | null;
};

function useRpc() {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const run = async (fn: string, args: Record<string, unknown>, okMsg: string) => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc(fn, args);
    setLoading(false);
    if (error) {
      toast(errorMessage(error), "erro");
      return false;
    }
    toast(okMsg);
    router.refresh();
    return true;
  };
  return { run, loading };
}

/**
 * Aceitar da Lista de Espera (como Membro ou Aliado) ou tornar um Aliado membro.
 * Só o Líder e o Moderador SC (o banco confere).
 */
export function PromoteButton({ id, nickname, fromWaitlist }: { id: string; nickname: string; fromWaitlist: boolean }) {
  const { run, loading } = useRpc();
  const [open, setOpen] = useState(false);
  const go = async (fn: "promote_user" | "make_ally", msg: string) => {
    if (await run(fn, { p_user: id }, msg)) setOpen(false);
  };
  if (!fromWaitlist) {
    return (
      <>
        <Button size="md" onClick={() => setOpen(true)}>
          Membro
        </Button>
        <Confirm
          open={open}
          title={`Tornar ${nickname} membro da Família?`}
          message="A pessoa passa a ver Início, Mural e Eventos e entra no grupo Família Bræts do chat."
          confirmLabel="Tornar membro"
          loading={loading}
          onClose={() => setOpen(false)}
          onConfirm={() => void go("promote_user", `${nickname} agora é membro`)}
        />
      </>
    );
  }
  return (
    <>
      <Button size="md" onClick={() => setOpen(true)}>
        Aceitar
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Aceitar ${nickname}`}>
        <p className="text-sm text-texto-2">Escolha como a pessoa entra no app.</p>
        <Button loading={loading} onClick={() => void go("promote_user", `${nickname} agora é membro`)}>
          Como membro da Família
        </Button>
        <p className="-mt-1 text-xs text-texto-3">Acesso a tudo: Início, Mural, Eventos, Social e o grupo Família Bræts.</p>
        <Button variant="contorno" loading={loading} onClick={() => void go("make_ally", `${nickname} agora é Aliado`)}>
          Como Aliado
        </Button>
        <p className="-mt-1 text-xs text-texto-3">Só a Social (feed, perfis, stories, chat) e o grupo GERAL. Fora do grupo Família Bræts.</p>
      </Sheet>
    </>
  );
}

type Dialog = null | "role" | "demote" | "ally" | "deactivate" | "transfer" | "group" | "delete";

/** Menu ⋯ de cada pessoa. O que aparece depende de quem olha (RN15). */
export function MemberMenu({
  user,
  viewerIsLeader,
  viewerPowers,
  viewerIsAdmin = false,
  groups,
}: {
  user: AdminUser;
  viewerIsLeader: boolean;
  viewerPowers: boolean;
  viewerIsAdmin?: boolean;
  groups: { id: string; name: string; members?: number }[];
}) {
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const { run, loading } = useRpc();
  // Poderes de Líder: o Líder e o Moderador SC. Ninguém mexe no Líder nem num Moderador SC;
  // o acesso de Moderador SC não se dá nem se tira pelo app. Só o Líder passa a liderança.
  const canManage = viewerPowers && user.role !== "LEADER" && !user.modAccess;
  const isMember = isMemberRole(user.role);
  const isAlly = user.role === "ALLY";
  const open = (d: Dialog) => {
    setMenu(false);
    setDialog(d);
  };
  const close = () => setDialog(null);
  const done = async (fn: string, args: Record<string, unknown>, msg: string) => {
    if (await run(fn, args, msg)) close();
  };

  const [role, setRole] = useState<Role>(isMemberRole(user.role) && user.role !== "LEADER" ? user.role : "ACTIVE_MEMBER");
  const [group, setGroup] = useState(user.groupId ?? "");
  const [typed, setTyped] = useState("");
  const [myNewRole, setMyNewRole] = useState<Role>("ADMIN");

  const actions: { label: string; d: Dialog; danger?: boolean }[] = [];
  if (isMember) actions.push({ label: "Mudar equipe", d: "group" });
  if (viewerPowers && isMember) {
    if (canManage) actions.push({ label: "Mudar cargo", d: "role" });
    if (viewerIsLeader) actions.push({ label: "Passar a liderança", d: "transfer" });
    if (canManage) actions.push({ label: "Tornar Aliado", d: "ally" });
    if (canManage) actions.push({ label: "Mandar para a Lista de Espera", d: "demote", danger: true });
  }
  if (isAlly && canManage) actions.push({ label: "Mandar para a Lista de Espera", d: "demote", danger: true });
  if (canManage) actions.push({ label: "Desativar perfil", d: "deactivate", danger: true });
  // Excluir conta: Líder, Admins e Moderador SC. Ninguém exclui o Líder nem um Moderador SC;
  // Admin não exclui outro Admin.
  const canDelete =
    (viewerPowers || viewerIsAdmin) && user.role !== "LEADER" && !user.modAccess && (user.role !== "ADMIN" || viewerPowers);
  if (canDelete) actions.push({ label: "Excluir conta", d: "delete", danger: true });
  const toast = useToast();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  if (actions.length === 0) return null;

  return (
    <>
      <button
        type="button"
        aria-label={`Mais ações para ${user.nickname}`}
        onClick={() => setMenu(true)}
        className="flex size-11 shrink-0 items-center justify-center text-texto-2"
      >
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>

      <Sheet open={menu} onClose={() => setMenu(false)} title={user.nickname}>
        {actions.map((a) => (
          <Button key={a.label} variant={a.danger ? "destrutivo" : "fantasma"} onClick={() => open(a.d)}>
            {a.label}
          </Button>
        ))}
      </Sheet>

      <Sheet open={dialog === "group"} onClose={close} title={`Equipe de ${user.nickname}`}>
        <Field label="Equipe">
          <select value={group} onChange={(e) => setGroup(e.target.value)} className={inputClass}>
            <option value="">Sem equipe</option>
            {groups.map((g) => {
              const full = g.id !== user.groupId && (g.members ?? 0) >= BLACKJACK_TEAM_LIMIT;
              return (
                <option key={g.id} value={g.id} disabled={full}>
                  {g.name} ({g.members ?? 0}/{BLACKJACK_TEAM_LIMIT}){full ? " · completa" : ""}
                </option>
              );
            })}
          </select>
        </Field>
        <Button loading={loading} onClick={() => done("set_user_group", { p_user: user.id, p_group: group || null }, "Equipe salva")}>
          Salvar equipe
        </Button>
      </Sheet>

      <Sheet open={dialog === "role"} onClose={close} title={`Cargo de ${user.nickname}`}>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Cargo</legend>
          {(["ACTIVE_MEMBER", "MODERATOR", "ADMIN"] as Role[]).map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-3 rounded-xl bg-uva-clara px-3">
              <input type="radio" name="cargo" checked={role === r} onChange={() => setRole(r)} className="size-5 accent-roxo" />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </fieldset>
        <Button loading={loading} disabled={role === user.role} onClick={() => done("set_user_role", { p_user: user.id, p_role: role }, "Cargo alterado")}>
          Salvar cargo
        </Button>
      </Sheet>

      <Confirm
        open={dialog === "demote"}
        title={`Mandar ${user.nickname} para a Lista de Espera?`}
        message="A pessoa fica só com a tela de espera: perde a Social, o chat e os grupos até ser aceita de novo."
        confirmLabel="Mandar para a Lista de Espera"
        destructive
        loading={loading}
        onClose={close}
        onConfirm={() => done("demote_to_waitlist", { p_user: user.id }, `${user.nickname} voltou para a Lista de Espera`)}
      />

      <Confirm
        open={dialog === "ally"}
        title={`Tornar ${user.nickname} Aliado?`}
        message="A pessoa continua na Social e no grupo GERAL, mas sai do grupo Família Bræts, da equipe e perde Início, Mural e Eventos."
        confirmLabel="Tornar Aliado"
        loading={loading}
        onClose={close}
        onConfirm={() => done("make_ally", { p_user: user.id }, `${user.nickname} agora é Aliado`)}
      />

      <Confirm
        open={dialog === "deactivate"}
        title={`Desativar o perfil de ${user.nickname}?`}
        message="A pessoa some das listas e não consegue usar o app. Cargo, pontos e histórico ficam guardados."
        confirmLabel="Desativar perfil"
        destructive
        loading={loading}
        onClose={close}
        onConfirm={() => done("deactivate_user", { p_user: user.id }, "Perfil desativado")}
      />

      <Confirm
        open={dialog === "delete"}
        title={`Excluir a conta de ${user.nickname}?`}
        message="A pessoa sai do app de vez: não consegue mais entrar nem reativar. Depoimentos, presentes e mensagens ficam guardados."
        confirmLabel="Excluir conta"
        destructive
        loading={deleting}
        onClose={() => {
          close();
          setTyped("");
        }}
        onConfirm={async () => {
          if (typed.trim().toLowerCase() !== user.nickname.toLowerCase()) return;
          setDeleting(true);
          const r = await deleteAccount(user.id);
          setDeleting(false);
          if (r.error) return toast(r.error, "erro");
          toast("Conta excluída");
          setTyped("");
          close();
          router.refresh();
        }}
      >
        <Field label={`Digite ${user.nickname} para confirmar`}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} className={inputClass} autoComplete="off" />
        </Field>
      </Confirm>

      <Confirm
        open={dialog === "transfer"}
        title={`Passar a liderança para ${user.nickname}?`}
        message={`${user.nickname} vira Líder e você deixa de ser no mesmo instante. Só a nova pessoa Líder pode devolver.`}
        confirmLabel="Passar a liderança"
        destructive
        loading={loading}
        onClose={() => {
          close();
          setTyped("");
        }}
        onConfirm={() => {
          if (typed.trim().toLowerCase() !== user.nickname.toLowerCase()) return;
          void done("transfer_leadership", { p_user: user.id, p_my_new_role: myNewRole }, "Liderança passada");
        }}
      >
        <Field label="Seu novo cargo">
          <select value={myNewRole} onChange={(e) => setMyNewRole(e.target.value as Role)} className={inputClass}>
            {(["ADMIN", "MODERATOR", "ACTIVE_MEMBER"] as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`Digite ${user.nickname} para confirmar`}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} className={inputClass} autoComplete="off" />
        </Field>
        {typed && typed.trim().toLowerCase() !== user.nickname.toLowerCase() ? <Notice tone="warn">O nome não confere.</Notice> : null}
      </Confirm>
    </>
  );
}

/** Equipes de blackjack: criar, renomear e apagar (staff). */
export function GroupsEditor({ groups }: { groups: { id: string; name: string; members: number }[] }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string; members: number } | null>(null);
  const { run, loading } = useRpc();

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run("create_group", { p_name: name }, "Equipe criada")) setName("");
        }}
      >
        <label htmlFor="nova-equipe" className="sr-only">
          Nome da nova equipe
        </label>
        <input id="nova-equipe" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder="Nome da nova equipe" className={inputClass} />
        <Button type="submit" loading={loading && !editing && !removing} disabled={!name.trim()} className="shrink-0">
          Criar
        </Button>
      </form>

      {groups.length === 0 ? <p className="text-texto-2">Nenhuma equipe criada ainda.</p> : null}
      <ul className="flex flex-col">
        {groups.map((g) => (
          <li key={g.id} className="flex items-center gap-2 border-b border-uva-clara py-3">
            <span className="flex flex-1 flex-col">
              <strong>{g.name}</strong>
              <span className="text-sm text-texto-2">
                {g.members} de {BLACKJACK_TEAM_LIMIT} integrantes
                {g.members >= BLACKJACK_TEAM_LIMIT ? <span className={g.members > BLACKJACK_TEAM_LIMIT ? "font-bold text-coral" : "font-bold text-sol"}> · {g.members > BLACKJACK_TEAM_LIMIT ? "acima do limite" : "completa"}</span> : null}
              </span>
            </span>
            <Button variant="fantasma" size="md" onClick={() => setEditing({ id: g.id, name: g.name })}>
              Renomear
            </Button>
            <Button variant="link" size="md" className="text-coral" onClick={() => setRemoving(g)}>
              Apagar
            </Button>
          </li>
        ))}
      </ul>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Renomear equipe">
        <Field label="Nome">
          <input
            value={editing?.name ?? ""}
            maxLength={50}
            onChange={(e) => setEditing((x) => (x ? { ...x, name: e.target.value } : x))}
            className={inputClass}
          />
        </Field>
        <Button
          loading={loading}
          onClick={async () => {
            if (editing && (await run("rename_group", { p_group: editing.id, p_name: editing.name }, "Equipe renomeada"))) setEditing(null);
          }}
        >
          Salvar nome
        </Button>
      </Sheet>

      <Confirm
        open={removing !== null}
        title={`Apagar a equipe ${removing?.name ?? ""}?`}
        message={
          removing?.members
            ? `As ${removing.members} pessoas dessa equipe ficam sem equipe.`
            : "Ninguém está nessa equipe."
        }
        confirmLabel="Apagar equipe"
        destructive
        loading={loading}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing && (await run("delete_group", { p_group: removing.id }, "Equipe apagada"))) setRemoving(null);
        }}
      />
    </div>
  );
}
