/** Visão em lista dos pedidos: filtros, ordenação e exportação para planilha. */
import { itensAtuais } from "@/lib/rules";
import { diasNoSetor } from "@/lib/prazo";
import type { Celula, Coluna } from "@/lib/planilha";
import { PRIORIDADES, RESPONSAVEIS, STATUS_LABEL, type Pedido, type Status } from "@/types";

/** Minúsculas, sem acento e só letras/números: "São Paulo" → "saopaulo". */
export function normalizar(valor: string | null | undefined) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Pesquisa por pedido, código do cliente, razão social, CNPJ, cidade ou vendedor. */
export function confereBusca(p: Pedido, termo: string) {
  const t = normalizar(termo);
  if (!t) return true;
  return [
    p.numero_pedido,
    p.codigo_cliente,
    p.razao_social,
    p.cnpj,
    p.cidade,
    p.vendedor?.nome,
  ].some((v) => normalizar(v).includes(t));
}

/**
 * Busca do Kanban por nº do pedido, código ou CNPJ. Se o termo é exatamente o número, o código
 * ou o CNPJ de algum pedido, mostra só esse(s); senão, todos os que contêm o termo.
 */
export function buscarPedidos(pedidos: Pedido[], termo: string) {
  const t = normalizar(termo);
  if (!t) return pedidos;
  const exatos = pedidos.filter((p) =>
    [p.numero_pedido, p.codigo_cliente, p.cnpj].some((v) => normalizar(v) === t),
  );
  return exatos.length ? exatos : pedidos.filter((p) => confereBusca(p, termo));
}

export type Filtros = {
  status: Status | "";
  prioridade: string;
  vendedor: string;
  uf: string;
  tipo: string;
  empresa: string;
  /** AAAA-MM-DD, pela data de entrada do pedido */
  de: string;
  ate: string;
};
export const FILTROS_VAZIOS: Filtros = {
  status: "",
  prioridade: "",
  vendedor: "",
  uf: "",
  tipo: "",
  empresa: "",
  de: "",
  ate: "",
};

/** Data local AAAA-MM-DD de um timestamp. */
export function diaLocal(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function aplicarFiltros(pedidos: Pedido[], f: Filtros) {
  return pedidos.filter((p) => {
    if (f.status && p.status_pipeline !== f.status) return false;
    if (f.prioridade && p.prioridade !== f.prioridade) return false;
    if (f.vendedor && p.vendedor_id !== f.vendedor) return false;
    if (f.uf && (p.estado ?? "").toUpperCase() !== f.uf) return false;
    if (f.tipo && p.tipo !== f.tipo) return false;
    if (f.empresa && p.empresa !== f.empresa) return false;
    if (f.de || f.ate) {
      const d = diaLocal(p.created_at);
      if (f.de && d < f.de) return false;
      if (f.ate && d > f.ate) return false;
    }
    return true;
  });
}

/** Itens obrigatórios do checklist validados / total. */
export function progressoChecklist(p: Pedido) {
  const obrig = itensAtuais(p.checklist ?? []).filter((c) => c.obrigatorio);
  return { validados: obrig.filter((c) => c.validado).length, total: obrig.length };
}

const ORDEM_STATUS = Object.keys(STATUS_LABEL);
const ORDEM_PRIORIDADE = PRIORIDADES.map((p) => p.value as string);
export const nomeResponsavel = (r: string) => RESPONSAVEIS.find((x) => x.value === r)?.label ?? r;
export const nomePrioridade = (r: string) => PRIORIDADES.find((x) => x.value === r)?.label ?? r;

export type Chave =
  | "numero_pedido"
  | "empresa"
  | "razao_social"
  | "codigo_cliente"
  | "cidade"
  | "valor"
  | "tipo"
  | "vendedor"
  | "responsavel"
  | "prioridade"
  | "status"
  | "checklist"
  | "created_at"
  | "updated_at";

const VALOR_ORDEM: Record<Chave, (p: Pedido) => string | number> = {
  numero_pedido: (p) => Number(p.numero_pedido) || p.numero_pedido,
  empresa: (p) => Number(p.empresa) || p.empresa,
  razao_social: (p) => p.razao_social ?? "",
  codigo_cliente: (p) => Number(p.codigo_cliente) || p.codigo_cliente || "",
  cidade: (p) => `${p.estado ?? ""} ${p.cidade ?? ""}`,
  valor: (p) => Number(p.valor) || 0,
  tipo: (p) => p.tipo ?? "",
  vendedor: (p) => p.vendedor?.nome ?? "",
  responsavel: (p) => nomeResponsavel(p.responsavel),
  prioridade: (p) => ORDEM_PRIORIDADE.indexOf(p.prioridade),
  status: (p) => ORDEM_STATUS.indexOf(p.status_pipeline),
  checklist: (p) => {
    const { validados, total } = progressoChecklist(p);
    return total ? validados / total : 0;
  },
  created_at: (p) => p.created_at,
  updated_at: (p) => p.updated_at,
};

export type Ordem = { chave: Chave; asc: boolean };

export function ordenar(pedidos: Pedido[], { chave, asc }: Ordem) {
  const val = VALOR_ORDEM[chave];
  const cmp = (a: string | number, b: string | number) =>
    typeof a === "number" && typeof b === "number"
      ? a - b
      : String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" });
  return [...pedidos].sort((a, b) => cmp(val(a), val(b)) * (asc ? 1 : -1));
}

/** Valores distintos de um campo, para montar os filtros. */
export const distintos = (pedidos: Pedido[], campo: (p: Pedido) => string | null | undefined) =>
  [...new Set(pedidos.map(campo).filter((v): v is string => !!v))].sort((a, b) =>
    a.localeCompare(b, "pt-BR", { numeric: true }),
  );

export const COLUNAS_PLANILHA: Coluna[] = [
  { titulo: "Pedido", largura: 10 },
  { titulo: "Empresa", largura: 9 },
  { titulo: "Razão social", largura: 36 },
  { titulo: "CNPJ", largura: 20 },
  { titulo: "Cód. cliente", largura: 12 },
  { titulo: "Cidade", largura: 20 },
  { titulo: "UF", largura: 5 },
  { titulo: "Valor", largura: 15, formato: "moeda" },
  { titulo: "Operação", largura: 12 },
  { titulo: "Prazo (dias)", largura: 11 },
  { titulo: "Vendedor", largura: 24 },
  { titulo: "Responsável", largura: 13 },
  { titulo: "Prioridade", largura: 11 },
  { titulo: "Status", largura: 18 },
  { titulo: "Checklist validado", largura: 12 },
  { titulo: "Itens pendentes", largura: 40 },
  { titulo: "Observação", largura: 36 },
  { titulo: "Entrada no setor", largura: 13, formato: "data" },
  { titulo: "Dias no setor", largura: 11 },
  { titulo: "Cadastro", largura: 17, formato: "dataHora" },
  { titulo: "Última atualização", largura: 17, formato: "dataHora" },
];

export function linhaPlanilha(p: Pedido): Celula[] {
  const { validados, total } = progressoChecklist(p);
  const pendentes = itensAtuais(p.checklist ?? [])
    .filter((c) => c.obrigatorio && !c.validado)
    .map((c) => c.item)
    .join(", ");
  return [
    Number(p.numero_pedido) || p.numero_pedido,
    p.empresa,
    p.razao_social,
    p.cnpj,
    p.codigo_cliente,
    p.cidade,
    p.estado,
    Number(p.valor),
    p.tipo,
    p.prazo_dias ?? null,
    p.vendedor?.nome,
    nomeResponsavel(p.responsavel),
    nomePrioridade(p.prioridade),
    STATUS_LABEL[p.status_pipeline] ?? p.status_pipeline,
    total ? `${validados}/${total}` : "",
    pendentes,
    p.observacao,
    p.data_entrada_setor ? new Date(`${p.data_entrada_setor}T12:00:00`) : null,
    p.data_entrada_setor ? diasNoSetor(p) : null,
    new Date(p.created_at),
    new Date(p.updated_at),
  ];
}
