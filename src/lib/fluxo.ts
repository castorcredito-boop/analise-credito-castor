/**
 * Fluxo do mês da aba Dashboard: um bloco por dia, como na planilha "Controle de pedidos"
 * (Resumo, Cancelados por unidade e as colunas de Entrada/Saída de cada unidade).
 * Tudo é calculado no navegador a partir dos lançamentos; não precisa de SQL novo.
 */
import type { TipoLancamento } from "./dashboard";

export interface LancamentoFluxo {
  id: number;
  data: string;
  quantidade: number;
  unidade: number;
  tipo: TipoLancamento;
}

export interface UnidadeDia {
  unidade: number;
  /** Cada lançamento de entrada, na ordem em que foi feito (coluna "Entrada:" da planilha). */
  entradas: number[];
  /** Cada lançamento de liberados (coluna "Saída:" da planilha). */
  saidas: number[];
  cancelados: number;
  /** Saldo de bloqueados no fim do dia (linha "P/ LIB." da planilha). */
  pLiberar: number;
}

export interface DiaFluxo {
  data: string;
  liberados: number;
  chegou: number;
  cancelados: number;
  pLiberar: number;
  unidades: UnidadeDia[];
}

const sinal = (l: LancamentoFluxo) => (l.tipo === "Entradas" ? 1 : -1) * Number(l.quantidade);
const iso = (ano: number, mes: number, dia: number) =>
  `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

/** Primeiro e último dia do mês, em AAAA-MM-DD. */
export function limitesMes(mes: number, ano: number) {
  const ultimo = new Date(ano, mes, 0).getDate();
  return { inicio: iso(ano, mes, 1), fim: iso(ano, mes, ultimo) };
}

/**
 * Dias que aparecem na tabela: dias úteis (seg a sex, sem feriados) até hoje,
 * mais qualquer outro dia do mês que tenha lançamento (um sábado trabalhado, por exemplo).
 */
export function diasDoFluxo(
  mes: number,
  ano: number,
  hoje: string,
  feriados: Set<string>,
  comLancamento: Set<string>,
) {
  const ultimo = new Date(ano, mes, 0).getDate();
  const dias: string[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const data = iso(ano, mes, d);
    const semana = new Date(ano, mes - 1, d).getDay();
    const util = semana !== 0 && semana !== 6 && !feriados.has(data);
    if (comLancamento.has(data) || (util && data <= hoje)) dias.push(data);
  }
  return dias;
}

/**
 * Monta os blocos de cada dia.
 * @param lancamentos todos os lançamentos com data a partir do 1º dia do mês (inclusive os de meses seguintes)
 * @param bloqueadosAtuais saldo de bloqueados de hoje por unidade (o mesmo do quadro "Pedidos por dia")
 */
export function montarFluxo(
  mes: number,
  ano: number,
  unidades: number[],
  lancamentos: LancamentoFluxo[],
  bloqueadosAtuais: Record<number, number>,
  hoje: string,
  feriados: Set<string>,
): DiaFluxo[] {
  const { inicio, fim } = limitesMes(mes, ano);
  const doMes = lancamentos
    .filter((l) => l.data >= inicio && l.data <= fim)
    .sort((a, b) => a.id - b.id);
  const dias = diasDoFluxo(mes, ano, hoje, feriados, new Set(doMes.map((l) => l.data)));

  // O saldo atual já conta tudo; voltando no tempo, tira o que foi lançado depois de cada dia.
  // Começa pelo saldo no fim do mês e vai descontando os dias, do último para o primeiro.
  const saldo = new Map<number, number>(unidades.map((u) => [u, Number(bloqueadosAtuais[u] ?? 0)]));
  const desfazer = (l: LancamentoFluxo) => {
    const atual = saldo.get(l.unidade);
    if (atual !== undefined) saldo.set(l.unidade, atual - sinal(l));
  };
  for (const l of lancamentos) if (l.data > fim) desfazer(l);

  const porDia = new Map<string, LancamentoFluxo[]>();
  for (const l of doMes) porDia.set(l.data, [...(porDia.get(l.data) ?? []), l]);

  const resultado: DiaFluxo[] = [];
  for (const data of [...dias].reverse()) {
    const ls = porDia.get(data) ?? [];
    const us: UnidadeDia[] = unidades.map((u) => {
      const daUnidade = ls.filter((l) => l.unidade === u);
      return {
        unidade: u,
        entradas: daUnidade.filter((l) => l.tipo === "Entradas").map((l) => Number(l.quantidade)),
        saidas: daUnidade.filter((l) => l.tipo === "Liberados").map((l) => Number(l.quantidade)),
        cancelados: daUnidade
          .filter((l) => l.tipo === "Cancelados")
          .reduce((s, l) => s + Number(l.quantidade), 0),
        pLiberar: saldo.get(u) ?? 0,
      };
    });
    const soma = (f: (u: UnidadeDia) => number) => us.reduce((s, u) => s + f(u), 0);
    resultado.unshift({
      data,
      liberados: soma((u) => u.saidas.reduce((a, b) => a + b, 0)),
      chegou: soma((u) => u.entradas.reduce((a, b) => a + b, 0)),
      cancelados: soma((u) => u.cancelados),
      pLiberar: soma((u) => u.pLiberar),
      unidades: us,
    });
    // Todo dia com lançamento está na lista, então isto leva o saldo ao fim do dia anterior.
    for (const l of ls) desfazer(l);
  }
  return resultado;
}
