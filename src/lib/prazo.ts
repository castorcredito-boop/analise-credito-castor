/** Prazo do pedido no setor de crédito: cores do cartão, tempo na coluna e sugestão de avanço. */
import type { Pedido, Prioridade } from "@/types";

/** O pedido pode ficar no máximo 10 dias corridos no setor. */
export const PRAZO_SETOR_DIAS = 10;
/** Acima disso o tempo na mesma coluna aparece em destaque. */
export const PARADO_ALERTA_DIAS = 2;

export type Faixa = "verde" | "amarelo" | "laranja" | "vermelho";

const finalizado = (p: Pick<Pedido, "status_pipeline">) =>
  p.status_pipeline === "liberado" || p.status_pipeline === "negado";

/** Meia-noite local do dia "AAAA-MM-DD" (ou de um timestamp). */
function dia(v: string | Date) {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [a = 0, m = 1, d = 1] = v.split("-").map(Number);
    return new Date(a, m - 1, d);
  }
  const t = new Date(v);
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
}

/** Dias corridos entre a entrada no setor e hoje (ou a data da decisão, se já foi liberado/negado). */
export function diasNoSetor(
  p: Pick<Pedido, "data_entrada_setor" | "status_pipeline" | "status_desde">,
  agora = new Date(),
) {
  const fim = finalizado(p) && p.status_desde ? p.status_desde : agora;
  return Math.max(
    0,
    Math.round((dia(fim).getTime() - dia(p.data_entrada_setor).getTime()) / 864e5),
  );
}

/** Até 3 dias verde, 4–5 amarelo, 6–7 laranja, 8+ vermelho. Urgente é sempre vermelho; moderado começa no laranja. */
export function faixaPrazo(dias: number, prioridade: Prioridade): Faixa {
  if (prioridade === "urgente") return "vermelho";
  const f: Faixa = dias <= 3 ? "verde" : dias <= 5 ? "amarelo" : dias <= 7 ? "laranja" : "vermelho";
  if (prioridade === "moderado" && (f === "verde" || f === "amarelo")) return "laranja";
  return f;
}

/** Cor do cartão pelo prazo; liberado/negado ficam neutros. */
export function faixaDoPedido(p: Pedido, agora = new Date()): Faixa | null {
  if (finalizado(p)) return null;
  return faixaPrazo(diasNoSetor(p, agora), p.prioridade);
}

/** "há 3 h", "há 1 dia", "há 4 dias" desde que o pedido entrou na coluna atual. */
export function tempoNaColuna(statusDesde: string | null | undefined, agora = new Date()) {
  if (!statusDesde) return { texto: "", parado: false };
  const ms = Math.max(0, agora.getTime() - new Date(statusDesde).getTime());
  const horas = Math.floor(ms / 36e5);
  const dias = Math.floor(ms / 864e5);
  const texto =
    horas < 1
      ? "há menos de 1 h"
      : dias < 1
        ? `há ${horas} h`
        : dias === 1
          ? "há 1 dia"
          : `há ${dias} dias`;
  return { texto, parado: ms > PARADO_ALERTA_DIAS * 864e5 };
}

/** Em preparação com Referências comerciais e Documentos validados: pode ir para Analisando. */
export function prontoParaAnalise(p: Pick<Pedido, "status_pipeline" | "checklist">) {
  if (p.status_pipeline !== "aguardando_info") return false;
  const ok = (nome: string) => p.checklist.some((c) => c.item === nome && c.validado);
  return ok("Referências comerciais") && ok("Documentos");
}

export const plural = (n: number, um: string, varios: string) =>
  n === 1 ? `1 ${um}` : `${n} ${varios}`;

/** Cor do cartão pelos dias no setor (ver faixaPrazo). */
export const FUNDO_FAIXA: Record<Faixa, string> = {
  verde: "bg-success-soft border-success/50",
  amarelo: "bg-warning-soft border-warning/60",
  laranja: "bg-orange-100 border-orange-400",
  vermelho: "bg-danger-soft border-destructive/50",
};
export const SELO_FAIXA: Record<Faixa, string> = {
  verde: "bg-success text-primary-foreground",
  amarelo: "bg-yellow-400 text-black",
  laranja: "bg-orange-500 text-white",
  vermelho: "bg-destructive text-destructive-foreground",
};

/** "20/10" de "2026-10-20". */
export const diaMes = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
