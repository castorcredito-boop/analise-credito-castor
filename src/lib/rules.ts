import { ITENS_CHECKLIST, type ChecklistItem, type Status } from "@/types";

export const brl = (v: number) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Só os itens do checklist atual, na ordem certa (ignora itens antigos). */
export const itensAtuais = (items: ChecklistItem[]) =>
  ITENS_CHECKLIST.map((n) => items.find((i) => i.item === n)).filter((i): i is ChecklistItem => !!i);

/** Liberar exige todos os obrigatórios VALIDADOS pela analista. */
export const checklistCompleto = (items: ChecklistItem[]) =>
  items.filter((i) => i.obrigatorio).every((i) => i.validado);

/** Itens que ainda precisam ser solicitados ao vendedor (não recebidos). */
export const itensACobrar = (items: ChecklistItem[]) =>
  itensAtuais(items).filter((i) => i.obrigatorio && !i.recebido);

export const motivoValido = (m: string | null | undefined) => (m ?? "").trim().length >= 10;

/** Assunto padrão dos e-mails: "Codigo: 999999 - Razão social: XXXX". */
export const assuntoEmail = (codigo: string | null | undefined, razao: string | null | undefined, numero: string) =>
  codigo || razao ? `Codigo: ${codigo || "-"} - Razão social: ${razao || "-"}` : `Pedido ${numero}`;

/** Returns an error message if moving to `destino` is not allowed, otherwise null. */
export function validarMovimento(
  destino: Status,
  pedido: { motivo_recusa: string | null; checklist: ChecklistItem[] },
): string | null {
  if (destino === "negado" && !motivoValido(pedido.motivo_recusa)) return "Preencha o motivo antes de negar";
  if (destino === "liberado" && !checklistCompleto(pedido.checklist)) return "Checklist incompleto";
  return null;
}

export const COOLDOWN_MS = 60_000;
