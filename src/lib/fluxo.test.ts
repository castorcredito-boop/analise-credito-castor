import { describe, expect, it } from "vitest";
import { diasDoFluxo, montarFluxo, type DiaFluxo, type LancamentoFluxo } from "./fluxo";

let id = 0;
const l = (
  data: string,
  unidade: number,
  tipo: LancamentoFluxo["tipo"],
  quantidade: number,
): LancamentoFluxo => ({ id: ++id, data, unidade, tipo, quantidade });

describe("fluxo do mês", () => {
  it("lista dias úteis até hoje, sem feriados, e inclui dias com lançamento", () => {
    // Dezembro/2025: dia 1 é segunda; dia 6 sábado.
    const dias = diasDoFluxo(
      12,
      2025,
      "2025-12-08",
      new Set(["2025-12-03"]),
      new Set(["2025-12-06"]),
    );
    expect(dias).toEqual([
      "2025-12-01",
      "2025-12-02",
      "2025-12-04",
      "2025-12-05",
      "2025-12-06",
      "2025-12-08",
    ]);
  });

  it("separa cada lançamento e calcula o saldo para liberar no fim de cada dia", () => {
    const lancs = [
      l("2025-12-01", 10, "Entradas", 64),
      l("2025-12-01", 10, "Entradas", 12),
      l("2025-12-01", 10, "Liberados", 50),
      l("2025-12-01", 10, "Cancelados", 5),
      l("2025-12-02", 10, "Entradas", 10),
      l("2025-12-02", 20, "Liberados", 3),
      l("2026-01-05", 10, "Entradas", 7), // mês seguinte: só mexe no saldo
    ];
    // Saldo atual (hoje, em janeiro): 10 → 100, 20 → 30
    const fluxo = montarFluxo(
      12,
      2025,
      [10, 20],
      lancs,
      { 10: 100, 20: 30 },
      "2025-12-02",
      new Set(),
    );
    expect(fluxo.map((d) => d.data)).toEqual(["2025-12-01", "2025-12-02"]);

    const [d1, d2] = fluxo as [DiaFluxo, DiaFluxo];
    const [our1, sul1] = d1.unidades as [
      DiaFluxo["unidades"][number],
      DiaFluxo["unidades"][number],
    ];
    const [our2, sul2] = d2.unidades as [
      DiaFluxo["unidades"][number],
      DiaFluxo["unidades"][number],
    ];
    expect(our1).toMatchObject({ entradas: [64, 12], saidas: [50], cancelados: 5 });
    // Fim do dia 2: 100 − 7 (janeiro) = 93; fim do dia 1: 93 − 10 = 83
    expect(our2.pLiberar).toBe(93);
    expect(our1.pLiberar).toBe(83);
    // Sul: 30 no fim do dia 2; antes de liberar 3 eram 33
    expect(sul2.pLiberar).toBe(30);
    expect(sul1.pLiberar).toBe(33);
    expect(d1).toMatchObject({ chegou: 76, liberados: 50, cancelados: 5, pLiberar: 116 });
    expect(d2).toMatchObject({ chegou: 10, liberados: 3, cancelados: 0, pLiberar: 123 });
  });
});
