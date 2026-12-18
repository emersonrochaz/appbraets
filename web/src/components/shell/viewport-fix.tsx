"use client";
import { useEffect } from "react";

/**
 * No iPhone, com o app aberto pela tela de início, o Safari às vezes calcula a altura da
 * tela errado no primeiro carregamento e a barra de navegação fica "flutuando" acima da
 * borda. Qualquer rolagem ou redimensionamento corrige o cálculo; aqui fazemos isso
 * sozinhos ao abrir o app e sempre que ele volta do segundo plano.
 */
export function ViewportFix() {
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;

    const nudge = () => {
      requestAnimationFrame(() => {
        const y = window.scrollY;
        window.scrollTo(0, y + 1);
        requestAnimationFrame(() => window.scrollTo(0, y));
      });
    };

    nudge();
    const t = setTimeout(nudge, 300);
    const onVisible = () => document.visibilityState === "visible" && nudge();
    window.addEventListener("pageshow", nudge);
    window.addEventListener("orientationchange", nudge);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pageshow", nudge);
      window.removeEventListener("orientationchange", nudge);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
