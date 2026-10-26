import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { STATUS_LABEL, type Pedido, type Status } from "@/types";

type Evento = {
  id: string;
  status_anterior: string;
  status_novo: string;
  alterado_por: string;
  alterado_em: string;
};

const dataHora = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const nomeStatus = (s: string) => STATUS_LABEL[s as Status] ?? s;

/** Duração legível entre dois instantes: "3 h", "2 dias". */
function duracao(de: string, ate: string) {
  const ms = Math.max(0, new Date(ate).getTime() - new Date(de).getTime());
  const dias = Math.floor(ms / 864e5);
  if (dias >= 1) return dias === 1 ? "1 dia" : `${dias} dias`;
  const h = Math.floor(ms / 36e5);
  return h < 1 ? "menos de 1 h" : `${h} h`;
}

/** Trocas de coluna do pedido, da entrada até hoje, com quem moveu e quanto tempo ficou em cada coluna. */
export function LinhaDoTempo({ pedido }: { pedido: Pedido }) {
  const [eventos, setEventos] = useState<Evento[]>([]);

  useEffect(() => {
    let cancelado = false;
    supabase
      .from("historico_status")
      .select("id, status_anterior, status_novo, alterado_por, alterado_em")
      .eq("pedido_id", pedido.id)
      .order("alterado_em")
      .then(({ data }) => {
        if (!cancelado) setEventos((data ?? []) as Evento[]);
      });
    return () => {
      cancelado = true;
    };
  }, [pedido.id, pedido.status_pipeline]);

  const inicio = pedido.created_at;

  return (
    <ol className="space-y-2 border-l pl-4 text-xs">
      <li className="relative">
        <span className="absolute -left-[21.5px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
        <div className="font-medium">
          Entrada no setor em{" "}
          {new Date(`${pedido.data_entrada_setor}T12:00:00`).toLocaleDateString("pt-BR")}
        </div>
        <div className="text-muted-foreground">Cadastrado em {dataHora(inicio)}</div>
      </li>
      {eventos.map((e, i) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[21.5px] top-1 h-2.5 w-2.5 rounded-full bg-border-strong" />
          <div className="font-medium">
            {nomeStatus(e.status_anterior)} → {nomeStatus(e.status_novo)}
          </div>
          <div className="text-muted-foreground">
            {dataHora(e.alterado_em)} · {e.alterado_por} · ficou{" "}
            {duracao(eventos[i - 1]?.alterado_em ?? inicio, e.alterado_em)} em{" "}
            {nomeStatus(e.status_anterior)}
          </div>
        </li>
      ))}
    </ol>
  );
}
