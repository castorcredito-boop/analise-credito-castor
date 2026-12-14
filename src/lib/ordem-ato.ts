import type { Pendencia } from "@/lib/pendencias";

/** Motivos oficiais para pedir Ordem de pagamento ou ATO. A ordem aqui é a ordem em que aparecem no e-mail. */
export const MOTIVOS_ORDEM_ATO = [
  "Restrições significativas no Serasa",
  "Restrições no Serasa na(s) empresa(s) do grupo",
  "Informações levantadas não foram positivas",
  "Histórico negativo de pagamento com a Castor",
  "Limite tomado",
  "Duplicata(s) em atraso",
  "Juros pendentes com a Castor",
  "Fundação recente",
  "Falta de documentação necessária",
  "Alta probabilidade de inadimplência",
  "Cadastro fora das normas da Castor",
  "Pendências comerciais (fornecedores)",
] as const;

export type ModalidadeOrdemAto = "ordem_pagamento" | "ato";

export interface DadosOrdemAto {
  modalidade: ModalidadeOrdemAto;
  percentualAto: number | null;
  motivos: string[];
  outroMotivo: string;
}

export function validarOrdemAto(d: DadosOrdemAto): string | null {
  if (d.modalidade === "ato") {
    if (d.percentualAto === null || !Number.isFinite(d.percentualAto)) return "Informe o percentual do ATO.";
    if (d.percentualAto <= 0 || d.percentualAto > 100) return "O percentual do ATO deve estar entre 1 e 100.";
  }
  if (!d.motivos.length && !d.outroMotivo.trim()) return "Selecione ao menos um motivo ou escreva o motivo.";
  return null;
}

/** Monta assunto e corpo do e-mail de Ordem de pagamento / ATO. Mesmo formato de assunto dos demais e-mails. */
export function montarEmailOrdemAto(
  p: Pendencia,
  nomeVendedor: string,
  d: DadosOrdemAto,
  hoje = new Date(),
) {
  const h = hoje.getHours();
  const saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = nomeVendedor.trim().split(/\s+/)[0] ?? "";
  const rotulo = d.modalidade === "ato" ? `ATO ${d.percentualAto}%` : "ORDEM DE PAGAMENTO";
  const assunto = `COD: ${p.codigo} - CLIENTE: ${p.cliente} - ${rotulo}`;

  const condicao =
    d.modalidade === "ato"
      ? `Para a liberação deste pedido será necessário o pagamento de ATO de ${d.percentualAto}% do valor do pedido, antes da liberação.`
      : "Para a liberação deste pedido será necessária a emissão de Ordem de pagamento antes da liberação.";

  const linhasMotivos = [...d.motivos, ...(d.outroMotivo.trim() ? [d.outroMotivo.trim()] : [])];

  return {
    assunto,
    corpo: [
      `${saud}${primeiro ? ` ${primeiro}` : ""},`,
      "",
      condicao,
      "",
      `Código: ${p.codigo} - Cliente: ${p.cliente}`,
      `PEDIDO: ${p.pedido}`,
      "",
      "Motivo(s):",
      ...linhasMotivos.map((m) => `- ${m}`),
      "",
      "Atenciosamente,",
      "Análise de Crédito",
    ].join("\n"),
  };
}
