import { brl } from "@/lib/rules";
import type { Pedido } from "@/types";

export function StatsRow({ pedidos }: { pedidos: Pedido[] }) {
  const abertos = pedidos.filter((p) => p.status_pipeline !== "liberado" && p.status_pipeline !== "negado");
  const stats = [
    { label: "Em aberto", value: abertos.length },
    { label: "Valor total", value: brl(abertos.reduce((s, p) => s + Number(p.valor), 0)) },
    { label: "Em preparação", value: pedidos.filter((p) => p.status_pipeline === "aguardando_info").length },
    { label: "Gerência/Direção", value: pedidos.filter((p) => p.status_pipeline === "alcada_2").length },
  ];
  return (
    <div className="grid grid-cols-2 gap-px border-b bg-border md:grid-cols-4">
      {stats.map((s) => (
        <div key={s.label} className="bg-card px-4 py-2.5">
          <div className="label-caps">{s.label}</div>
          <div className="text-lg font-semibold tabular-nums">{s.value}</div>
        </div>
      ))}
    </div>
  );
}
