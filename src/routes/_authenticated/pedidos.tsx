import { createFileRoute } from "@tanstack/react-router";
// Importe aqui o componente que renderiza os pedidos (ou sua listagem/kanban de pedidos)
// Exemplo: import { PedidosView } from "@/components/PedidosView"; 

export const Route = createFileRoute("/_authenticated/pedidos")({
  component: PedidosPageRoute,
});

function PedidosPageRoute() {
  return (
    <div className="p-6">
      {/* Insira aqui o componente ou conteúdo da tabela/cards de pedidos em aberto */}
      <h1 className="text-2xl font-bold mb-4">Pedidos em aberto</h1>
      {/* <PedidosView /> */}
    </div>
  );
}
