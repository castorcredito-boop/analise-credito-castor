import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { supabase } from "@/integrations/supabase/client";
import type { ChecklistItem, Pedido, Status, Vendedor } from "@/types";

const SELECT = "*, vendedor:vendedores(*), checklist(*)";

export function usePedidos() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [vendedores, setVendedores] = useState<Vendedor[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchOne = useCallback(async (id: string) => {
    const { data } = await supabase.from("pedidos").select(SELECT).eq("id", id).maybeSingle();
    if (!data) return;
    setPedidos((prev) => {
      const p = data as unknown as Pedido;
      return prev.some((x) => x.id === p.id) ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
    });
  }, []);

  useEffect(() => {
    (async () => {
      const [p, v] = await Promise.all([
        supabase.from("pedidos").select(SELECT).order("created_at", { ascending: false }),
        supabase.from("vendedores").select("*").order("nome"),
      ]);
      if (p.error || v.error) toast.error("Erro ao conectar. Tente novamente.");
      setPedidos((p.data ?? []) as unknown as Pedido[]);
      setVendedores(v.data ?? []);
      setLoading(false);
    })();

    const channel = supabase
      .channel("board-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setPedidos((prev) => prev.filter((x) => x.id !== id));
        } else if (payload.eventType === "INSERT") {
          fetchOne((payload.new as { id: string }).id);
        } else {
          const n = payload.new as Pedido;
          // Trocou o vendedor: busca de novo para trazer nome e e-mail certos.
          setPedidos((prev) => {
            const atual = prev.find((x) => x.id === n.id);
            if (atual && atual.vendedor_id !== n.vendedor_id) fetchOne(n.id);
            return prev;
          });
          setPedidos((prev) => prev.map((x) => (x.id === n.id ? { ...x, ...n, vendedor: x.vendedor, checklist: x.checklist } : x)));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "checklist" }, (payload) => {
        const c = (payload.new ?? payload.old) as ChecklistItem;
        if (!c?.pedido_id) return;
        setPedidos((prev) => prev.map((x) => {
          if (x.id !== c.pedido_id) return x;
          const exists = x.checklist.some((i) => i.id === c.id);
          return { ...x, checklist: exists ? x.checklist.map((i) => (i.id === c.id ? c : i)) : [...x.checklist, c] };
        }));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchOne]);

  const recarregarVendedores = useCallback(async () => {
    const { data } = await supabase.from("vendedores").select("*").order("nome");
    if (data) setVendedores(data);
  }, []);

  const patchLocal = useCallback((id: string, patch: Partial<Pedido>) => {
    setPedidos((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }, []);

  const moverStatus = useCallback(async (p: Pedido, novo: Status, userEmail: string, extra: Partial<Pedido> = {}) => {
    const anterior = p.status_pipeline;
    patchLocal(p.id, { status_pipeline: novo, ...extra });
    const { error } = await supabase.from("pedidos").update({ status_pipeline: novo, ...stripRel(extra) }).eq("id", p.id);
    if (error) {
      patchLocal(p.id, { status_pipeline: anterior });
      toast.error(error.message || "Erro ao conectar. Tente novamente.");
      return false;
    }
    await supabase.from("historico_status").insert({ pedido_id: p.id, status_anterior: anterior, status_novo: novo, alterado_por: userEmail });
    return true;
  }, [patchLocal]);

  return { pedidos, vendedores, loading, patchLocal, moverStatus, fetchOne, recarregarVendedores };
}

function stripRel(p: Partial<Pedido>) {
  const { vendedor: _v, checklist: _c, ...rest } = p;
  return rest;
}
