import { createElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type HTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Copy } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/i18n/es";
import { toast } from "@/lib/toast";
import { errorMessage } from "@/lib/errors";

/**
 * Menú contextual compartido por toda la app: clic derecho (o la tecla de menú) en el escritorio y pulsación larga en
 * Android. Cada lista da sus acciones con `useContextMenu` y lo pinta `<ContextMenuHost />`, que está una sola vez en
 * el Layout: solo hay un menú abierto a la vez.
 */

export type MenuAction = {
  label: string;
  icon?: ComponentType<{ className?: string }>;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
};
/** `"-"` = separador; `false`/`null`/`undefined` se ignoran, para escribir `cond && {...}`. */
export type MenuEntry = MenuAction | "-" | false | null | undefined;

type OpenMenu = { x: number; y: number; title?: string; items: ("-" | MenuAction)[]; touch: boolean };

let current: OpenMenu | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Quita entradas vacías y separadores sobrantes (al principio, al final o repetidos). */
export function cleanEntries(entries: MenuEntry[]): ("-" | MenuAction)[] {
  const out: ("-" | MenuAction)[] = [];
  for (const e of entries) {
    if (!e) continue;
    if (e === "-" && (out.length === 0 || out[out.length - 1] === "-")) continue;
    out.push(e);
  }
  while (out[out.length - 1] === "-") out.pop();
  return out;
}

export function openContextMenu(menu: { x: number; y: number; title?: string; entries: MenuEntry[]; touch?: boolean }) {
  const items = cleanEntries(menu.entries);
  if (!items.some((i) => i !== "-")) return false;
  current = { x: menu.x, y: menu.y, title: menu.title, items, touch: !!menu.touch };
  emit();
  return true;
}

export function closeContextMenu() {
  if (!current) return;
  current = null;
  emit();
}

/** Entrada «Copiar …» que pone un texto en el portapapeles. */
export function copyEntry(label: string, text: string | null | undefined): MenuEntry {
  if (!text) return null;
  return {
    label,
    icon: Copy,
    onSelect: () =>
      navigator.clipboard.writeText(text).then(
        () => toast.success(t.menu.copied),
        (e) => toast.error(errorMessage(e)),
      ),
  };
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const LONG_PRESS_MS = 500;
const COARSE = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
const MOVE_TOLERANCE = 10;

/** Desde una pulsación larga, el clic que llega al soltar no debe abrir la ficha ni pulsar un botón de la fila. */
function swallowNextClick() {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  // Si el navegador no manda ese clic, que no se coma el siguiente de verdad.
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 700);
}

/** Elementos con su propio menú o su propia interacción: ahí no se abre el nuestro. */
const NATIVE = "input, textarea, select, [contenteditable=''], [contenteditable='true']";

/**
 * Props para el elemento de la fila/tarjeta: `<tr {...useContextMenu(() => [...], titulo)}>`. Las entradas se calculan al
 * abrir el menú, así que pueden usar el estado más reciente.
 */
export function useContextMenu(entries: () => MenuEntry[], title?: string | (() => string | undefined)) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const lastTouchOpen = useRef(0);
  const latest = useRef({ entries, title });
  latest.current = { entries, title };

  const open = (x: number, y: number, touch: boolean) => {
    const tt = latest.current.title;
    return openContextMenu({ x, y, touch, entries: latest.current.entries(), title: typeof tt === "function" ? tt() : tt });
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  useEffect(() => cancel, []);

  return {
    "data-context-menu": "",
    // En pantallas táctiles, la pulsación larga no debe seleccionar texto ni sacar el menú del sistema.
    style: COARSE ? ({ WebkitTouchCallout: "none", userSelect: "none" } as React.CSSProperties) : undefined,
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.target as Element).closest?.(NATIVE)) return;
      // Android puede mandar también `contextmenu` tras la pulsación larga: ese ya está abierto.
      if (Date.now() - lastTouchOpen.current < 1000) {
        e.preventDefault();
        return;
      }
      let { clientX: x, clientY: y } = e;
      // Con la tecla de menú (o Mayús+F10) no hay ratón: se abre junto al elemento.
      if (x === 0 && y === 0) {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        x = r.left + 16;
        y = r.top + Math.min(r.height, 24);
      }
      // Sin acciones, se deja el menú del sistema (o el de un contenedor).
      if (!open(x, y, false)) return;
      e.preventDefault();
      e.stopPropagation();
    },
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1 || (e.target as Element).closest?.(NATIVE)) return cancel();
      const tch = e.touches[0];
      start.current = { x: tch.clientX, y: tch.clientY };
      e.stopPropagation(); // una fila dentro de otra con menú: manda la de dentro
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const p = start.current;
        cancel();
        if (!p || !open(p.x, p.y, true)) return;
        lastTouchOpen.current = Date.now();
        swallowNextClick();
        navigator.vibrate?.(15);
      }, LONG_PRESS_MS);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const p = start.current;
      const tch = e.touches[0];
      if (p && tch && Math.hypot(tch.clientX - p.x, tch.clientY - p.y) > MOVE_TOLERANCE) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
  };
}

/**
 * Envoltorio para listas que pintan filas en un `map` (sin componente propio donde llamar al hook):
 * `<ContextMenuArea as="li" entries={() => [...]}>…</ContextMenuArea>`.
 */
export function ContextMenuArea({
  as = "div",
  entries,
  title,
  style,
  ...rest
}: { as?: "div" | "li" | "tr" | "section"; entries: () => MenuEntry[]; title?: string } & HTMLAttributes<HTMLElement>) {
  const ctx = useContextMenu(entries, title);
  return createElement(as, { ...rest, ...ctx, style: { ...style, ...ctx.style } });
}

/** El menú abierto. Va una vez en el Layout. */
export function ContextMenuHost() {
  const menu = useSyncExternalStore(subscribe, () => current, () => null);
  if (!menu) return null;
  return createPortal(<Menu menu={menu} />, document.body);
}

function Menu({ menu }: { menu: OpenMenu }) {
  const ref = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const sheet = menu.touch && window.innerWidth < 768;

  // Que no se salga de la ventana: se coloca hacia arriba o a la izquierda si no cabe.
  useLayoutEffect(() => {
    if (sheet) return;
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const m = 8;
    let left = menu.x;
    let top = menu.y;
    if (left + width > window.innerWidth - m) left = Math.max(m, menu.x - width);
    if (top + height > window.innerHeight - m) top = Math.max(m, window.innerHeight - height - m);
    setPos({ left, top });
  }, [menu, sheet]);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)");
    if (!sheet) first?.focus({ preventScroll: true });
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) closeContextMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeContextMenu();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? [])];
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[next].focus();
    };
    const onScroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) closeContextMenu();
    };
    // Al abrirse con el botón derecho, el `mousedown` ya ha pasado; con un frame de margen no se cierra solo.
    const id = requestAnimationFrame(() => {
      document.addEventListener("pointerdown", onDown, true);
      document.addEventListener("contextmenu", onDown, true);
    });
    // En `window` y en captura: va antes que los diálogos de Radix, así Escape cierra solo el menú.
    window.addEventListener("keydown", onKey, true);
    // Abierto desde un diálogo modal (fichas): que el diálogo no tome el menú por un clic o un foco «de fuera».
    const el = root.current;
    const stop = (e: Event) => e.stopPropagation();
    el?.addEventListener("pointerdown", stop);
    el?.addEventListener("focusin", stop);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", closeContextMenu);
    window.addEventListener("blur", closeContextMenu);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("contextmenu", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      el?.removeEventListener("pointerdown", stop);
      el?.removeEventListener("focusin", stop);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", closeContextMenu);
      window.removeEventListener("blur", closeContextMenu);
    };
  }, [menu, sheet]);

  const list = menu.items.map((it, i) =>
    it === "-" ? (
      <div key={i} role="separator" className="my-1 h-px bg-border" />
    ) : (
      <button
        key={i}
        role="menuitem"
        disabled={it.disabled}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none transition-colors",
          sheet ? "py-3" : "py-1.5",
          "hover:bg-surface-2 focus-visible:bg-surface-2 disabled:pointer-events-none disabled:opacity-40",
          it.danger && "text-danger",
        )}
        onClick={() => {
          closeContextMenu();
          it.onSelect();
        }}
      >
        {it.icon ? <it.icon className={cn("h-4 w-4 shrink-0", !it.danger && "text-muted")} /> : <span className="w-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{it.label}</span>
      </button>
    ),
  );

  if (sheet)
    return (
      <div ref={root} style={{ pointerEvents: "auto" }}>
        <div className="fixed inset-0 z-[60] bg-black/50" aria-hidden />
        <div
          ref={ref}
          role="menu"
          aria-label={menu.title}
          className="card fixed inset-x-0 bottom-0 z-[61] max-h-[75vh] overflow-y-auto rounded-b-none p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          {menu.title && <div className="truncate border-b border-border px-2.5 pb-2 pt-1 text-sm font-semibold">{menu.title}</div>}
          <div className="pt-1">{list}</div>
        </div>
      </div>
    );

  return (
    <div ref={root} style={{ pointerEvents: "auto" }}>
    <div
      ref={ref}
      role="menu"
      aria-label={menu.title}
      className="card fixed z-[60] max-h-[80vh] min-w-[12rem] max-w-xs overflow-y-auto p-1 shadow-2xl"
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? "visible" : "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.title && <div className="truncate px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted">{menu.title}</div>}
      {list}
    </div>
    </div>
  );
}
