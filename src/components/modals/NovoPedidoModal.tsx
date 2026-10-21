import { useState } from "react";
import toast from "react-hot-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { PRIORIDADES, RESPONSAVEIS, type Vendedor } from "@/types";

const field = "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";

const mascaraCnpj = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
};

const L = ({ children }: { children: React.ReactNode }) => <label className="label-caps mb-1 block">{children}</label>;

export function NovoPedidoModal({ open, onClose, vendedores, onCreated }: {
  open: boolean; onClose: () => void; vendedores: Vendedor[]; onCreated: (id: string) => void;
}) {
  const empty = { empresa: "09", numero_pedido: "", tipo: "Novo", prioridade: "normal", valor: "", vendedor_id: "", cidade: "", estado: "",
    responsavel: "Maiara", razao_social: "", cnpj: "", codigo_cliente: "" };
  const [f, setF] = useState(empty);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const vend = vendedores.find((v) => v.id === f.vendedor_id);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const valor = Number(f.valor.replace(/\./g, "").replace(",", "."));
    if (!f.vendedor_id || isNaN(valor) || valor <= 0) { toast.error("Preencha valor e vendedor"); return; }
    if (f.cnpj && f.cnpj.replace(/\D/g, "").length !== 14) { toast.error("CNPJ deve ter 14 dígitos"); return; }
    setSaving(true);
    const { data, error } = await supabase.from("pedidos").insert({
      empresa: f.empresa, numero_pedido: f.numero_pedido.trim(), tipo: f.tipo, prioridade: f.prioridade, valor,
      vendedor_id: f.vendedor_id, cidade: f.cidade.trim(), estado: f.estado.toUpperCase(), responsavel: f.responsavel,
      razao_social: f.razao_social.trim() || null, cnpj: f.cnpj || null, codigo_cliente: f.codigo_cliente.trim() || null,
    }).select("id").single();
    setSaving(false);
    if (error) { toast.error("Erro ao conectar. Tente novamente."); return; }
    toast.success(`Pedido #${f.numero_pedido} criado com sucesso`);
    onCreated(data.id);
    setF(empty);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-[520px] overflow-y-auto rounded-xl">
        <DialogHeader><DialogTitle>Novo pedido</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3">
          <div><L>Empresa</L><select className={field} value={f.empresa} onChange={set("empresa")}>{["09", "10", "20", "30"].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><L>Nº do Pedido</L><input required className={field} placeholder="652125" value={f.numero_pedido} onChange={set("numero_pedido")} /></div>
          <div><L>Código do cliente</L><input required className={field} placeholder="999999" value={f.codigo_cliente} onChange={set("codigo_cliente")} /></div>
          <div><L>CNPJ</L><input required className={field} placeholder="00.000.000/0000-00" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} /></div>
          <div className="col-span-2"><L>Razão social</L><input required className={field} value={f.razao_social} onChange={set("razao_social")} /></div>
          <div><L>Tipo</L>
            <select className={field} value={f.prioridade} onChange={set("prioridade")}>
              {PRIORIDADES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div><L>Operação</L><select className={field} value={f.tipo} onChange={set("tipo")}><option>Novo</option><option>Renovação</option></select></div>
          <div><L>Valor</L><input required inputMode="decimal" className={field} placeholder="45000,00" value={f.valor} onChange={set("valor")} /></div>
          <div><L>Responsável</L><select className={field} value={f.responsavel} onChange={set("responsavel")}>{RESPONSAVEIS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
          <div className="col-span-2"><L>Vendedor</L>
            <select required className={field} value={f.vendedor_id} onChange={set("vendedor_id")}>
              <option value="">Selecione…</option>
              {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome} — {v.email}</option>)}
            </select>
            {vend && <p className="mt-1 text-xs text-muted-foreground">Os e-mails irão para {vend.email}</p>}
          </div>
          <div><L>Cidade</L><input required className={field} value={f.cidade} onChange={set("cidade")} /></div>
          <div><L>Estado</L><input required maxLength={2} className={`${field} uppercase`} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value.toUpperCase() })} /></div>
          <div className="col-span-2 mt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm hover:bg-accent">Cancelar</button>
            <button disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{saving ? "Criando…" : "Criar pedido"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
