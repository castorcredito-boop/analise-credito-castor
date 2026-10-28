import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { PRIORIDADES, RESPONSAVEIS, type Vendedor } from "@/types";
import { VendedorSelect } from "./VendedoresButton";
import { HistoricoCliente } from "@/components/pedido/HistoricoCliente";
import { buscarCnpj, cnpjValido, limparCnpj, type Empresa } from "@/lib/cnpj";
import { diaLocal } from "@/lib/pedidos-lista";

const field = "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";

export const mascaraCnpj = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
};

const L = ({ children }: { children: React.ReactNode }) => <label className="label-caps mb-1 block">{children}</label>;

export function NovoPedidoModal({ open, onClose, vendedores, onCreated, onVendedorCriado }: {
  open: boolean; onClose: () => void; vendedores: Vendedor[]; onCreated: (id: string) => void;
  onVendedorCriado: (v: Vendedor) => void;
}) {
  const vazio = () => ({ empresa: "09", numero_pedido: "", tipo: "Novo", prioridade: "normal", valor: "", vendedor_id: "", cidade: "", estado: "",
    responsavel: "Maiara", razao_social: "", cnpj: "", codigo_cliente: "", data_entrada_setor: diaLocal(new Date().toISOString()) });
  const [f, setF] = useState(vazio);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof ReturnType<typeof vazio>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  // Consulta o CNPJ na Receita (BrasilAPI) e preenche razão social, cidade e UF.
  const [consulta, setConsulta] = useState<{ status: "buscando" | "ok" | "nao_encontrado"; empresa?: Empresa } | null>(null);
  const ultimo = useRef("");
  const digitos = limparCnpj(f.cnpj);
  useEffect(() => {
    if (digitos.length !== 14 || !cnpjValido(digitos)) {
      setConsulta(null);
      ultimo.current = "";
      return;
    }
    if (ultimo.current === digitos) return;
    ultimo.current = digitos;
    setConsulta({ status: "buscando" });
    buscarCnpj(digitos)
      .catch(() => null)
      .then((empresa) => {
        if (ultimo.current !== digitos) return;
        if (!empresa) { setConsulta({ status: "nao_encontrado" }); return; }
        setConsulta({ status: "ok", empresa });
        setF((x) => ({ ...x, razao_social: empresa.razao_social || x.razao_social,
          cidade: empresa.cidade || x.cidade, estado: (empresa.uf || x.estado).toUpperCase() }));
      });
  }, [digitos]);
  const situacao = consulta?.empresa?.situacao ?? "";
  const ativa = situacao.toUpperCase() === "ATIVA";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const valor = Number(f.valor.replace(/\./g, "").replace(",", "."));
    if (!f.vendedor_id || isNaN(valor) || valor <= 0) { toast.error("Preencha valor e vendedor"); return; }
    if (f.cnpj && f.cnpj.replace(/\D/g, "").length !== 14) { toast.error("CNPJ deve ter 14 dígitos"); return; }
    if (!f.data_entrada_setor) { toast.error("Informe a data de entrada no setor"); return; }
    setSaving(true);
    const { data, error } = await supabase.from("pedidos").insert({
      empresa: f.empresa, numero_pedido: f.numero_pedido.trim(), tipo: f.tipo, prioridade: f.prioridade, valor,
      vendedor_id: f.vendedor_id, cidade: f.cidade.trim(), estado: f.estado.toUpperCase(), responsavel: f.responsavel,
      razao_social: f.razao_social.trim() || null, cnpj: f.cnpj || null, codigo_cliente: f.codigo_cliente.trim() || null,
      data_entrada_setor: f.data_entrada_setor,
    }).select("id").single();
    setSaving(false);
    if (error) { toast.error("Erro ao conectar. Tente novamente."); return; }
    toast.success(`Pedido #${f.numero_pedido} criado com sucesso`);
    onCreated(data.id);
    setF(vazio());
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-[520px] overflow-y-auto rounded-xl">
        <DialogHeader><DialogTitle>Novo pedido</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3">
          <div><L>CNPJ</L><input required autoFocus className={field} placeholder="00.000.000/0000-00" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} /></div>
          <div><L>Código do cliente</L><input required className={field} placeholder="999999" value={f.codigo_cliente} onChange={set("codigo_cliente")} /></div>
          {digitos.length === 14 && !cnpjValido(digitos) && (
            <p className="col-span-2 -mt-1 text-xs text-destructive">CNPJ inválido: confira os dígitos.</p>
          )}
          {consulta?.status === "buscando" && (
            <p className="col-span-2 -mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Consultando CNPJ na Receita…</p>
          )}
          {consulta?.status === "nao_encontrado" && (
            <p className="col-span-2 -mt-1 text-xs text-warning-ink">CNPJ não encontrado na consulta. Preencha os dados à mão.</p>
          )}
          {consulta?.status === "ok" && (ativa ? (
            <p className="col-span-2 -mt-1 flex items-center gap-1 text-xs text-success-ink"><CheckCircle2 className="h-3.5 w-3.5" /> Situação na Receita: ATIVA. Razão social, cidade e UF preenchidas.</p>
          ) : (
            <div className="col-span-2 flex items-start gap-2 rounded-lg border border-destructive bg-danger-soft px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span><b>Atenção: empresa {situacao || "com situação desconhecida"} na Receita</b>
                {consulta.empresa?.data_situacao ? ` desde ${new Date(`${consulta.empresa.data_situacao}T12:00:00`).toLocaleDateString("pt-BR")}` : ""}.
                {" "}Confira antes de seguir com o pedido.</span>
            </div>
          ))}
          <div className="col-span-2"><L>Razão social</L><input required className={field} value={f.razao_social} onChange={set("razao_social")} /></div>
          <div><L>Empresa</L><select className={field} value={f.empresa} onChange={set("empresa")}>{["09", "10", "20", "30"].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><L>Nº do Pedido</L><input required className={field} placeholder="652125" value={f.numero_pedido} onChange={set("numero_pedido")} /></div>
          <div><L>Tipo</L>
            <select className={field} value={f.prioridade} onChange={set("prioridade")}>
              {PRIORIDADES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div><L>Operação</L><select className={field} value={f.tipo} onChange={set("tipo")}><option>Novo</option><option>Renovação</option></select></div>
          <div><L>Valor</L><input required inputMode="decimal" className={field} placeholder="45000,00" value={f.valor} onChange={set("valor")} /></div>
          <div><L>Responsável</L><select className={field} value={f.responsavel} onChange={set("responsavel")}>{RESPONSAVEIS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
          
          <div className="col-span-2">
            <L>Vendedor</L>
            <VendedorSelect 
              vendedores={vendedores} 
              value={f.vendedor_id} 
              onVendedorCriado={onVendedorCriado}
              onChange={(vendedorId) => {
                const idString = typeof vendedorId === "string" ? vendedorId : (vendedorId as any)?.target?.value ?? String(vendedorId ?? "");
                setF((x) => ({ ...x, vendedor_id: idString }));
              }} 
            />
          </div>

          <div><L>Cidade</L><input required className={field} value={f.cidade} onChange={set("cidade")} /></div>
          <div><L>Estado</L><input required maxLength={2} className={`${field} uppercase`} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value.toUpperCase() })} /></div>
          <div><L>Entrada no setor</L><input required type="date" className={field} value={f.data_entrada_setor} onChange={set("data_entrada_setor")} /></div>
          <div className="col-span-2"><HistoricoCliente cnpj={f.cnpj} codigo={f.codigo_cliente} /></div>
          <div className="col-span-2 mt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm hover:bg-accent">Cancelar</button>
            <button disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{saving ? "Criando…" : "Criar pedido"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
