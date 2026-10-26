import { useDraggable } from "@dnd-kit/core";
import { AlertTriangle, ArrowRight, Clock, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { brl, itensAtuais } from "@/lib/rules";
import {
  diasNoSetor,
  faixaDoPedido,
  plural,
  prontoParaAnalise,
  diaMes,
  FUNDO_FAIXA,
  SELO_FAIXA,
  tempoNaColuna,
} from "@/lib/prazo";
import { ITEM_ABBR, RESPONSAVEIS, STATUS_LABEL, type ChecklistItem, type Pedido } from "@/types";

const pill = (c: ChecklistItem) =>
  c.validado ? "bg-success-soft text-success-ink" : c.recebido ? "bg-warning-soft text-warning-ink" : "bg-pending-soft text-pending-ink";

export function CardBody({ pedido, dragging }: { pedido: Pedido; dragging?: boolean }) {
  const itens = itensAtuais(pedido.checklist);
  const obrig = itens.filter((c) => c.obrigatorio);
  const pct = obrig.length ? obrig.filter((c) => c.validado).length / obrig.length : 0;
  const bar = pct === 1 ? "bg-success" : pct > 0 ? "bg-warning" : "bg-border-strong";
  const resp = RESPONSAVEIS.find((r) => r.value === pedido.responsavel);
  const faixa = faixaDoPedido(pedido);
  const dias = diasNoSetor(pedido);
  const coluna = tempoNaColuna(pedido.status_desde);
  const pronto = prontoParaAnalise(pedido);
  return (
    <div className={cn("relative overflow-hidden rounded-lg border p-3 transition-all hover:border-border-strong hover:shadow-sm",
      faixa ? FUNDO_FAIXA[faixa] : "bg-card", dragging && "rotate-2 opacity-80 shadow-xl")}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">#{pedido.numero_pedido}</span>
        {pedido.prioridade !== "normal" && (
          <span className={cn("flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
            pedido.prioridade === "urgente" ? "bg-destructive text-destructive-foreground" : "bg-warning text-primary-foreground")}>
            <AlertTriangle className="h-3 w-3" />{pedido.prioridade}
          </span>
        )}
        <span className="text-[11px] text-muted-foreground">Emp. {pedido.empresa}</span>
      </div>
      {pedido.razao_social && <div className="mt-0.5 truncate text-[12px] font-medium" title={pedido.razao_social}>{pedido.razao_social}</div>}
      <div className="mt-1 text-[15px] font-semibold">{brl(pedido.valor)}</div>
      <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{pedido.cidade}/{pedido.estado}</span>
        {pedido.codigo_cliente && <span>Cód. {pedido.codigo_cliente}</span>}
      </div>
      {pedido.data_entrada_setor && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-muted-foreground">Entrada no setor {diaMes(pedido.data_entrada_setor)}</span>
          <span title={faixa ? "Dias corridos no setor (prazo de 10 dias)" : "Dias que o pedido ficou no setor"}
            className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 font-bold",
              faixa ? SELO_FAIXA[faixa] : "bg-muted text-muted-foreground")}>
            <Clock className="h-3 w-3" />{plural(dias, "dia", "dias")}
          </span>
        </div>
      )}
      {coluna.texto && (
        <div className={cn("mt-1 text-[11px]", coluna.parado ? "font-semibold text-destructive" : "text-muted-foreground")}>
          {coluna.texto} em {STATUS_LABEL[pedido.status_pipeline]}
        </div>
      )}
      {pronto && (
        <div title="Referências comerciais e Documentos validados"
          className="mt-1.5 flex items-center gap-1 rounded-md border border-success/60 bg-card px-2 py-1 text-[11px] font-semibold text-success-ink">
          <ArrowRight className="h-3 w-3" /> Pronto para Analisando
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-1">
        {itens.map((c) => (
          <span key={c.id} title={`${c.item} — ${c.validado ? "validado" : c.recebido ? "recebido, a validar" : "não recebido"}`}
            className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-semibold", pill(c))}>
            {ITEM_ABBR[c.item] ?? c.item.slice(0, 4).toUpperCase()}
          </span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">{pedido.vendedor?.nome.split(" ")[0]}</span>
        <span title={resp?.label} className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-primary-foreground", resp?.color)}>
          {resp?.label.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-muted">
        <div className={cn("h-full", bar)} style={{ width: `${Math.max(pct, 0.0001) * 100}%` }} />
      </div>
    </div>
  );
}

export function KanbanCard({ pedido, onOpen }: { pedido: Pedido; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: pedido.id });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={onOpen}
      className={cn("cursor-grab active:cursor-grabbing", isDragging && "opacity-30")}>
      <CardBody pedido={pedido} />
    </div>
  );
}
