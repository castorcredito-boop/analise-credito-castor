import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatarCnpj, limparCnpj } from "@/lib/cnpj";
import { brl } from "@/lib/rules";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type Pedido } from "@/types";

type Anterior = Pick<
  Pedido,
  | "id"
  | "numero_pedido"
  | "empresa"
  | "valor"
  | "status_pipeline"
  | "observacao"
  | "created_at"
  | "data_entrada_setor"
>;

const COR_STATUS: Record<string, string> = {
  liberado: "bg-success-soft text-success-ink",
  negado: "bg-danger-soft text-destructive",
};

const dataBr = (d: string) =>
  new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("pt-BR");

/** Pedidos anteriores do mesmo cliente, achados pelo CNPJ ou pelo código do cliente. */
export function HistoricoCliente({
  cnpj,
  codigo,
  excluirId,
}: {
  cnpj: string | null | undefined;
  codigo: string | null | undefined;
  excluirId?: string;
}) {
  const [lista, setLista] = useState<Anterior[] | null>(null);
  const [carregando, setCarregando] = useState(false);

  const digitos = limparCnpj(cnpj ?? "");
  const cod = (codigo ?? "").trim();
  const temCnpj = digitos.length === 14;

  useEffect(() => {
    if (!temCnpj && !cod) {
      setLista(null);
      return;
    }
    let cancelado = false;
    const t = setTimeout(async () => {
      setCarregando(true);
      const q = (v: string) => `"${v.replace(/"/g, "")}"`;
      const condicoes = [
        ...(temCnpj ? [`cnpj.eq.${q(formatarCnpj(digitos))}`, `cnpj.eq.${q(digitos)}`] : []),
        ...(cod ? [`codigo_cliente.eq.${q(cod)}`] : []),
      ];
      let consulta = supabase
        .from("pedidos")
        .select(
          "id, numero_pedido, empresa, valor, status_pipeline, observacao, created_at, data_entrada_setor",
        )
        .or(condicoes.join(","))
        .order("created_at", { ascending: false })
        .limit(20);
      if (excluirId) consulta = consulta.neq("id", excluirId);
      const { data } = await consulta;
      if (cancelado) return;
      setLista((data ?? []) as Anterior[]);
      setCarregando(false);
    }, 400);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [digitos, temCnpj, cod, excluirId]);

  if (!temCnpj && !cod) return null;

  const conta = (s: string) => (lista ?? []).filter((p) => p.status_pipeline === s).length;
  const emAnalise = (lista ?? []).length - conta("liberado") - conta("negado");

  return (
    <div className="rounded-lg border bg-muted/40 p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
        <History className="h-4 w-4" /> Histórico do cliente
        {carregando && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
      </div>
      {lista && lista.length === 0 && (
        <p className="text-xs text-muted-foreground">Nenhum pedido anterior deste cliente.</p>
      )}
      {lista && lista.length > 0 && (
        <>
          <p className="mb-2 text-xs text-muted-foreground">
            {lista.length === 20 ? "Últimos 20 pedidos" : `${lista.length} pedido(s)`}:{" "}
            {conta("liberado")} liberado(s), {conta("negado")} negado(s), {emAnalise} em análise.
          </p>
          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {lista.map((p) => (
              <li key={p.id} className="rounded-md border bg-card px-2 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                  <span className="font-semibold">
                    #{p.numero_pedido}{" "}
                    <span className="font-normal text-muted-foreground">Emp. {p.empresa}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {dataBr(p.data_entrada_setor ?? p.created_at)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium">{brl(p.valor)}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                      COR_STATUS[p.status_pipeline] ?? "bg-muted text-muted-foreground",
                    )}
                  >
                    {STATUS_LABEL[p.status_pipeline] ?? p.status_pipeline}
                  </span>
                </div>
                {p.observacao && (
                  <p
                    className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground"
                    title={p.observacao}
                  >
                    {p.observacao}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
