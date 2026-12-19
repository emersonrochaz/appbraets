"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordChecklist, PasswordInput } from "@/app/(auth)/forms";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, Notice } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  AUDIENCE_LABEL,
  NOTIFICATION_LABEL,
  VISIBILITY_LABEL,
  type Audience,
  type NotificationType,
  type PostVisibility,
  type Role,
} from "@/lib/types";
import { changeEmail, changePassword } from "./actions";

export function NameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        const { error } = await supabaseBrowser().rpc("set_my_name", { p_name: name });
        setLoading(false);
        if (error) return toast(errorMessage(error), "erro");
        toast("Nome salvo");
        router.refresh();
      }}
    >
      <Field label="Nome completo">
        <input value={name} maxLength={100} required onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="name" />
      </Field>
      <Button type="submit" size="md" variant="fantasma" loading={loading} disabled={name.trim() === current.trim()} className="self-start">
        Salvar nome
      </Button>
    </form>
  );
}

export function EmailForm({ current }: { current: string }) {
  const [state, setState] = useState<{ error?: string; ok?: string }>({});
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        setLoading(true);
        const r = await changeEmail(String(f.get("password") ?? ""), String(f.get("email") ?? ""));
        setLoading(false);
        setState(r);
        if (r.ok) {
          form.reset();
          router.refresh();
        }
      }}
    >
      <p className="text-sm text-texto-2">
        E-mail atual: <strong className="text-texto">{current}</strong>
      </p>
      <Field label="Novo e-mail">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      <Field label="Senha atual (para confirmar que é você)">
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      {state.ok ? <Notice>{state.ok}</Notice> : null}
      <Button type="submit" size="md" variant="fantasma" loading={loading} className="self-start">
        Trocar e-mail
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const [state, setState] = useState<{ error?: string; ok?: string }>({});
  const [loading, setLoading] = useState(false);
  const [pwd, setPwd] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        setLoading(true);
        const r = await changePassword(String(f.get("current") ?? ""), String(f.get("password") ?? ""), String(f.get("confirm") ?? ""));
        setLoading(false);
        setState(r);
        if (r.ok) {
          form.reset();
          setPwd("");
        }
      }}
    >
      <Field label="Senha atual">
        <PasswordInput name="current" autoComplete="current-password" />
      </Field>
      <Field label="Senha nova">
        <PasswordInput name="password" autoComplete="new-password" onChange={setPwd} />
      </Field>
      <PasswordChecklist value={pwd} />
      <Field label="Repita a senha nova">
        <PasswordInput name="confirm" autoComplete="new-password" />
      </Field>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      {state.ok ? <Notice>{state.ok}</Notice> : null}
      <Button type="submit" size="md" variant="fantasma" loading={loading} className="self-start">
        Trocar senha
      </Button>
    </form>
  );
}

type Privacy = {
  profile_audience: Audience;
  friends_list_visibility: PostVisibility;
  status_visibility: PostVisibility;
  messages_from: Audience;
  allow_gifts: boolean;
  allow_testimonials: boolean;
  show_online: boolean;
  show_birthday: boolean;
};

/** Privacidade (seção 4 do PDF): cada mudança salva na hora. */
export function PrivacyForm({ initial }: { initial: Privacy }) {
  const [v, setV] = useState(initial);
  const toast = useToast();
  const router = useRouter();
  const save = async (next: Privacy) => {
    const prev = v;
    setV(next);
    const { error } = await supabaseBrowser().rpc("set_privacy_settings", {
      p_profile_audience: next.profile_audience,
      p_friends_list: next.friends_list_visibility,
      p_status: next.status_visibility,
      p_messages_from: next.messages_from,
      p_allow_gifts: next.allow_gifts,
      p_allow_testimonials: next.allow_testimonials,
      p_show_online: next.show_online,
      p_show_birthday: next.show_birthday,
    });
    if (error) {
      setV(prev);
      return toast(errorMessage(error), "erro");
    }
    toast("Privacidade salva");
    router.refresh();
  };
  const audiences: Audience[] = ["MEMBERS", "FRIENDS"];
  const visibilities: PostVisibility[] = ["ALL", "FRIENDS", "ME"];
  return (
    <div className="flex flex-col gap-3">
      <Choice
        label="Quem vê meu perfil completo"
        hint="Quem não pode ver enxerga só foto, nome e cargo."
        value={v.profile_audience}
        options={audiences.map((a) => ({ value: a, label: AUDIENCE_LABEL[a] }))}
        onChange={(x) => save({ ...v, profile_audience: x as Audience })}
      />
      <Choice
        label="Quem vê minha lista de amigos"
        value={v.friends_list_visibility}
        options={visibilities.map((a) => ({ value: a, label: VISIBILITY_LABEL[a] }))}
        onChange={(x) => save({ ...v, friends_list_visibility: x as PostVisibility })}
      />
      <Choice
        label="Quem vê meu status"
        value={v.status_visibility}
        options={visibilities.map((a) => ({ value: a, label: VISIBILITY_LABEL[a] }))}
        onChange={(x) => save({ ...v, status_visibility: x as PostVisibility })}
      />
      <Choice
        label="Quem pode me mandar mensagem"
        value={v.messages_from}
        options={audiences.map((a) => ({ value: a, label: AUDIENCE_LABEL[a] }))}
        onChange={(x) => save({ ...v, messages_from: x as Audience })}
      />
      <Toggle label="Receber presentes" checked={v.allow_gifts} onChange={(c) => save({ ...v, allow_gifts: c })} />
      <Toggle label="Receber depoimentos" checked={v.allow_testimonials} onChange={(c) => save({ ...v, allow_testimonials: c })} />
      <Toggle label="Mostrar quando estou online" checked={v.show_online} onChange={(c) => save({ ...v, show_online: c })} />
      <Toggle label="Mostrar meu aniversário" checked={v.show_birthday} onChange={(c) => save({ ...v, show_birthday: c })} />
      <p className="text-sm text-texto-3">Quem vê cada publicação e cada story você escolhe na hora de postar.</p>
    </div>
  );
}

/** Confirmação de leitura do chat (Chat 2.0 RF-08): desligada, ninguém vê que você leu e você não vê a dos outros. */
export function ReadReceiptsToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const toast = useToast();
  const change = async (c: boolean) => {
    setOn(c);
    const { error } = await supabaseBrowser().rpc("set_read_receipts", { p_on: c });
    if (error) {
      setOn(!c);
      return toast(errorMessage(error), "erro");
    }
    toast(c ? "Confirmação de leitura ligada" : "Confirmação de leitura desligada");
  };
  return (
    <div className="flex flex-col gap-1">
      <Toggle label="Confirmação de leitura no chat" checked={on} onChange={change} />
      <p className="text-sm text-texto-3">Desligada, ninguém vê os ✓✓ azuis das mensagens que você leu, e você também não vê os dos outros.</p>
    </div>
  );
}

function Choice({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Notificações: desligar um tipo para de criar notificações dele. */
export function NotificationPrefs({ muted }: { muted: NotificationType[] }) {
  const [list, setList] = useState(muted);
  const toast = useToast();
  const types = Object.keys(NOTIFICATION_LABEL) as (keyof typeof NOTIFICATION_LABEL)[];
  const toggle = async (t: NotificationType, on: boolean) => {
    const prev = list;
    const next = on ? list.filter((x) => x !== t) : [...list, t];
    setList(next);
    const { error } = await supabaseBrowser().rpc("set_muted_notifications", { p_types: next });
    if (error) {
      setList(prev);
      return toast(errorMessage(error), "erro");
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {types.map((t) => (
        <Toggle key={t} label={NOTIFICATION_LABEL[t]} checked={!list.includes(t)} onChange={(c) => toggle(t, c)} />
      ))}
      <p className="text-sm text-texto-3">As visitas ao perfil não viram notificação: aparecem só como a bolinha no contador de Visitas.</p>
    </div>
  );
}

type Blocked = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role };

export function BlockedList({ initial }: { initial: Blocked[] }) {
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  if (!list.length) return <p className="text-texto-2">Você não bloqueou ninguém.</p>;
  const unblock = async (b: Blocked) => {
    setBusy(b.id);
    const { error } = await supabaseBrowser().rpc("unblock_user", { p_user: b.id });
    setBusy(null);
    if (error) return toast(errorMessage(error), "erro");
    setList((l) => l.filter((x) => x.id !== b.id));
    toast(`${b.nickname} foi desbloqueado(a)`);
    router.refresh();
  };
  return (
    <ul className="flex flex-col">
      {list.map((b) => (
        <li key={b.id} className="flex items-center gap-3 border-b border-uva-clara py-2.5 last:border-0">
          <Avatar name={b.nickname} url={b.avatar_url} role={b.role} size={40} />
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate">{b.nickname}</strong>
            <span className="truncate text-xs text-texto-3">@{b.username}</span>
          </span>
          <Button variant="contorno" size="md" loading={busy === b.id} onClick={() => unblock(b)}>
            Desbloquear
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-uva-clara px-3">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-roxo" />
    </label>
  );
}
