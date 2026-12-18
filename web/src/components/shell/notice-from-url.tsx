"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useToast } from "@/components/overlay";

const NOTICES: Record<string, string> = {
  area: "Essa área ainda não está liberada para você.",
  moderacao: "Essa área não está liberada para você.",
  senha: "Senha trocada.",
};

/** Mostra avisos vindos de redirecionamentos (?aviso=…) e limpa o endereço. */
export function NoticeFromUrl() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const aviso = params.get("aviso");
  const bemvindo = params.get("bemvindo");

  useEffect(() => {
    const msg = aviso ? NOTICES[aviso] : bemvindo ? "Pronto! Você entrou na Lista de Espera. A parte social já está liberada." : null;
    if (!msg) return;
    toast(msg, aviso && aviso !== "senha" ? "erro" : "ok");
    router.replace(pathname, { scroll: false });
  }, [aviso, bemvindo, pathname, router, toast]);

  return null;
}
