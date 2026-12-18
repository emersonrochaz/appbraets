"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { buttonClass, Field, inputClass, Notice } from "@/components/ui";
import { PASSWORD_RULES } from "@/lib/password";
import { requestReset, resetPassword, signIn, signUp, type FormState } from "./actions";

function Submit({ pending, children, variant = "primario" }: { pending: boolean; children: string; variant?: "primario" | "destaque" }) {
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass(variant)}>
      {pending ? "Aguarde…" : children}
    </button>
  );
}

export function PasswordInput({ name, autoComplete, onChange }: { name: string; autoComplete: string; onChange?: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative flex">
      <input
        name={name}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        required
        className={inputClass + " pr-12"}
        onChange={(e) => onChange?.(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Esconder senha" : "Mostrar senha"}
        className="absolute right-1 top-1 flex size-10 items-center justify-center text-texto-2"
      >
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {show ? null : <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}

export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="flex flex-col gap-1 text-sm" aria-live="polite">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(value);
        return (
          <li key={r.id} className={ok ? "text-mar" : "text-texto-3"}>
            {ok ? "✓" : "○"} {r.label}
          </li>
        );
      })}
    </ul>
  );
}

export function SignInForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="E-mail ou nome de usuário">
        <input name="identifier" autoComplete="username" required className={inputClass} defaultValue={state?.values?.identifier} />
      </Field>
      <Field label="Senha">
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
      <Link href="/esqueci-senha" className="self-end text-sm">
        Esqueci minha senha
      </Link>
      {state?.error ? <Notice tone="error">{state.error}</Notice> : null}
      <Submit pending={pending}>Entrar</Submit>
    </form>
  );
}

export function SignUpForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, null);
  const [password, setPassword] = useState("");
  const fe = state?.fieldErrors ?? {};
  const input = (name: string, props: React.ComponentProps<"input"> = {}) => (
    <input name={name} required aria-invalid={Boolean(fe[name])} className={inputClass} defaultValue={state?.values?.[name]} {...props} />
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">Você</h2>
      <Field label="Nome" error={fe.name}>{input("name", { autoComplete: "name" })}</Field>
      <Field label="Data de nascimento" error={fe.birth_date} hint="Na lista de aniversários aparecem só o dia e o mês.">
        {input("birth_date", { type: "date" })}
      </Field>
      <Field label="Nome de usuário" error={fe.username} hint="Letras, números, ponto ou sublinhado.">
        {input("username", { autoComplete: "username", autoCapitalize: "none" })}
      </Field>
      <Field label="E-mail" error={fe.email}>{input("email", { type: "email", autoComplete: "email" })}</Field>
      <Field label="Senha" error={fe.password}>
        <PasswordInput name="password" autoComplete="new-password" onChange={setPassword} />
      </Field>
      <PasswordChecklist value={password} />

      <h2 className="mt-2 text-lg font-bold">No jogo</h2>
      <Field label="Nickname" error={fe.nickname}>{input("nickname")}</Field>
      <Field label="TAG" error={fe.game_tag} hint="A TAG que aparece no seu perfil do jogo.">
        {input("game_tag", { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false })}
      </Field>

      {state?.error ? <Notice tone="error">{state.error}</Notice> : null}
      <Submit pending={pending}>Criar conta</Submit>
      <p className="text-sm text-texto-3">Quem chega entra na Lista de Espera até o Líder liberar.</p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestReset, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="E-mail">
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      {state?.error ? <Notice tone="error">{state.error}</Notice> : null}
      {state?.ok ? <Notice>{state.ok}</Notice> : null}
      <Submit pending={pending}>Enviar link</Submit>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(resetPassword, null);
  const [password, setPassword] = useState("");
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Nome de usuário">
        <input name="username" autoComplete="username" required className={inputClass} />
      </Field>
      <Field label="E-mail">
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      <Field label="Senha nova">
        <PasswordInput name="password" autoComplete="new-password" onChange={setPassword} />
      </Field>
      <PasswordChecklist value={password} />
      <Field label="Repita a senha nova">
        <PasswordInput name="confirm" autoComplete="new-password" />
      </Field>
      {state?.error ? <Notice tone="error">{state.error}</Notice> : null}
      <Submit pending={pending}>Trocar senha</Submit>
    </form>
  );
}
