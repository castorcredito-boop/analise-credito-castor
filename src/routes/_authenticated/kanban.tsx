import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Download, LayoutGrid, List, Plus } from "lucide-react";
import { TopBar } from "@/components/layout/TopBar";
import { StatsRow } from "@/components/layout/StatsRow";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { PedidoModal } from "@/components/modals/PedidoModal";
import { NovoPedidoModal } from "@/components/modals/NovoPedidoModal";
import { FiltrosLista, PedidosTabela } from "@/components/lista/PedidosTabela";
import { usePedidos } from "@/hooks/usePedidos";
import { useUserEmail } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { baixarXlsx } from "@/lib/planilha";
import { prontoParaAnalise } from "@/lib/prazo";
import {
  COLUNAS_PLANILHA,
  FILTROS_VAZIOS,
  aplicarFiltros,
  confereBusca,
  linhaPlanilha,
  ordenar,
  type Filtros,
  type Ordem,
} from "@/lib/pedidos-lista";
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

type Modo = "quadro" | "lista";
const CHAVE_MODO = "kanban:modo";

function KanbanPage() {
  const email = useUserEmail();
  const { pedidos, vendedores, loading, patchLocal, moverStatus, fetchOne, recarregarVendedores } =
    usePedidos();

  const [filtro, setFiltro] = useState<Responsavel | "Todos">("Todos");
  const [busca, setBusca] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [modo, setModo] = useState<Modo>("quadro");
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<Ordem>({ chave: "created_at", asc: false });

  // Lembra a última visão (quadro ou lista) neste navegador.
  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE_MODO) === "lista") setModo("lista");
    } catch {
      /* sem localStorage: fica no quadro */
    }
  }, []);

  function trocarModo(m: Modo) {
    setModo(m);
    try {
      localStorage.setItem(CHAVE_MODO, m);
    } catch {
      /* ignora */
    }
  }

  const visiveis = pedidos.filter(
    (p) => (filtro === "Todos" || p.responsavel === filtro) && confereBusca(p, busca),
  );
  const lista = ordenar(aplicarFiltros(visiveis, filtros), ordem);
  const mostrados = modo === "lista" ? lista : visiveis;

  function exportar() {
    const agora = new Date();
    const carimbo = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
    baixarXlsx(
      `pedidos-${carimbo}.xlsx`,
      "Pedidos",
      COLUNAS_PLANILHA,
      mostrados.map(linhaPlanilha),
    );
  }

  const aberto = pedidos.find((p) => p.id === openId) ?? null;
  const prontos = pedidos.filter(prontoParaAnalise);

  const chips = [{ value: "Todos" as const, label: "Todos" }, ...RESPONSAVEIS];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        email={email}
        busca={busca}
        onBuscaChange={setBusca}
        onVendedoresChange={recarregarVendedores}
      />

      <StatsRow pedidos={mostrados} />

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
              {mostrados.length === 1
                ? "1 pedido encontrado"
                : `${mostrados.length} pedidos encontrados`}
            </span>
          )}

          <div className="flex rounded-lg border bg-card p-0.5 text-sm">
            {(
              [
                { m: "quadro", label: "Quadro", Icone: LayoutGrid },
                { m: "lista", label: "Lista", Icone: List },
              ] as const
            ).map(({ m, label, Icone }) => (
              <button
                key={m}
                onClick={() => trocarModo(m)}
                aria-pressed={modo === m}
                className={cn(
                  "flex items-center gap-1 rounded-md px-2.5 py-0.5",
                  modo === m ? "bg-foreground text-background" : "hover:bg-accent",
                )}
              >
                <Icone className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>

          <button
            onClick={exportar}
            disabled={loading || mostrados.length === 0}
            title="Baixa os pedidos que estão na tela (com os filtros aplicados) em Excel"
            className="flex items-center gap-1 rounded-lg border bg-card px-3 py-1 text-sm hover:bg-accent disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Exportar planilha
          </button>

          <button
            onClick={() => setNovo(true)}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Novo pedido
          </button>
        </div>
      </div>

      {prontos.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-success-soft px-4 py-1.5 text-sm text-success-ink">
          <ArrowRight className="h-4 w-4 shrink-0" />
          <span>
            <b>Janne e Maiara:</b>{" "}
            {prontos.length === 1
              ? "1 pedido em Em preparação já tem referências comerciais e documentos validados e pode ir para Analisando:"
              : `${prontos.length} pedidos em Em preparação já têm referências comerciais e documentos validados e podem ir para Analisando:`}
          </span>
          {prontos.map((p) => (
            <button
              key={p.id}
              onClick={() => setOpenId(p.id)}
              className="rounded-full border border-success/60 bg-card px-2 py-0.5 text-xs font-semibold hover:bg-accent"
            >
              #{p.numero_pedido}
            </button>
          ))}
        </div>
      )}

      {modo === "lista" ? (
        <>
          <FiltrosLista
            todos={pedidos}
            vendedores={vendedores}
            filtros={filtros}
            onChange={setFiltros}
          />
          <PedidosTabela
            pedidos={lista}
            loading={loading}
            ordem={ordem}
            onOrdem={setOrdem}
            onOpen={setOpenId}
          />
        </>
      ) : (
        <KanbanBoard
          pedidos={visiveis}
          loading={loading}
          onOpen={setOpenId}
          onMove={(p, d) => moverStatus(p, d)}
        />
      )}

      <PedidoModal
        pedido={aberto}
        onClose={() => setOpenId(null)}
        patchLocal={patchLocal}
        moverStatus={moverStatus}
        vendedores={vendedores}
        onVendedorCriado={recarregarVendedores}
      />

      <NovoPedidoModal
        open={novo}
        onClose={() => setNovo(false)}
        vendedores={vendedores}
        onCreated={fetchOne}
        onVendedorCriado={recarregarVendedores}
      />
    </div>
  );
}
