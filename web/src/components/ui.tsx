import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { initials } from "@/lib/format";
import { ROLE_COLOR, ROLE_LABEL, type Role } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primario" | "destaque" | "contorno" | "link" | "destrutivo" | "fantasma";

const VARIANT: Record<Variant, string> = {
  primario: "bg-roxo text-white",
  destaque: "bg-sol text-tinta",
  contorno: "border-[1.5px] border-lilas text-lilas bg-transparent",
  link: "text-lilas bg-transparent underline-offset-4 hover:underline px-0",
  destrutivo: "bg-coral-escuro text-white",
  fantasma: "bg-uva-clara text-texto",
};

export function buttonClass(variant: Variant = "primario", size: "lg" | "md" = "lg", extra?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-2xl font-bold transition disabled:cursor-not-allowed disabled:opacity-50",
    size === "lg" ? "h-[52px] px-5 text-base" : "h-11 px-4 text-sm",
    VARIANT[variant],
    extra,
  );
}

export function Button({
  variant = "primario",
  size = "lg",
  loading,
  className,
  children,
  disabled,
  ...rest
}: ComponentProps<"button"> & { variant?: Variant; size?: "lg" | "md"; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-texto-2">{label}</span>
      {children}
      {error ? <span className="text-sm text-coral">{error}</span> : hint ? <span className="text-sm text-texto-3">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "h-12 w-full rounded-xl border border-borda bg-uva-clara px-3.5 text-base text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none aria-[invalid=true]:border-coral";

export const textareaClass =
  "min-h-24 w-full rounded-xl border border-borda bg-uva-clara px-3.5 py-3 text-base text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none";

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx("rounded-3xl bg-uva p-5", className)}>{children}</section>;
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="font-display text-[32px] leading-tight">{children}</h1>
      {aside}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-lg font-bold">{children}</h2>;
}

export function RoleBadge({ role }: { role: Role }) {
  const color = ROLE_COLOR[role];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-bold"
      style={{ color, background: `${color}29` }}
    >
      {role === "LEADER" ? <CrownIcon /> : null}
      {ROLE_LABEL[role]}
    </span>
  );
}

/** Moderador do servidor oficial do Sunday City (acesso à Moderação Servidor). Separado do cargo na Família Braets. */
export function ScBadge({ tier }: { tier?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-mar/15 px-2.5 py-0.5 text-[13px] font-bold text-mar">
      🛡 Moderador SC{tier ? ` · ${tier}` : ""}
    </span>
  );
}

export function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-bold" style={{ color, background: `${color}29` }}>
      {children}
    </span>
  );
}

export function Avatar({
  name,
  url,
  role,
  size = 40,
}: {
  name: string;
  url?: string | null;
  role?: Role;
  size?: 32 | 40 | 44 | 88;
}) {
  const ring = role ? ROLE_COLOR[role] : "#43306E";
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-uva-clara font-bold"
      style={{ width: size, height: size, border: `${size >= 88 ? 3 : 2}px solid ${ring}`, fontSize: size * 0.33 }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`Foto de ${name}`} className="size-full object-cover" />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
    </span>
  );
}

export function PillTabs({ items, label }: { items: { href: string; label: string; active: boolean; badge?: number }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-1 rounded-full bg-uva p-1">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className={cx(
            "flex h-10 flex-1 items-center justify-center rounded-full px-2 text-sm font-bold no-underline",
            it.active ? "bg-roxo text-white" : "text-texto-2",
          )}
        >
          {it.label}
          {it.badge ? (
            <span aria-label={`${it.badge} não lidas`} className="ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-mar px-1 text-[11px] text-mar-tinta">
              {it.badge > 99 ? "99+" : it.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl bg-uva p-5 text-texto-2">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function DateBlock({ top, day }: { top: string; day: string }) {
  return (
    <span className="flex size-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-uva">
      <span className="text-xs text-texto-2">{top}</span>
      <span className="font-display text-[22px] leading-none">{day}</span>
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  const tones = {
    info: "bg-uva-clara text-texto-2",
    warn: "bg-sol/15 text-sol",
    error: "bg-coral/15 text-coral",
  };
  return <p className={cx("rounded-xl px-3 py-2 text-sm", tones[tone])}>{children}</p>;
}

export function CrownIcon() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export { cx };
