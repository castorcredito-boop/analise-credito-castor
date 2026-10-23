/** Tipos e regras da aba Dashboard. Os cálculos ficam no banco (dashboard_dia / dashboard_mes). */

export const TIPOS_LANCAMENTO = ["Entradas", "Liberados", "Cancelados"] as const;
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];

export const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export interface Unidade {
  codigo: number;
  nome: string;
  saldo_inicial_bloqueados: number;
}
export interface Lancamento {
  id: number;
  data: string;
  quantidade: number;
  unidade: number;
  tipo: TipoLancamento;
  mes: number;
  ano: number;
  criado_por: string | null;
  criado_em: string;
}
export interface Feriado {
  data: string;
  descricao: string;
}
export interface LinhaDia {
  unidade: number;
  nome: string;
  entradas: number;
  liberados: number;
  cancelados: number;
  bloqueados: number;
}
export interface LinhaMes {
  unidade: number;
  nome: string;
  entradas: number;
  liberados: number;
  cancelados: number;
  dias_uteis: number;
  media: number;
}

/** Código da unidade como na planilha: 9 aparece como "09". */
export const codigoUnidade = (c: number) => String(c).padStart(2, "0");

/** Data de hoje (fuso do navegador) no formato AAAA-MM-DD. */
export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-10-22" → "22/10/2026" */
export const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** Soma uma coluna numérica das linhas (o banco devolve bigint/numeric, às vezes como texto). */
export function somar<T>(linhas: T[], campo: keyof T) {
  return linhas.reduce((s, l) => s + Number(l[campo] ?? 0), 0);
}
