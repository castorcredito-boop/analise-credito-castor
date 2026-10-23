import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Copy, FileText, Mail, Pencil, Plus, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { db } from "@/lib/db";
import { buscarCnpj, cnpjValido, formatarCnpj, limparCnpj } from "@/lib/cnpj";
import {
  LIMITE_MAILTO,
  MODELO_PADRAO,
  montarMailto,
  preencherModelo,
} from "@/lib/informacoes-comerciais";

export const Route = createFileRoute("/_authenticated/informacoes-comerciais")({
  head: () => ({
    meta: [
      { title: "Informações comerciais — Análise de Crédito" },
      { name: "description", content: "Solicitar informações comerciais aos fornecedores." },
    ],
  }),
  component: InformacoesComerciaisPage,
});

type Fornecedor = { id: number; nome: string; email: string; ativo: boolean };
type Solicitacao = {
  id: number;
  cnpj: string;
  razao_social: string;
  cidade: string | null;
  uf: string | null;
  fornecedores: string[];
  criado_em: string;
};

const field =
  "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function InformacoesComerciaisPage() {
  const isAdmin = useIsAdmin();
  const [usuario, setUsuario] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [razao, setRazao] = useState("");
  const [fantasia, setFantasia] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [modelo, setModelo] = useState(MODELO_PADRAO);
  const [historico, setHistorico] = useState<Solicitacao[]>([]);
  const [abrirFornecedores, setAbrirFornecedores] = useState(false);
  const [abrirModelo, setAbrirModelo] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user;
      const meta = u?.user_metadata ?? {};
      const nome = String(meta["nome"] ?? meta["name"] ?? "");
      setUsuario(nome || (u?.email ?? "").split("@")[0] || "");
    });
  }, []);

  const carregarFornecedores = useCallback(async () => {
    const { data, error } = await db.from("fornecedores").select("*").order("nome");
    if (error) {
      toast.error("Tabelas do painel não encontradas. Rode o SQL do painel no Supabase.");
      return;
    }
    setFornecedores((data ?? []) as Fornecedor[]);
  }, []);

  const carregarModelo = useCallback(async () => {
    const { data } = await db
      .from("configuracoes")
      .select("chave, valor")
      .in("chave", ["email_assunto", "email_corpo"]);
    const m = Object.fromEntries(
      ((data ?? []) as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]),
    );
    setModelo({
      assunto: m["email_assunto"] ?? MODELO_PADRAO.assunto,
      corpo: m["email_corpo"] ?? MODELO_PADRAO.corpo,
    });
  }, []);

  const carregarHistorico = useCallback(async () => {
    const { data } = await db
      .from("solicitacoes_comerciais")
      .select("*")
      .order("criado_em", { ascending: false })
      .limit(50);
    setHistorico((data ?? []) as Solicitacao[]);
  }, []);

  useEffect(() => {
    carregarFornecedores();
    carregarModelo();
    carregarHistorico();
  }, [carregarFornecedores, carregarModelo, carregarHistorico]);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!cnpjValido(cnpj)) {
      toast.error("CNPJ inválido");
      return;
    }
    setBuscando(true);
    const empresa = await buscarCnpj(cnpj).catch(() => null);
    setBuscando(false);
    if (!empresa) {
      toast.error("CNPJ não encontrado agora. Preencha os dados à mão ou tente de novo.");
      return;
    }
    setCnpj(formatarCnpj(empresa.cnpj));
    setRazao(empresa.razao_social);
    setFantasia(empresa.nome_fantasia);
    setCidade(empresa.cidade);
    setUf(empresa.uf);
  }

  const ativos = fornecedores.filter((f) => f.ativo);
  const emails = ativos.filter((f) => marcados.has(f.id)).map((f) => f.email);
  const vars = { razao_social: razao, cnpj: formatarCnpj(cnpj), cidade, uf, usuario };
  const assunto = preencherModelo(modelo.assunto, vars);
  const corpo = preencherModelo(modelo.corpo, vars);
  const link = montarMailto(emails, assunto, corpo);
  const pronto = cnpjValido(cnpj) && razao.trim() && emails.length > 0;
  const longo = link.length > LIMITE_MAILTO;

  async function registrar() {
    const { error } = await db.from("solicitacoes_comerciais").insert({
      cnpj: limparCnpj(cnpj),
      razao_social: razao.trim(),
      cidade: cidade.trim(),
      uf: uf.trim().toUpperCase(),
      fornecedores: emails,
    });
    if (error) toast.error("O e-mail foi montado, mas não consegui registrar no histórico");
    carregarHistorico();
  }

  async function abrirEmail() {
    if (!pronto) {
      toast.error("Busque o CNPJ e marque pelo menos um fornecedor");
      return;
    }
    if (longo) {
      toast.error("Muitos fornecedores para abrir direto. Use Copiar e-mails e Copiar texto.");
      return;
    }
    window.location.href = link;
    await registrar();
  }

  async function copiar(valor: string, msg: string) {
    try {
      await navigator.clipboard.writeText(valor);
      toast.success(msg);
    } catch {
      toast.error("Não consegui copiar. Selecione e copie manualmente.");
    }
  }

  return (
    <>
      <PageHeader titulo="Informações comerciais">
        <button
          onClick={() => setAbrirFornecedores(true)}
          className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent"
        >
          <Users className="h-3.5 w-3.5" /> Fornecedores
        </button>
        {isAdmin && (
          <button
            onClick={() => setAbrirModelo(true)}
            className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent"
          >
            <FileText className="h-3.5 w-3.5" /> Modelo do e-mail
          </button>
        )}
      </PageHeader>

      <main className="mx-auto grid w-full max-w-6xl gap-4 p-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-2">
        <section className="grid content-start gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">1. Cliente</h2>
          <form onSubmit={buscar} className="flex gap-2">
            <input
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              placeholder="CNPJ do cliente"
              className={`${field} font-mono`}
            />
            <button
              disabled={buscando}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <Search className="h-4 w-4" /> {buscando ? "Buscando…" : "Buscar"}
            </button>
          </form>
          <label className="grid gap-1">
            <span className="label-caps">Razão social</span>
            <input value={razao} onChange={(e) => setRazao(e.target.value)} className={field} />
          </label>
          {fantasia && (
            <p className="-mt-2 text-xs text-muted-foreground">Nome fantasia: {fantasia}</p>
          )}
          <div className="grid grid-cols-[1fr_5rem] gap-2">
            <label className="grid gap-1">
              <span className="label-caps">Cidade</span>
              <input value={cidade} onChange={(e) => setCidade(e.target.value)} className={field} />
            </label>
            <label className="grid gap-1">
              <span className="label-caps">UF</span>
              <input
                value={uf}
                maxLength={2}
                onChange={(e) => setUf(e.target.value.toUpperCase())}
                className={field}
              />
            </label>
          </div>

          <h2 className="mt-2 font-semibold">2. Fornecedores</h2>
          {ativos.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum fornecedor cadastrado. Use o botão Fornecedores, no topo.
            </p>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={ativos.length > 0 && ativos.every((f) => marcados.has(f.id))}
                  onChange={(e) =>
                    setMarcados(e.target.checked ? new Set(ativos.map((f) => f.id)) : new Set())
                  }
                />
                Marcar todos ({ativos.length})
              </label>
              <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
                {ativos.map((f) => (
                  <li key={f.id}>
                    <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-accent">
                      <input
                        type="checkbox"
                        checked={marcados.has(f.id)}
                        onChange={(e) => {
                          const n = new Set(marcados);
                          if (e.target.checked) n.add(f.id);
                          else n.delete(f.id);
                          setMarcados(n);
                        }}
                      />
                      <span className="flex-1">{f.nome}</span>
                      <span className="text-xs text-muted-foreground">{f.email}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="grid content-start gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">3. E-mail</h2>
          <div className="text-sm">
            <span className="label-caps">Para (cópia oculta)</span>
            <p className="break-all">
              {emails.length ? (
                emails.join(", ")
              ) : (
                <span className="text-muted-foreground">nenhum fornecedor marcado</span>
              )}
            </p>
          </div>
          <div className="text-sm">
            <span className="label-caps">Assunto</span>
            <p>{assunto}</p>
          </div>
          <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-background p-3 font-sans text-sm">
            {corpo}
          </pre>
          {longo && (
            <p className="rounded-md bg-warning-soft px-2 py-1 text-xs text-warning-ink">
              Com tantos fornecedores o link fica longo demais para abrir direto. Copie os e-mails e
              o texto e cole no seu e-mail.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={abrirEmail}
              disabled={!pronto || longo}
              className="flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Mail className="h-4 w-4" /> Abrir e-mail
            </button>
            <button
              onClick={() => copiar(emails.join("; "), "E-mails copiados")}
              disabled={!emails.length}
              className="flex items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Copy className="h-4 w-4" /> Copiar e-mails
            </button>
            <button
              onClick={async () => {
                await copiar(`${assunto}\n\n${corpo}`, "Texto copiado");
                if (pronto) registrar();
              }}
              disabled={!razao.trim()}
              className="flex items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Copy className="h-4 w-4" /> Copiar texto
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            "Abrir e-mail" usa o programa de e-mail padrão do computador (Outlook, ou Gmail se
            estiver configurado como padrão).
          </p>
        </section>

        <section className="rounded-xl border bg-card p-4 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Últimas solicitações</h2>
          {historico.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma solicitação ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50 text-left">
                  <tr>
                    <th className="px-2 py-1.5">Data</th>
                    <th className="px-2 py-1.5">CNPJ</th>
                    <th className="px-2 py-1.5">Razão social</th>
                    <th className="px-2 py-1.5">Cidade/UF</th>
                    <th className="px-2 py-1.5">Fornecedores</th>
                  </tr>
                </thead>
                <tbody>
                  {historico.map((h) => (
                    <tr key={h.id} className="border-b">
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {new Date(h.criado_em).toLocaleString("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono">
                        {formatarCnpj(h.cnpj)}
                      </td>
                      <td className="px-2 py-1.5">{h.razao_social}</td>
                      <td className="px-2 py-1.5">
                        {h.cidade}/{h.uf}
                      </td>
                      <td className="px-2 py-1.5" title={h.fornecedores.join(", ")}>
                        {h.fornecedores.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <FornecedoresDialog
        open={abrirFornecedores}
        onClose={() => {
          setAbrirFornecedores(false);
          carregarFornecedores();
        }}
        lista={fornecedores}
        recarregar={carregarFornecedores}
      />
      <ModeloDialog
        open={abrirModelo}
        onClose={() => {
          setAbrirModelo(false);
          carregarModelo();
        }}
        atual={modelo}
      />
    </>
  );
}

function FornecedoresDialog({
  open,
  onClose,
  lista,
  recarregar,
}: {
  open: boolean;
  onClose: () => void;
  lista: Fornecedor[];
  recarregar: () => void;
}) {
  const [edit, setEdit] = useState<Fornecedor | null>(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");

  function limpar() {
    setEdit(null);
    setNome("");
    setEmail("");
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const n = nome.trim(),
      m = email.trim().toLowerCase();
    if (n.length < 2) {
      toast.error("Informe o nome");
      return;
    }
    if (!emailOk(m)) {
      toast.error("E-mail inválido");
      return;
    }
    const { error } = edit
      ? await db.from("fornecedores").update({ nome: n, email: m }).eq("id", edit.id)
      : await db.from("fornecedores").insert({ nome: n, email: m });
    if (error) {
      toast.error("Não foi possível salvar");
      return;
    }
    toast.success(edit ? "Fornecedor atualizado" : "Fornecedor cadastrado");
    limpar();
    recarregar();
  }

  async function alternar(f: Fornecedor) {
    const { error } = await db.from("fornecedores").update({ ativo: !f.ativo }).eq("id", f.id);
    if (error) {
      toast.error("Não foi possível alterar");
      return;
    }
    recarregar();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          limpar();
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-[560px] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>Fornecedores</DialogTitle>
        </DialogHeader>
        <form onSubmit={salvar} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input
            placeholder="Nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            className={field}
          />
          <input
            placeholder="E-mail"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
          <button className="flex items-center justify-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
            {edit ? (
              "Salvar"
            ) : (
              <>
                <Plus className="h-4 w-4" /> Incluir
              </>
            )}
          </button>
        </form>
        {edit && (
          <button
            onClick={limpar}
            className="justify-self-start text-xs text-muted-foreground hover:text-foreground"
          >
            Cancelar edição
          </button>
        )}
        <ul className="divide-y rounded-lg border text-sm">
          {lista.length === 0 && (
            <li className="px-3 py-2 text-muted-foreground">Nenhum fornecedor cadastrado.</li>
          )}
          {lista.map((f) => (
            <li
              key={f.id}
              className={`flex items-center gap-2 px-3 py-1.5 ${f.ativo ? "" : "opacity-50"}`}
            >
              <span className="flex-1">
                {f.nome}
                <span className="block text-xs text-muted-foreground">{f.email}</span>
              </span>
              <button
                onClick={() => {
                  setEdit(f);
                  setNome(f.nome);
                  setEmail(f.email);
                }}
                aria-label="Editar"
                className="rounded p-1 text-muted-foreground hover:bg-accent"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => alternar(f)}
                className="rounded border px-2 py-0.5 text-xs hover:bg-accent"
              >
                {f.ativo ? "Desativar" : "Reativar"}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function ModeloDialog({
  open,
  onClose,
  atual,
}: {
  open: boolean;
  onClose: () => void;
  atual: typeof MODELO_PADRAO;
}) {
  const [assunto, setAssunto] = useState(atual.assunto);
  const [corpo, setCorpo] = useState(atual.corpo);

  useEffect(() => {
    if (open) {
      setAssunto(atual.assunto);
      setCorpo(atual.corpo);
    }
  }, [open, atual]);

  async function salvar() {
    const { error } = await db.from("configuracoes").upsert([
      { chave: "email_assunto", valor: assunto },
      { chave: "email_corpo", valor: corpo },
    ]);
    if (error) {
      toast.error("Não foi possível salvar o modelo");
      return;
    }
    toast.success("Modelo salvo");
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-[640px] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>Modelo do e-mail</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Use {"{razao_social}"}, {"{cnpj}"}, {"{cidade}"}, {"{uf}"} e {"{usuario}"}: o sistema
          troca pelos dados do cliente e de quem está enviando.
        </p>
        <label className="grid gap-1">
          <span className="label-caps">Assunto</span>
          <input value={assunto} onChange={(e) => setAssunto(e.target.value)} className={field} />
        </label>
        <label className="grid gap-1">
          <span className="label-caps">Texto</span>
          <textarea
            rows={14}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            className={field}
          />
        </label>
        <div className="flex justify-between gap-2">
          <button
            onClick={() => {
              setAssunto(MODELO_PADRAO.assunto);
              setCorpo(MODELO_PADRAO.corpo);
            }}
            className="rounded-lg border px-3 py-1.5 text-sm hover:bg-accent"
          >
            Voltar ao padrão
          </button>
          <button
            onClick={salvar}
            className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Salvar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
