/** Montagem do e-mail de "Solicitar informações comerciais". */

export const LIMITE_MAILTO = 1800;

export const MODELO_PADRAO = {
  assunto: "Solicitação de informações comerciais - {razao_social}",
  corpo: [
    "Prezados, boa tarde.",
    "",
    "Solicitamos, por gentileza, as informações comerciais do cliente abaixo:",
    "",
    "Razão social: {razao_social}",
    "CNPJ: {cnpj}",
    "Cidade/UF: {cidade}/{uf}",
    "",
    "Cliente desde, data e valor da maior compra, data e valor da última compra, limite de crédito, forma de pagamento, pontualidade e valores em aberto.",
    "",
    "Desde já agradecemos.",
    "",
    "Atenciosamente,",
    "{usuario} - Castor",
  ].join("\n"),
};

export type VariaveisModelo = Record<"razao_social" | "cnpj" | "cidade" | "uf" | "usuario", string>;

/** Troca {razao_social}, {cnpj}, {cidade}, {uf} e {usuario} pelos valores. */
export function preencherModelo(modelo: string, vars: VariaveisModelo) {
  return modelo.replace(/\{(\w+)\}/g, (m, chave: string) =>
    chave in vars ? vars[chave as keyof VariaveisModelo] : m,
  );
}

/** Link mailto: com os destinatários em cópia oculta. Quebras de linha viram %0D%0A. */
export function montarMailto(cco: string[], assunto: string, corpo: string) {
  const enc = (v: string) => encodeURIComponent(v.replace(/\r?\n/g, "\r\n"));
  const partes = [`subject=${enc(assunto)}`, `body=${enc(corpo)}`];
  if (cco.length) partes.unshift(`bcc=${cco.map(encodeURIComponent).join(",")}`);
  return `mailto:?${partes.join("&")}`;
}
