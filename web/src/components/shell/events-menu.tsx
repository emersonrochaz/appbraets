"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { EVENT_MODULES, ICON_EVENTS } from "@/lib/event-modules";

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;
const MENU_WIDTH = 264;

export type EventsMenuState = ReturnType<typeof useEventsLongPress>;

/**
 * Botão Eventos da barra inferior (Eventos 2.0): toque simples segue o link (Central de
 * Eventos); segurar 500 ms abre só o menu flutuante, sem disparar o toque. O menu fecha ao
 * escolher, tocar fora, apertar Voltar/Esc ou mudar de tela. Teclado e leitor de tela: a tecla
 * de menu de contexto (Shift+F10) também abre; a Central dá o mesmo acesso com toque simples.
 */
export function useEventsLongPress() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(8);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const swallowClick = useRef(false);
  const pushed = useRef(false);
  const goAfterBack = useRef<string | null>(null);

  // Mudou de tela com o menu aberto: fecha.
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    if (open) setOpen(false);
  }

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const isOpen = useRef(false);
  useEffect(() => {
    if (!open) isOpen.current = false;
  }, [open]);

  const openMenu = useCallback((el: HTMLElement | null) => {
    if (isOpen.current) return;
    isOpen.current = true;
    const r = el?.getBoundingClientRect();
    const vw = window.innerWidth;
    const x = r ? r.left + r.width / 2 : vw / 2;
    setLeft(Math.max(8, Math.min(vw - MENU_WIDTH - 8, x - MENU_WIDTH / 2)));
    navigator.vibrate?.(12);
    // Uma entrada no histórico para o Voltar do celular fechar o menu, não sair da tela.
    try {
      window.history.pushState(window.history.state, "", window.location.href);
      pushed.current = true;
    } catch {
      pushed.current = false;
    }
    setOpen(true);
  }, []);

  const close = useCallback(
    (go?: string) => {
      if (pushed.current) {
        goAfterBack.current = go ?? null;
        window.history.back(); // o popstate abaixo fecha e, se for o caso, navega
        return;
      }
      setOpen(false);
      if (go) router.push(go);
    },
    [router],
  );

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      pushed.current = false;
      setOpen(false);
      const go = goAfterBack.current;
      goAfterBack.current = null;
      if (go) setTimeout(() => router.push(go), 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, router]);

  useEffect(() => clearTimer, []);

  const bind = {
    onPointerDown: (e: React.PointerEvent<HTMLAnchorElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      swallowClick.current = false;
      press.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      const el = e.currentTarget;
      timer.current = setTimeout(() => {
        timer.current = null;
        swallowClick.current = true;
        openMenu(el);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent<HTMLAnchorElement>) => {
      const p = press.current;
      if (p && (Math.abs(e.clientX - p.x) > MOVE_TOLERANCE || Math.abs(e.clientY - p.y) > MOVE_TOLERANCE)) clearTimer();
    },
    onPointerUp: () => {
      clearTimer();
      press.current = null;
    },
    onPointerCancel: () => {
      clearTimer();
      press.current = null;
    },
    // Toque depois de segurar: não abre a Central junto com o menu.
    onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (swallowClick.current) {
        e.preventDefault();
        swallowClick.current = false;
      }
    },
    // Android: segurar um link abre o menu do navegador; aqui abre o nosso. Teclado: Shift+F10.
    onContextMenu: (e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      clearTimer();
      if (press.current) swallowClick.current = true;
      openMenu(e.currentTarget);
    },
    onDragStart: (e: React.DragEvent<HTMLAnchorElement>) => e.preventDefault(),
    "aria-haspopup": "menu" as const,
    "aria-expanded": open,
    "aria-description": "Toque para a Central de Eventos. Segure para atalhos.",
  };

  return { open, left, close, bind };
}

/** Menu flutuante acima do botão Eventos. */
export function EventsMenu({ state }: { state: EventsMenuState }) {
  const first = useRef<HTMLAnchorElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.open) first.current?.focus();
  }, [state.open]);
  if (!state.open) return null;

  const items = [...EVENT_MODULES.map((m) => ({ href: m.href, title: m.title, subtitle: m.subtitle, icon: m.icon })), { href: "/eventos", title: "Central de Eventos", subtitle: "Todos os eventos", icon: ICON_EVENTS }];

  const move = (dir: number) => {
    const els = [...(list.current?.querySelectorAll<HTMLAnchorElement>("[role=menuitem]") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLAnchorElement);
    els[(i + dir + els.length) % els.length]?.focus();
  };

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-40 bg-noite/50" onPointerDown={() => state.close()} />
      <div
        ref={list}
        role="menu"
        aria-label="Eventos"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            move(1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            move(-1);
          }
        }}
        className="fixed z-50 flex flex-col gap-1 rounded-2xl border border-borda bg-uva p-2 shadow-2xl"
        style={{ width: MENU_WIDTH, left: state.left, bottom: "calc(4.75rem + env(safe-area-inset-bottom))" }}
      >
        {items.map((it, i) => (
          <a
            key={it.href}
            ref={i === 0 ? first : undefined}
            role="menuitem"
            href={it.href}
            onClick={(e) => {
              e.preventDefault();
              state.close(it.href);
            }}
            className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-texto no-underline outline-none hover:bg-uva-clara focus-visible:bg-uva-clara"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-roxo text-white">{it.icon}</span>
            <span className="flex min-w-0 flex-col">
              <strong className="text-sm">{it.title}</strong>
              <span className="truncate text-xs text-texto-2">{it.subtitle}</span>
            </span>
          </a>
        ))}
      </div>
    </>
  );
}
