export type Status = "triagem" | "aguardando_info" | "alcada_1" | "alcada_2" | "liberado" | "negado";
export type Responsavel = "Maiara" | "Janne" | "Rafael" | "Gerencia";
export type Prioridade = "normal" | "moderado" | "urgente";

/** nome = primeiro nome (usado nos e-mails); nome_completo = como aparece no painel de Pedidos em aberto. */
export interface Vendedor { id: string; nome: string; email: string; nome_completo?: string | null }
export interface ChecklistItem {
  id: string; pedido_id: string; item: string; obrigatorio: boolean;
  recebido: boolean; recebido_em?: string | null;
  validado: boolean; validado_em?: string | null;
  ordem?: number; cobrado_em: string | null; status?: string;
}
export interface Pedido {
  id: string; empresa: string; numero_pedido: string; tipo: string; valor: number;
  prazo_dias?: number; vendedor_id: string; cidade: string; estado: string;
  responsavel: Responsavel; status_pipeline: Status; motivo_recusa: string | null;
  historico_contraproposta: string | null; created_at: string; updated_at: string;
  prioridade: Prioridade; razao_social: string | null; cnpj: string | null;
  codigo_cliente: string | null; observacao: string | null;
  /** AAAA-MM-DD: dia em que o pedido chegou ao setor (prazo de 10 dias corridos a partir dele). */
  data_entrada_setor: string;
  /** Quando o pedido entrou na coluna atual. */
  status_desde: string;
  vendedor?: Vendedor | null | undefined; checklist: ChecklistItem[];
}

export const COLUMNS: { id: Status; label: string; short: string; color: string }[] = [
  { id: "triagem", label: "Entrada / Triagem", short: "Triagem", color: "bg-col-triagem" },
  { id: "aguardando_info", label: "Em preparação", short: "Em preparação", color: "bg-col-info" },
  { id: "alcada_1", label: "Analisando", short: "Analisando", color: "bg-col-a1" },
  { id: "alcada_2", label: "Gerência/Direção", short: "Gerência/Direção", color: "bg-col-a2" },
  { id: "liberado", label: "Liberado", short: "Liberado", color: "bg-col-lib" },
  { id: "negado", label: "Negado", short: "Negado", color: "bg-col-neg" },
];
export const STATUS_LABEL = Object.fromEntries(COLUMNS.map((c) => [c.id, c.label])) as Record<Status, string>;
export const RESPONSAVEIS: { value: Responsavel; label: string; color: string }[] = [
  { value: "Maiara", label: "Maiara", color: "bg-av-maiara" },
  { value: "Janne", label: "Janne", color: "bg-av-janne" },
  { value: "Rafael", label: "Rafael", color: "bg-av-rafael" },
  { value: "Gerencia", label: "Gerência", color: "bg-av-gerencia" },
];
export const PRIORIDADES: { value: Prioridade; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "moderado", label: "Moderado" },
  { value: "urgente", label: "Urgente" },
];
export const ITENS_CHECKLIST = [
  "Referências comerciais",
  "Banco",
  "Documentos",
  "Notas fiscais",
  "Instrumento particular de fiança",
  "Parecer comercial do vendedor",
] as const;
export const ITEM_ABBR: Record<string, string> = {
  "Referências comerciais": "REF", Banco: "BANC", Documentos: "DOCS", "Notas fiscais": "NF",
  "Instrumento particular de fiança": "FIAN", "Parecer comercial do vendedor": "PAREC",
};
