import { describe, it, expect } from "vitest";
import { validarMovimento, checklistCompleto, itensACobrar, assuntoEmail, COOLDOWN_MS, pedidoBloqueado } from "./rules";
import type { ChecklistItem } from "@/types";

const item = (n: string, recebido: boolean, validado: boolean, obrigatorio = true): ChecklistItem => ({
  id: n, pedido_id: "p", item: n, obrigatorio, recebido, validado, cobrado_em: null,
});

describe("regras", () => {
  it("bloqueia negar sem motivo de 10 caracteres", () => {
    expect(validarMovimento("negado", { motivo_recusa: "curto" })).toBe("Preencha o motivo antes de negar");
    expect(validarMovimento("negado", { motivo_recusa: "motivo suficiente" })).toBeNull();
  });
  it("liberar não exige o checklist validado", () => {
    expect(validarMovimento("liberado", { motivo_recusa: null })).toBeNull();
    expect(checklistCompleto([item("Banco", true, true), item("Documentos", true, false)])).toBe(false);
    expect(checklistCompleto([item("Banco", true, true), item("Documentos", true, true)])).toBe(true);
  });
  it("liberado e negado bloqueiam a edição", () => {
    expect(pedidoBloqueado("liberado")).toBe(true);
    expect(pedidoBloqueado("negado")).toBe(true);
    expect(pedidoBloqueado("alcada_2")).toBe(false);
  });
  it("cobrança não pede de novo o que o vendedor já enviou", () => {
    const cl = [item("Banco", true, false), item("Documentos", false, false), item("Notas fiscais", false, false)];
    expect(itensACobrar(cl).map((i) => i.item)).toEqual(["Documentos", "Notas fiscais"]);
  });
  it("assunto do e-mail com código e razão social", () => {
    expect(assuntoEmail("999999", "Loja Exemplo Ltda", "1")).toBe("Codigo: 999999 - Razão social: Loja Exemplo Ltda");
  });
  it("cooldown de 60 segundos", () => expect(COOLDOWN_MS).toBe(60000));
});
