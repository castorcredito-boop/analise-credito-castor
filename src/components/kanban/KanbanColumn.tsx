import { useDroppable } from "@dnd-kit/core";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { Pedido, Status } from "@/types";
import { KanbanCard } from "./KanbanCard";

export function KanbanColumn({ id, label, color, pedidos, loading, onOpen }: {
  id: Status; label: string; color: string; pedidos: Pedido[]; loading: boolean; onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div className="flex w-72 shrink-0 flex-col rounded-lg border bg-muted/50">
      <div className={cn("flex items-center justify-between rounded-t-lg px-3 py-2", color)}>
        <span className="text-[13px] font-semibold">{label}</span>
        <span className="rounded-full bg-card px-2 text-xs font-semibold">{pedidos.length}</span>
      </div>
      <div ref={setNodeRef}
        className={cn("flex flex-1 flex-col gap-2 overflow-y-auto p-2 transition-colors", isOver && "bg-col-triagem ring-2 ring-primary/40 ring-inset")}>
        {loading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-lg" />)
          : pedidos.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground/60">Sem pedidos</p>
          : pedidos.map((p) => <KanbanCard key={p.id} pedido={p} onOpen={() => onOpen(p.id)} />)}
      </div>
    </div>
  );
}
