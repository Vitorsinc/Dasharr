import { fireEvent, render, screen } from "@testing-library/react";
import { LineChart, lineSegments, nearestIndex, niceMax } from "./LineChart";

describe("LineChart: cálculo", () => {
  it("niceMax redondea hacia arriba a un techo legible", () => {
    expect([0, 0.3, 3, 7, 12, 23, 40, 80, 130].map(niceMax)).toEqual([1, 0.5, 5, 10, 20, 25, 50, 100, 200]);
  });

  it("corta la línea donde falta el dato o hay un hueco grande", () => {
    const segs = lineSegments([0, 1, 2, 10, 11, 12], [1, 2, null, 4, 5, 6], 3);
    expect(segs.map((s) => s.map((p) => p.i))).toEqual([[0, 1], [3, 4, 5]]);
    expect(lineSegments([0, 1, 20, 21], [1, 1, 1, 1], 3).map((s) => s.length)).toEqual([2, 2]);
  });

  it("busca el instante más cercano", () => {
    expect(nearestIndex([10, 20, 30], 22)).toBe(1);
    expect(nearestIndex([10, 20, 30], 100)).toBe(2);
    expect(nearestIndex([10, 20, 30], -5)).toBe(0);
    expect(nearestIndex([], 5)).toBe(-1);
  });
});

describe("LineChart: pintado", () => {
  const props = {
    times: [0, 60_000, 120_000],
    from: 0,
    to: 120_000,
    gapMs: 90_000,
    format: (v: number) => `${v} u`,
    label: "Gráfico de prueba",
  };

  it("dibuja una línea por serie, el eje con el techo redondeado y la leyenda con varias series", () => {
    const { container } = render(
      <LineChart
        {...props}
        series={[
          { id: "a", label: "Bajada", tone: "accent", values: [1, 2, 3] },
          { id: "b", label: "Subida", tone: "warning", values: [0, 1, null] },
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: "Gráfico de prueba" })).toBeInTheDocument();
    expect(container.querySelectorAll("svg path[fill='none']")).toHaveLength(2);
    expect(screen.getByText("Bajada")).toBeInTheDocument();
    expect(screen.getByText("5 u")).toBeInTheDocument(); // niceMax(3) = 5
    expect(screen.getByText("0 u")).toBeInTheDocument();
  });

  it("al pasar el ratón enseña los valores del instante más cercano", () => {
    render(<LineChart {...props} series={[{ id: "a", label: "CPU", tone: "accent", values: [1, 2, 3] }]} />);
    const area = screen.getByRole("img", { name: "Gráfico de prueba" }).parentElement!;
    area.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10, right: 100, bottom: 10, x: 0, y: 0, toJSON() {} });
    fireEvent.mouseMove(area, { clientX: 50 });
    expect(screen.getByRole("status")).toHaveTextContent("2 u");
    fireEvent.mouseLeave(area);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
