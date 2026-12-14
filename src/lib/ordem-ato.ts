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

/** Monta assunto e corpo do e-mail de Ordem de pagamento / ATO, seguindo os modelos aprovados. */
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

  const abertura =
    d.modalidade === "ato"
      ? `Referente ao pedido abaixo não será possível atender este cliente na condição solicitada, no momento só está autorizado com Ordem de Pagamento ou com Ato de ${d.percentualAto}%, conforme o(s) motivo(s) destacado(s) abaixo.`
      : "Referente ao pedido abaixo não será possível atender este cliente na condição solicitada, no momento só está autorizado com Ordem de Pagamento, conforme o(s) motivo(s) destacado(s) abaixo.";
  const fechamento =
    d.modalidade === "ato"
      ? "O pedido será cancelado e se o cliente estiver de acordo refazer conforme autorizado."
      : "O pedido será cancelado e se o cliente estiver de acordo refazer como OP.";

  const linhasMotivos = [...d.motivos, ...(d.outroMotivo.trim() ? [d.outroMotivo.trim()] : [])];

  return {
    assunto,
    corpo: [
      `${saud}${primeiro ? `, ${primeiro}` : ""}`,
      abertura,
      fechamento,
      "",
      `Código: ${p.codigo} - Cliente: ${p.cliente}`,
      "",
      `PEDIDO LOGIX: ${p.pedido}`,
      "",
      "Motivo(s):",
      ...linhasMotivos.map((m) => `- ${m}`),
      "",
      "Atenciosamente,",
    ].join("\n"),
  };
}
