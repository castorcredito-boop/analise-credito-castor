import { useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import type { Vendedor } from "@/types";

const field = "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const CAMPOS_VENDEDOR = "id, nome, nome_completo, email";

/** Confere e arruma os campos: nome = só o primeiro nome, usado no "Olá Eleandro" dos e-mails. */
function validarVendedor(nome: string, nomeCompleto: string, email: string) {
  const n = nome.trim().split(/\s+/)[0] ?? "", c = nomeCompleto.trim().replace(/\s+/g, " "), m = email.trim().toLowerCase();
  if (n.length < 2) { toast.error("Informe o nome (primeiro nome) do vendedor"); return null; }
  if (c.length < 2) { toast.error("Informe o nome completo do vendedor"); return null; }
  if (!emailOk(m)) { toast.error("E-mail do vendedor inválido"); return null; }
  return { nome: n, nome_completo: c, email: m };
}

/** Inclui um vendedor (qualquer usuário pode). Devolve o vendedor criado. */
export async function incluirVendedor(nome: string, nomeCompleto: string, email: string): Promise<Vendedor | null> {
  const v = validarVendedor(nome, nomeCompleto, email);
  if (!v) return null;
  const { data, error } = await supabase.from("vendedores").insert(v).select(CAMPOS_VENDEDOR).single();
  if (error) {
    toast.error(error.code === "23505" ? "Já existe um vendedor com esse e-mail" : "Não foi possível incluir o vendedor");
    return null;
  }
  toast.success("Vendedor incluído");
  return data;
}

/** Formulário curto "não achou? inclua" usado ao escolher o vendedor de um pedido. */
export function NovoVendedorInline({ onCriado, onCancelar }: { onCriado: (v: Vendedor) => void; onCancelar: () => void }) {
  const [nome, setNome] = useState("");
  const [nomeCompleto, setNomeCompleto] = useState("");
  const [email, setEmail] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    const v = await incluirVendedor(nome, nomeCompleto, email);
    setSalvando(false);
    if (v) onCriado(v);
  }
  return (
    <div className="mt-2 grid gap-2 rounded-lg border bg-muted/50 p-2 sm:grid-cols-3">
      <input autoFocus className={field} placeholder="Nome (ex.: Eleandro)" value={nome} onChange={(e) => setNome(e.target.value)} />
      <input className={field} placeholder="Nome completo" value={nomeCompleto} onChange={(e) => setNomeCompleto(e.target.value)} />
      <input className={field} placeholder="email@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }} />
      <div className="flex justify-end gap-1 sm:col-span-3">
        <button type="button" disabled={salvando} onClick={salvar}
          className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">Incluir</button>
        <button type="button" onClick={onCancelar} className="rounded-lg border px-3 py-2 text-sm hover:bg-accent">Cancelar</button>
      </div>
    </div>
  );
}

/** Botão "Vendedores": todos veem a lista e incluem; editar e excluir só o administrador. */
export function VendedoresButton({ onChange }: { onChange?: () => void }) {
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [lista, setLista] = useState<Vendedor[]>([]);
  const [busca, setBusca] = useState("");
  const [edit, setEdit] = useState<Vendedor | null>(null);
  const [nome, setNome] = useState("");
  const [nomeCompleto, setNomeCompleto] = useState("");
  const [email, setEmail] = useState("");
  const [editouOuExcluiu, setEditouOuExcluiu] = useState(false);

  async function carregar() {
    const { data, error } = await supabase.from("vendedores").select(CAMPOS_VENDEDOR).order("nome");
    if (error) { toast.error("Erro ao carregar vendedores"); return; }
    setLista(data ?? []);
  }
  function abrir() { setOpen(true); setBusca(""); limpar(); carregar(); }
  function limpar() { setEdit(null); setNome(""); setNomeCompleto(""); setEmail(""); }
  // Editar/excluir muda o nome nos cartões já carregados: recarrega a página.
  function fechar() { setOpen(false); if (editouOuExcluiu) window.location.reload(); }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) {
      if (await incluirVendedor(nome, nomeCompleto, email)) { limpar(); carregar(); onChange?.(); }
      return;
    }
    const v = validarVendedor(nome, nomeCompleto, email);
    if (!v) return;
    const { data, error } = await supabase.from("vendedores").update(v).eq("id", edit.id).select("id");
    if (error || !data?.length) { toast.error("Somente o administrador pode editar vendedores"); return; }
    toast.success("Vendedor atualizado");
    setEditouOuExcluiu(true); limpar(); carregar();
  }

  async function excluir(v: Vendedor) {
    if (!confirm(`Excluir o vendedor ${v.nome}?`)) return;
    const { error, count } = await supabase.from("vendedores").delete({ count: "exact" }).eq("id", v.id);
    if (error) { toast.error("Vendedor possui pedidos — edite o e-mail em vez de excluir"); return; }
    if (!count) { toast.error("Somente o administrador pode excluir vendedores"); return; }
    toast.success("Vendedor excluído"); setEditouOuExcluiu(true); carregar();
  }

  const t = sem(busca.trim());
  const filtrados = t ? lista.filter((v) => sem(`${v.nome} ${v.nome_completo ?? ""} ${v.email}`).includes(t)) : lista;

  return (
    <>
      <button onClick={abrir} className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent">
        <Users className="h-3.5 w-3.5" /> Vendedores
      </button>
      <Dialog open={open} onOpenChange={(o) => !o && fechar()}>
        <DialogContent className="max-h-[90vh] max-w-[760px] overflow-y-auto rounded-xl">
          <DialogHeader><DialogTitle>Vendedores</DialogTitle></DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input className={`${field} pl-9`} placeholder="Procurar vendedor" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <ul className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border">
            {filtrados.length === 0 && (
              <li className="p-3 text-sm text-muted-foreground">
                {lista.length ? "Nenhum vendedor encontrado. Inclua abaixo." : "Nenhum vendedor cadastrado."}
              </li>
            )}
            {filtrados.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{v.nome}{v.nome_completo && <span className="font-normal text-muted-foreground"> · {v.nome_completo}</span>}</div>
                  <div className="truncate text-xs text-muted-foreground">{v.email}</div>
                </div>
                {isAdmin && (
                  <div className="flex shrink-0 gap-1">
                    <button title="Editar" onClick={() => { setEdit(v); setNome(v.nome); setNomeCompleto(v.nome_completo ?? ""); setEmail(v.email); }} className="rounded-lg border p-1.5 hover:bg-accent"><Pencil className="h-3.5 w-3.5" /></button>
                    <button title="Excluir" onClick={() => excluir(v)} className="rounded-lg border border-destructive p-1.5 text-destructive hover:bg-danger-soft"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div>
            <div className="label-caps mb-1">{edit ? `Editar ${edit.nome}` : "Não achou? Inclua um novo vendedor"}</div>
            <form onSubmit={salvar} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_1.4fr_auto]">
              <input className={field} placeholder="Nome (ex.: Eleandro)" title="Só o primeiro nome: é o que vai no Olá dos e-mails" value={nome} onChange={(e) => setNome(e.target.value)} />
              <input className={field} placeholder="Nome completo" title="Como aparece no painel de Pedidos em aberto" value={nomeCompleto} onChange={(e) => setNomeCompleto(e.target.value)} />
              <input className={field} placeholder="email@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)} />
              <div className="flex gap-1">
                <button className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
                  {edit ? "Salvar" : <><Plus className="h-4 w-4" />Incluir</>}
                </button>
                {edit && <button type="button" onClick={limpar} className="rounded-lg border px-3 py-2 text-sm hover:bg-accent">Cancelar</button>}
              </div>
            </form>
            {!isAdmin && <p className="mt-1 text-xs text-muted-foreground">Para editar ou excluir um vendedor, fale com o administrador.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Escolha do vendedor do pedido, com "não achou? inclua" logo abaixo. */
export function VendedorSelect({ vendedores, value, onChange, onVendedorCriado, className }: {
  vendedores: Vendedor[]; value: string; onChange: (id: string) => void;
  onVendedorCriado: (v: Vendedor) => void; className?: string;
}) {
  const [novo, setNovo] = useState(false);
  const vend = vendedores.find((v) => v.id === value);
  return (
    <>
      <select required className={className ?? field} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione…</option>
        {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome_completo || v.nome} — {v.email}</option>)}
      </select>
      {novo ? (
        <NovoVendedorInline onCancelar={() => setNovo(false)}
          onCriado={(v) => { setNovo(false); onVendedorCriado(v); onChange(v.id); }} />
      ) : (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{vend ? `Os e-mails irão para ${vend.email}` : ""}</span>
          <button type="button" onClick={() => setNovo(true)} className="flex items-center gap-0.5 font-medium text-primary hover:underline">
            <Plus className="h-3 w-3" /> Não achou? Incluir vendedor
          </button>
        </div>
      )}
    </>
  );
}
