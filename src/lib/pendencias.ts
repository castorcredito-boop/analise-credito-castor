/** Pedidos em aberto importados do sistema interno (copiar e colar a tabela). */
export type TipoPendencia = "blu" | "cielo" | "motivo20" | "prazo";

export interface Pendencia {
  empresa: string;
  codigo: string;
  cliente: string;
  pedido: string;
  emissao: Date | null;
  motivo: string;
  pagamento: string;
  vendedor: string;
  valor: string;
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Descobre a coluna pelo nome do cabeçalho. */
const CAMPOS: [keyof Pendencia, RegExp][] = [
  ["empresa", /^(emp|empresa|filial)/],
  ["codigo", /^(cod|codigo)( ?cli| do cliente)?$|cod.*cliente/],
  ["cliente", /cliente|razao|nome/],
  ["pedido", /pedido|^ped/],
  ["emissao", /emissao|^data|dt/],
  ["motivo", /motivo|^mot/],
  ["pagamento", /pagamento|condicao|cond|forma|bandeira|marca/],
  ["vendedor", /vendedor|repres/],
  ["valor", /valor|total/],
];

export function parseData(s: string): Date | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const ano = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return new Date(ano, Number(m[2]!) - 1, Number(m[1]!));
}

/** Lê o texto colado (linhas separadas por TAB, como vem ao copiar uma tabela do navegador). */
export function parseColado(texto: string): Pendencia[] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = linhas[0]!.includes("\t") ? "\t" : ";";
  const cab = linhas[0]!.split(sep).map(norm);
  const idx: Partial<Record<keyof Pendencia, number>> = {};
  for (const [campo, re] of CAMPOS) {
    const i = cab.findIndex((h, j) => re.test(h) && !Object.values(idx).includes(j));
    if (i >= 0) idx[campo] = i;
  }
  return linhas.slice(1).map((l) => {
    const c = l.split(sep);
    const g = (k: keyof Pendencia) => (idx[k] !== undefined ? (c[idx[k]!] ?? "").trim() : "");
    return {
      empresa: g("empresa"), codigo: g("codigo"), cliente: g("cliente"), pedido: g("pedido"),
      emissao: parseData(g("emissao")), motivo: g("motivo"), pagamento: g("pagamento"),
      vendedor: g("vendedor"), valor: g("valor"),
    };
  }).filter((p) => p.pedido || p.codigo);
}

/** Motivo 20 = títulos em atraso; depois BLU; depois CIELO; o resto está no prazo. */
export function tipoDe(p: Pendencia): TipoPendencia {
  if (p.motivo.replace(/\D/g, "") === "20") return "motivo20";
  const pg = norm(p.pagamento);
  if (pg.includes("blu")) return "blu";
  if (pg.includes("cielo") || pg.includes("tef")) return "cielo";
  return "prazo";
}

export function diasEmAberto(emissao: Date | null, hoje = new Date()): number | null {
  if (!emissao) return null;
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.max(0, Math.round((h.getTime() - emissao.getTime()) / 86_400_000));
}

/** Prazo até o cancelamento automático, em dias a partir da emissão. */
export const DIAS_CANCELAMENTO = 10;

export const fmtData = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function dataCancelamento(emissao: Date | null): string {
  if (!emissao) return "-";
  const d = new Date(emissao);
  d.setDate(d.getDate() + DIAS_CANCELAMENTO);
  return fmtData(d);
}

export function montarEmail(p: Pendencia, nomeVendedor: string, hoje = new Date()) {
  const saud = hoje.getHours() < 12 ? "Bom dia" : "Boa tarde";
  const primeiro = nomeVendedor.split(" ")[0] ?? "";
  const linhaCli = `Código: ${p.codigo} - Cliente: ${p.cliente}`;
  const assunto = `COD: ${p.codigo} - CLIENTE: ${p.cliente}`;
  const tipo = tipoDe(p);
  const textos: Record<TipoPendencia, string[]> = {
    blu: [
      "O pedido abaixo está pendente por falta de aprovação na BLU. Pedimos a gentileza de orientar o cliente a aprovar o pedido antes da data limite para evitar o cancelamento.",
      "", linhaCli, `PEDIDO: ${p.pedido}`, `Data de cancelamento: ${dataCancelamento(p.emissao)}`, "",
      "Observação: Os pedidos são liberados automaticamente após a aprovação do cliente no portal BLU, agendamentos de pagamento (aprovar o pedido sem saldo) não libera o pedido, nem evita o cancelamento. Caso o pedido seja cancelado, não será possível reenviá-lo, sendo necessário refazê-lo.",
    ],
    cielo: [
      "O pedido abaixo está pendente aguardando o pagamento via CIELO. Pedimos a gentileza de orientar o cliente a efetuar o pagamento antes da data limite para evitar o cancelamento.",
      "", linhaCli, `PEDIDO: ${p.pedido}`, `Data de cancelamento: ${dataCancelamento(p.emissao)}`,
    ],
    motivo20: [
      "O pedido abaixo está bloqueado porque o cliente possui títulos em atraso. Pedimos a gentileza de orientar o cliente a regularizar os pagamentos para que o pedido possa ser liberado.",
      "", linhaCli, `PEDIDO: ${p.pedido}`,
    ],
    prazo: [
      "Segue o pedido abaixo, que está em análise e dentro do prazo.",
      "", linhaCli, `PEDIDO: ${p.pedido}`,
    ],
  };
  const corpo = [`${saud}${primeiro ? `, ${primeiro}` : ""}`, "", ...textos[tipo], "", "Atenciosamente."].join("\n");
  return { assunto, corpo };
}
