import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";

type V = { id: string; nome: string; email: string };
const field = "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Componente seletor de vendedor usado nos modais de pedido */
export function VendedorSelect({
  value,
  onChange,
  onValueChange,
  vendedores,
  className,
  required,
  disabled,
  placeholder = "Selecione o vendedor…",
  ...props
}: {
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onValueChange?: (val: string) => void;
  vendedores?: { id: string; nome: string; email?: string }[];
  className?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  [key: string]: any;
}) {
  const [lista, setLista] = useState<{ id: string; nome: string; email?: string }[]>(vendedores ?? []);

  useEffect(() => {
    if (vendedores && vendedores.length > 0) {
      setLista(vendedores);
      return;
    }
    supabase
      .from("vendedores")
      .select("id, nome, email")
      .order("nome")
      .then(({ data }) => {
        if (data) setLista(data);
      });
  }, [vendedores]);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    if (onValueChange) onValueChange(val);
    if (onChange) onChange(e);
  };

  return (
    <select
      value={value ?? ""}
      onChange={handleChange}
      required={required}
      disabled={disabled}
      className={className ?? field}
      {...props}
    >
      <option value="">{placeholder}</option>
      {lista.map((v) => (
        <option key={v.id} value={v.id}>
          {v.nome} {v.email ? `— ${v.email}` : ""}
        </option>
      ))}
    </select>
  );
}

/** Botão "Vendedores" visível para todos os usuários autenticados */
export function VendedoresButton() {
  const [open, setOpen] = useState(false);
  const [lista, setLista] = useState<V[]>([]);
  const [edit, setEdit] = useState<V | null>(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [mudou, setMudou] = useState(false);

  async function carregar() {
    const { data, error } = await supabase
      .from("vendedores")
      .select("id, nome, email")
      .order("nome");
    if (error) {
      toast.error("Erro ao carregar vendedores");
      return;
    }
    setLista(data ?? []);
  }

  function abrir() {
    setOpen(true);
    limpar();
    carregar();
  }

  function limpar() {
    setEdit(null);
    setNome("");
    setEmail("");
  }

  function fechar() {
    setOpen(false);
    if (mudou) window.location.reload();
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    const m = email.trim().toLowerCase();
    if (n.length < 2) {
      toast.error("Informe o nome");
      return;
    }
    if (!emailOk(m)) {
      toast.error("E-mail inválido");
      return;
    }

    const { error } = edit
      ? await supabase.from("vendedores").update({ nome: n, email: m }).eq("id", edit.id)
      : await supabase.from("vendedores").insert({ nome: n, email: m });

    if (error) {
      toast.error("Não foi possível salvar");
      return;
    }

    toast.success(edit ? "Vendedor atualizado" : "Vendedor cadastrado");
    setMudou(true);
    limpar();
    carregar();
  }

  async function excluir(v: V) {
    if (!confirm(`Excluir o vendedor ${v.nome}?`)) return;
    const { error } = await supabase.from("vendedores").delete().eq("id", v.id);
    if (error) {
      toast.error("Vendedor possui pedidos vinculados — edite o e-mail em vez de excluir");
      return;
    }
    toast.success("Vendedor excluído");
    setMudou(true);
    carregar();
  }

  return (
    <>
      <button
        onClick={abrir}
        type="button"
        className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent"
      >
        <Users className="h-3.5 w-3.5" /> Vendedores
      </button>

      <Dialog open={open} onOpenChange={(o) => !o && fechar()}>
        <DialogContent className="max-h-[90vh] max-w-[560px] overflow-y-auto rounded-xl">
          <DialogHeader>
            <DialogTitle>Vendedores</DialogTitle>
          </DialogHeader>

          <form onSubmit={salvar} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              className={field}
              placeholder="Nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
            <input
              className={field}
              placeholder="email@empresa.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="flex gap-1">
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
              >
                {edit ? "Salvar" : <><Plus className="h-4 w-4" />Adicionar</>}
              </button>
              {edit && (
                <button
                  type="button"
                  onClick={limpar}
                  className="rounded-lg border px-3 py-2 text-sm hover:bg-accent"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <ul className="mt-2 divide-y rounded-lg border">
            {lista.length === 0 && (
              <li className="p-3 text-sm text-muted-foreground">Nenhum vendedor cadastrado.</li>
            )}
            {lista.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{v.nome}</div>
                  <div className="truncate text-xs text-muted-foreground">{v.email}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    title="Editar"
                    onClick={() => {
                      setEdit(v);
                      setNome(v.nome);
                      setEmail(v.email);
                    }}
                    className="rounded-lg border p-1.5 hover:bg-accent"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Excluir"
                    onClick={() => excluir(v)}
                    className="rounded-lg border border-destructive p-1.5 text-destructive hover:bg-danger-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
