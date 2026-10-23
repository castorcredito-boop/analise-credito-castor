import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Copy, FileText, Mail, Search } from "lucide-react";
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
      { name: "description", content: "Solicitar informações comerciais sobre um cliente." },
    ],
  }),
  component: InformacoesComerciaisPage,
});

type Solicitacao = {
  id: number;
  cnpj: string;
  razao_social: string;
  cidade: string | null;
  uf: string | null;
  criado_em: string;
};

const field =
  "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";

function InformacoesComerciaisPage() {
  const isAdmin = useIsAdmin();
  const [usuario, setUsuario] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [razao, setRazao] = useState("");
  const [fantasia, setFantasia] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [modelo, setModelo] = useState(MODELO_PADRAO);
  const [historico, setHistorico] = useState<Solicitacao[]>([]);
  const [abrirModelo, setAbrirModelo] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user;
      const meta = u?.user_metadata ?? {};
      const nome = String(meta["nome"] ?? meta["name"] ?? "");
      setUsuario(nome || (u?.email ?? "").split("@")[0] || "");
    });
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
    carregarModelo();
    carregarHistorico();
  }, [carregarModelo, carregarHistorico]);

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

  const vars = { razao_social: razao, cnpj: formatarCnpj(cnpj), cidade, uf, usuario };
  const assunto = preencherModelo(modelo.assunto, vars);
  const corpo = preencherModelo(modelo.corpo, vars);
  // Sem destinatários: quem envia escolhe os contatos no próprio programa de e-mail.
  const link = montarMailto([], assunto, corpo);
  const pronto = cnpjValido(cnpj) && razao.trim();
  const longo = link.length > LIMITE_MAILTO;

  async function registrar() {
    const { error } = await db.from("solicitacoes_comerciais").insert({
      cnpj: limparCnpj(cnpj),
      razao_social: razao.trim(),
      cidade: cidade.trim(),
      uf: uf.trim().toUpperCase(),
    });
    if (error) toast.error("O e-mail foi montado, mas não consegui registrar no histórico");
    carregarHistorico();
  }

  async function abrirEmail() {
    if (!pronto) {
      toast.error("Busque o CNPJ do cliente primeiro");
      return;
    }
    if (longo) {
      toast.error("Texto longo demais para abrir direto. Use Copiar texto.");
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
        </section>

        <section className="grid content-start gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">2. E-mail</h2>
          <p className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
            O e-mail abre sem destinatário. Escolha os fornecedores nos seus contatos.
          </p>
          <div className="text-sm">
            <span className="label-caps">Assunto</span>
            <p>{assunto}</p>
          </div>
          <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-background p-3 font-sans text-sm">
            {corpo}
          </pre>
          {longo && (
            <p className="rounded-md bg-warning-soft px-2 py-1 text-xs text-warning-ink">
              O texto ficou longo demais para abrir direto. Use Copiar texto e cole no seu e-mail.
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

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
