import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanEntries, closeContextMenu, ContextMenuArea, ContextMenuHost, type MenuEntry } from "./ContextMenu";

function Harness({ entries }: { entries: () => MenuEntry[] }) {
  return (
    <>
      <ContextMenuArea entries={entries} title="Fila">
        <span>fila</span>
      </ContextMenuArea>
      <ContextMenuHost />
    </>
  );
}

afterEach(() => {
  act(() => closeContextMenu());
  vi.useRealTimers();
});

describe("cleanEntries", () => {
  it("quita vacíos y separadores sobrantes", () => {
    const a = { label: "A", onSelect: () => {} };
    const b = { label: "B", onSelect: () => {} };
    expect(cleanEntries(["-", false, a, "-", null, "-", b, "-", undefined])).toEqual([a, "-", b]);
  });
});

describe("menú contextual", () => {
  it("se abre con el clic derecho y ejecuta la acción elegida", () => {
    const run = vi.fn();
    render(<Harness entries={() => [{ label: "Pausar", onSelect: run }, "-", { label: "Borrar", danger: true, onSelect: () => {} }]} />);
    const ev = fireEvent.contextMenu(screen.getByText("fila"), { clientX: 50, clientY: 60 });
    expect(ev).toBe(false); // no sale el menú del sistema
    expect(screen.getByRole("menu", { name: "Fila" })).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Pausar", "Borrar"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Pausar" }));
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("Escape lo cierra", () => {
    render(<Harness entries={() => [{ label: "Pausar", onSelect: () => {} }]} />);
    fireEvent.contextMenu(screen.getByText("fila"), { clientX: 5, clientY: 5 });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("sin acciones deja el menú del sistema", () => {
    render(<Harness entries={() => [false, "-"]} />);
    const ev = fireEvent.contextMenu(screen.getByText("fila"), { clientX: 5, clientY: 5 });
    expect(ev).toBe(true);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("se abre con una pulsación larga y se cancela si el dedo se mueve", () => {
    vi.useFakeTimers();
    render(<Harness entries={() => [{ label: "Pausar", onSelect: () => {} }]} />);
    const row = screen.getByText("fila");
    fireEvent.touchStart(row, { touches: [{ clientX: 10, clientY: 10 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 10, clientY: 60 }] });
    act(() => vi.advanceTimersByTime(800));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.touchStart(row, { touches: [{ clientX: 10, clientY: 10 }] });
    act(() => vi.advanceTimersByTime(600));
    expect(screen.getByRole("menuitem", { name: "Pausar" })).toBeInTheDocument();
  });
});
