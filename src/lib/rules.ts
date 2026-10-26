import { ITENS_CHECKLIST, type ChecklistItem, type Status } from "@/types";

export const brl = (v: number) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Só os itens do checklist atual, na ordem certa (ignora itens antigos). */
export const itensAtuais = (items: ChecklistItem[]) =>
  ITENS_CHECKLIST.map((n) => items.find((i) => i.item === n)).filter((i): i is ChecklistItem => !!i);

/** Todos os obrigatórios VALIDADOS pela analista (informativo: não impede liberar). */
export const checklistCompleto = (items: ChecklistItem[]) =>
  items.filter((i) => i.obrigatorio).every((i) => i.validado);

/** Itens que ainda precisam ser solicitados ao vendedor (não recebidos). */
export const itensACobrar = (items: ChecklistItem[]) =>
  itensAtuais(items).filter((i) => i.obrigatorio && !i.recebido);

/** Assunto padrão dos e-mails: "Codigo: 999999 - Razão social: XXXX". */
export const assuntoEmail = (codigo: string | null | undefined, razao: string | null | undefined, numero: string) =>
  codigo || razao ? `Codigo: ${codigo || "-"} - Razão social: ${razao || "-"}` : `Pedido ${numero}`;

/** Liberado ou negado: dados e checklist ficam bloqueados (volte o cartão de coluna para corrigir). */
export const pedidoBloqueado = (status: Status) => status === "liberado" || status === "negado";

export const COOLDOWN_MS = 60_000;
