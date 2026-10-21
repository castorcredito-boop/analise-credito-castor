import { describe, it, expect } from "vitest";
import { validarMovimento, checklistCompleto, itensACobrar, assuntoEmail, COOLDOWN_MS } from "./rules";
import type { ChecklistItem } from "@/types";

const item = (n: string, recebido: boolean, validado: boolean, obrigatorio = true): ChecklistItem => ({
  id: n, pedido_id: "p", item: n, obrigatorio, recebido, validado, cobrado_em: null,
});

describe("regras", () => {
  it("bloqueia negar sem motivo de 10 caracteres", () => {
    expect(validarMovimento("negado", { motivo_recusa: "curto", checklist: [] })).toBe("Preencha o motivo antes de negar");
    expect(validarMovimento("negado", { motivo_recusa: "motivo suficiente", checklist: [] })).toBeNull();
  });
  it("liberar exige itens validados, não apenas recebidos", () => {
    const cl = [item("Banco", true, true), item("Documentos", true, false)];
    expect(validarMovimento("liberado", { motivo_recusa: null, checklist: cl })).toBe("Checklist incompleto");
    expect(checklistCompleto([item("Banco", true, true), item("Documentos", true, true)])).toBe(true);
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
