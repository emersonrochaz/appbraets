"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";

/** Folha inferior (DESIGN.md §5). */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[calc(90dvh-env(safe-area-inset-top))] w-full max-w-[480px] overflow-y-auto rounded-t-[28px] bg-uva p-0 text-texto shadow-[0_-6px_28px_rgba(0,0,0,.5)] backdrop:bg-[rgba(10,5,24,.62)]"
    >
      <div className="flex flex-col gap-3 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-2.5">
        <span aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-borda" />
        <h2 className="font-display text-[22px] leading-tight">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** Diálogo de confirmação: título é a pergunta, frase com a consequência, botão com o mesmo verbo. */
export function Confirm({
  open,
  title,
  message,
  confirmLabel,
  destructive,
  loading,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="text-texto-2">{message}</p>
      {children}
      <div className="mt-2 flex flex-col gap-2">
        <Button variant={destructive ? "destrutivo" : "primario"} loading={loading} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="fantasma" onClick={onClose}>
          Voltar
        </Button>
      </div>
    </Sheet>
  );
}

type ToastCtx = (msg: string, tone?: "ok" | "erro") => void;
const ToastContext = createContext<ToastCtx>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "erro"; id: number } | null>(null);
  const show = useCallback<ToastCtx>((msg, tone = "ok") => setToast({ msg, tone, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === "erro" ? 5000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
        {toast ? (
          <p
            key={toast.id}
            className={`max-w-[440px] rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg ${
              toast.tone === "erro" ? "bg-coral-escuro text-white" : "bg-uva-clara text-texto"
            }`}
          >
            {toast.msg}
          </p>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/** Mensagem de erro do banco (as funções já devolvem frases prontas em português). */
export function errorMessage(e: unknown) {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") {
    const m = e.message;
    if (/JWT|session|Auth/i.test(m)) return "Sua sessão expirou. Entre de novo.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão. Tente de novo em instantes.";
    return m;
  }
  return "Algo deu errado. Tente de novo.";
}
