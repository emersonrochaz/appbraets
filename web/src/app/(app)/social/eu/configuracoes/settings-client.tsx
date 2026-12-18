"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordChecklist, PasswordInput } from "@/app/(auth)/forms";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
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

export function PrivacyForm({ showOnline, showBirthday }: { showOnline: boolean; showBirthday: boolean }) {
  const [v, setV] = useState({ showOnline, showBirthday });
  const toast = useToast();
  const router = useRouter();
  const save = async (next: typeof v) => {
    const prev = v;
    setV(next);
    const { error } = await supabaseBrowser().rpc("set_privacy", { p_show_online: next.showOnline, p_show_birthday: next.showBirthday });
    if (error) {
      setV(prev);
      return toast(errorMessage(error), "erro");
    }
    toast("Privacidade salva");
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <Toggle label="Mostrar quando estou online" checked={v.showOnline} onChange={(c) => save({ ...v, showOnline: c })} />
      <Toggle label="Mostrar meu aniversário" checked={v.showBirthday} onChange={(c) => save({ ...v, showBirthday: c })} />
    </div>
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
