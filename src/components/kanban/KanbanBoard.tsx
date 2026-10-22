import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import toast from "react-hot-toast";
import { COLUMNS, type Pedido, type Status } from "@/types";
import { validarMovimento } from "@/lib/rules";
import { KanbanColumn } from "./KanbanColumn";
import { CardBody } from "./KanbanCard";

export function KanbanBoard({
  pedidos,
  loading,
  onOpen,
  onMove,
}: {
  pedidos: Pedido[];
  loading: boolean;
  onOpen: (id: string) => void;
  onMove: (p: Pedido, destino: Status) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const [active, setActive] = useState<Pedido | null>(null);

  function handleEnd(e: DragEndEvent) {
    setActive(null);

    const p = pedidos.find((x) => x.id === e.active.id);
    const destino = e.over?.id as Status | undefined;

    if (!p || !destino || destino === p.status_pipeline) return;

    const err = validarMovimento(destino, p);

    if (err) {
      toast.error(
        err === "Checklist incompleto"
          ? "Checklist incompleto — valide todos os itens antes de liberar"
          : err,
      );

      if (destino === "negado") onOpen(p.id);
      return;
    }

    onMove(p, destino);
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) =>
        setActive(pedidos.find((x) => x.id === e.active.id) ?? null)
      }
      onDragEnd={handleEnd}
      onDragCancel={() => setActive(null)}
    >
      <div className="flex flex-1 gap-3 overflow-x-auto p-4">
        {COLUMNS.map((c) => (
          <KanbanColumn
            key={c.id}
            {...c}
            loading={loading}
            pedidos={pedidos.filter((p) => p.status_pipeline === c.id)}
            onOpen={onOpen}
          />
        ))}
      </div>

      <DragOverlay>
        {active && <CardBody pedido={active} dragging />}
      </DragOverlay>
    </DndContext>
  );
}
