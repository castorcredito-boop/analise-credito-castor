import { describe, expect, it } from "vitest";
import { diasNoSetor, faixaPrazo, prontoParaAnalise, tempoNaColuna } from "./prazo";
import type { ChecklistItem } from "@/types";

const item = (n: string, validado: boolean): ChecklistItem => ({
  id: n,
  pedido_id: "p",
  item: n,
  obrigatorio: true,
  recebido: validado,
  validado,
  cobrado_em: null,
});

describe("prazo no setor", () => {
  it("conta dias corridos desde a entrada no setor", () => {
    const agora = new Date(2026, 9, 26, 15);
    expect(
      diasNoSetor(
        { data_entrada_setor: "2026-10-26", status_pipeline: "triagem", status_desde: "" },
        agora,
      ),
    ).toBe(0);
    expect(
      diasNoSetor(
        { data_entrada_setor: "2026-10-20", status_pipeline: "triagem", status_desde: "" },
        agora,
      ),
    ).toBe(6);
  });
  it("para de contar quando o pedido é liberado ou negado", () => {
    const agora = new Date(2026, 9, 26, 15);
    const p = {
      data_entrada_setor: "2026-10-10",
      status_pipeline: "liberado" as const,
      status_desde: new Date(2026, 9, 14, 9).toISOString(),
    };
    expect(diasNoSetor(p, agora)).toBe(4);
  });
  it("cores: verde até 3, amarelo 4–5, laranja 6–7, vermelho 8+", () => {
    expect([0, 3, 4, 5, 6, 7, 8, 12].map((d) => faixaPrazo(d, "normal"))).toEqual([
      "verde",
      "verde",
      "amarelo",
      "amarelo",
      "laranja",
      "laranja",
      "vermelho",
      "vermelho",
    ]);
  });
  it("urgente sempre vermelho; moderado começa no laranja", () => {
    expect(faixaPrazo(0, "urgente")).toBe("vermelho");
    expect(faixaPrazo(1, "moderado")).toBe("laranja");
    expect(faixaPrazo(5, "moderado")).toBe("laranja");
    expect(faixaPrazo(8, "moderado")).toBe("vermelho");
  });
  it("tempo na coluna em horas ou dias, com destaque acima de 2 dias", () => {
    const agora = new Date("2026-10-26T12:00:00Z");
    expect(tempoNaColuna("2026-10-26T09:00:00Z", agora)).toEqual({
      texto: "há 3 h",
      parado: false,
    });
    expect(tempoNaColuna("2026-10-25T09:00:00Z", agora)).toEqual({
      texto: "há 1 dia",
      parado: false,
    });
    expect(tempoNaColuna("2026-10-22T12:00:00Z", agora)).toEqual({
      texto: "há 4 dias",
      parado: true,
    });
  });
  it("sugere Analisando com referências comerciais e documentos validados", () => {
    const cl = [
      item("Referências comerciais", true),
      item("Documentos", true),
      item("Banco", false),
    ];
    expect(prontoParaAnalise({ status_pipeline: "aguardando_info", checklist: cl })).toBe(true);
    expect(prontoParaAnalise({ status_pipeline: "triagem", checklist: cl })).toBe(false);
    expect(
      prontoParaAnalise({
        status_pipeline: "aguardando_info",
        checklist: [item("Documentos", true)],
      }),
    ).toBe(false);
  });
});
