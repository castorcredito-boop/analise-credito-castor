import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import { TopBar } from "@/components/layout/TopBar";
import { StatsRow } from "@/components/layout/StatsRow";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { PedidoModal } from "@/components/modals/PedidoModal";
import { NovoPedidoModal } from "@/components/modals/NovoPedidoModal";
import { usePedidos } from "@/hooks/usePedidos";
import { useUserEmail } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { RESPONSAVEIS, type Responsavel } from "@/types";

export const Route = createFileRoute("/_authenticated/kanban")({
  head: () => ({
    meta: [
      { title: "Pedidos — Análise de Crédito" },
      {
        name: "description",
        content: "Quadro de pedidos bloqueados para análise de crédito.",
      },
      {
        property: "og:title",
        content: "Pedidos — Análise de Crédito",
      },
      {
        property: "og:description",
        content: "Quadro de pedidos bloqueados para análise de crédito.",
      },
    ],
  }),
  component: KanbanPage,
});

function normalizar(valor: string | null | undefined) {
  return String(valor ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function KanbanPage() {
  const email = useUserEmail();
  const { pedidos, vendedores, loading, patchLocal, moverStatus, fetchOne } =
    usePedidos();

  const [filtro, setFiltro] = useState<Responsavel | "Todos">("Todos");
  const [busca, setBusca] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);

  const termoBusca = normalizar(busca);

  const visiveis = pedidos.filter((p) => {
    const responsavelConfere =
      filtro === "Todos" || p.responsavel === filtro;

    const buscaConfere =
      !termoBusca ||
      normalizar(p.codigo_cliente).includes(termoBusca) ||
      normalizar(p.numero_pedido).includes(termoBusca);

    return responsavelConfere && buscaConfere;
  });

  const aberto = pedidos.find((p) => p.id === openId) ?? null;

  const chips = [
    { value: "Todos" as const, label: "Todos" },
    ...RESPONSAVEIS,
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        email={email}
        busca={busca}
        onBuscaChange={setBusca}
      />

      <StatsRow pedidos={visiveis} />

      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b bg-muted px-4 py-1.5">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.value}
              onClick={() => setFiltro(c.value)}
              className={cn(
                "rounded-full px-3 py-0.5 text-xs font-medium",
                filtro === c.value
                  ? "bg-foreground text-background"
                  : "border bg-card hover:bg-accent",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {busca.trim() && (
            <span className="text-xs text-muted-foreground">
              {visiveis.length === 1
                ? "1 cartão encontrado"
                : `${visiveis.length} cartões encontrados`}
            </span>
          )}

          <button
            onClick={() => setNovo(true)}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Novo pedido
          </button>
        </div>
      </div>

      <KanbanBoard
        pedidos={visiveis}
        loading={loading}
        onOpen={setOpenId}
        onMove={(p, d) => moverStatus(p, d, email)}
      />

      <PedidoModal
        pedido={aberto}
        onClose={() => setOpenId(null)}
        userEmail={email}
        patchLocal={patchLocal}
        moverStatus={moverStatus}
      />

      <NovoPedidoModal
        open={novo}
        onClose={() => setNovo(false)}
        vendedores={vendedores}
        onCreated={fetchOne}
      />
    </div>
  );
}
