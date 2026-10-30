import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Download, Network, Printer, Table2, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { dataBR } from "@/lib/dashboard";
import {
  empresaNova,
  formatarCnpj,
  formatarEntradaCnpjs,
  limparCnpj,
  type Empresa,
} from "@/lib/cnpj";
import { MAX_CNPJS, type Forca, type ResultadoLigacoes } from "@/lib/ligacoes";

export const Route = createFileRoute("/_authenticated/cnpjs")({
  head: () => ({
    meta: [
      { title: "CNPJs — Análise de Crédito" },
      { name: "description", content: "Ligações entre empresas pelo CNPJ." },
    ],
  }),
  component: CnpjsPage,
});

/** Mermaid carregada do CDN só quando a página precisa desenhar o fluxograma. */
const MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mermaidPromise: Promise<any> | null = null;
function carregarMermaid() {
  mermaidPromise ??= import(/* @vite-ignore */ MERMAID_CDN).then((m) => {
    m.default.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "neutral",
      flowchart: { htmlLabels: true, curve: "basis" },
    });
    return m.default;
  });
  return mermaidPromise;
}

const COR_FORCA: Record<Forca, string> = {
  forte: "border-l-red-600",
  media: "border-l-amber-500",
  fraca: "border-l-sky-500",
};
const NOME_FORCA: Record<Forca, string> = { forte: "forte", media: "média", fraca: "fraca" };
const data = (v: string | null) => (v ? dataBR(v.slice(0, 10)) : "");
const endereco = (e: Empresa) =>
  [
    [e.logradouro, e.numero, e.complemento].filter(Boolean).join(", "),
    e.bairro,
    `${e.cidade}/${e.uf}`,
    e.cep,
  ]
    .filter(Boolean)
    .join(" - ");

function CnpjsPage() {
  const [entrada, setEntrada] = useState("");
  const [rodando, setRodando] = useState(false);
  const [res, setRes] = useState<ResultadoLigacoes | null>(null);
  const [dados, setDados] = useState(false);
  const [erroDesenho, setErroDesenho] = useState("");
  const diagrama = useRef<HTMLDivElement>(null);

  const cnpjs = [...new Set(entrada.split(/\n/).map(limparCnpj).filter(Boolean))];

  async function consultar() {
    if (!cnpjs.length) {
      toast.error("Informe pelo menos um CNPJ");
      return;
    }
    if (cnpjs.length > MAX_CNPJS) {
      toast.error(`Máximo de ${MAX_CNPJS} CNPJs por consulta`);
      return;
    }
    setRodando(true);
    setRes(null);
    try {
      const { data: s } = await supabase.auth.getSession();
      const r = await fetch("/api/ligacoes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${s.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ cnpjs }),
      });
      const json = await r.json().catch(() => null);
      if (!r.ok) throw new Error(json?.erro ?? "Não foi possível consultar agora");
      setRes(json as ResultadoLigacoes);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível consultar agora");
    } finally {
      setRodando(false);
    }
  }

  // Desenha o fluxograma e faz o SVG ocupar o espaço disponível, sem barra de rolagem.
  useEffect(() => {
    const alvo = diagrama.current;
    if (!alvo) return;
    alvo.innerHTML = "";
    setErroDesenho("");
    if (!res?.empresas.length) return;
    let cancelado = false;
    carregarMermaid()
      .then((m) => m.render(`ligacoes-${Date.now()}`, res.mermaid))
      .then(({ svg }: { svg: string }) => {
        if (cancelado) return;
        alvo.innerHTML = svg;
        const el = alvo.querySelector("svg");
        if (el) {
          el.removeAttribute("height");
          el.setAttribute("width", "100%");
          el.style.maxWidth = "100%";
          el.style.height = "100%";
        }
      })
      .catch(
        () =>
          !cancelado &&
          setErroDesenho(
            "Não foi possível desenhar o fluxograma (sem acesso ao CDN da Mermaid?). Os tópicos ao lado continuam valendo.",
          ),
      );
    return () => {
      cancelado = true;
    };
  }, [res]);

  function exportar() {
    if (!res) return;
    const cab = [
      "CNPJ",
      "Razão social",
      "Nome fantasia",
      "Situação",
      "Data da situação",
      "Fundação",
      "Endereço",
      "Telefone",
      "E-mail",
      "CNAE principal",
      "Quadro social",
    ];
    const linhas = res.empresas.map((e) => [
      formatarCnpj(e.cnpj),
      e.razao_social,
      e.nome_fantasia,
      e.situacao,
      data(e.data_situacao),
      data(e.fundacao),
      endereco(e),
      e.telefone,
      e.email,
      e.cnae_principal,
      e.socios.map((s) => `${s.nome} (${s.qualificacao})`).join(" | "),
    ]);
    const csv = [cab, ...linhas]
      .map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cnpjs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const comItens = res?.topicos.filter((t) => t.itens.length) ?? [];
  const semItens = res?.topicos.filter((t) => !t.itens.length) ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col print:h-auto">
      <style>{`@media print {
        @page { size: A4 landscape; margin: 8mm; }
        nav, header { display: none !important; }
        html, body { height: auto !important; overflow: visible !important; }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }`}</style>
      <PageHeader titulo="CNPJs">
        <button
          disabled={!res}
          onClick={() => window.print()}
          className="flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:bg-accent disabled:opacity-50"
        >
          <Printer className="h-3.5 w-3.5" /> Imprimir
        </button>
      </PageHeader>

      <main className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3 print:block print:overflow-visible print:p-0">
        <aside className="flex w-64 shrink-0 flex-col gap-2 print:hidden">
          <label className="label-caps" htmlFor="cnpjs">
            CNPJs (até {MAX_CNPJS}, um por linha)
          </label>
          <textarea
            id="cnpjs"
            value={entrada}
            onChange={(e) => setEntrada(formatarEntradaCnpjs(e.target.value))}
            placeholder={"67.949.557/0001-44\n43.664.799/0001-23"}
            className="min-h-0 flex-1 resize-none rounded-lg border bg-background px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring/30"
          />
          <div className="text-xs text-muted-foreground">{cnpjs.length} CNPJ(s)</div>
          <button
            disabled={rodando}
            onClick={consultar}
            className="flex items-center justify-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Network className="h-4 w-4" />{" "}
            {rodando ? `Consultando ${cnpjs.length} CNPJ(s)…` : "Ver ligações"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={!res?.empresas.length}
              onClick={() => setDados(true)}
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
            >
              <Table2 className="h-3.5 w-3.5" /> Dados
            </button>
            <button
              disabled={!res?.empresas.length}
              onClick={exportar}
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
          <button
            disabled={rodando}
            onClick={() => {
              setEntrada("");
              setRes(null);
            }}
            className="flex items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" /> Limpar
          </button>
          <div className="space-y-1 rounded-lg border bg-card p-2 text-[11px] text-muted-foreground">
            <div className="font-semibold text-foreground">Linhas do fluxograma</div>
            <Legenda estilo="3px solid" texto="Sócio, empresa sócia, matriz e filial" />
            <Legenda estilo="1.5px solid" texto="Parentesco, nomes parecidos" />
            <Legenda estilo="2px dashed" texto="Endereço" />
            <Legenda estilo="2px dotted" texto="Telefone ou e-mail" />
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col gap-3 print:block">
          <div className="hidden print:mb-2 print:block">
            <div className="text-base font-semibold">Ligações entre empresas</div>
            <div className="text-xs">
              {new Date().toLocaleString("pt-BR")} · {res?.empresas.length ?? 0} empresa(s)
              consultada(s)
            </div>
          </div>

          <div className="relative flex min-h-0 flex-[3] items-center justify-center rounded-xl border bg-card p-2 print:h-[115mm] print:break-inside-avoid">
            {!res && !rodando && (
              <p className="text-sm text-muted-foreground">
                Informe os CNPJs e clique em <b>Ver ligações</b>.
              </p>
            )}
            {rodando && <p className="text-sm text-muted-foreground">Consultando a Receita…</p>}
            {res && !res.empresas.length && (
              <p className="text-sm text-muted-foreground">Nenhum CNPJ pôde ser consultado.</p>
            )}
            {erroDesenho && <p className="text-sm text-destructive">{erroDesenho}</p>}
            <div
              ref={diagrama}
              className={cn("h-full w-full", !res?.empresas.length && "hidden")}
            />
          </div>

          {res && (
            <div className="min-h-0 flex-[2] overflow-auto rounded-xl border bg-card p-3 text-xs print:mt-2 print:overflow-visible">
              <div className="columns-1 gap-4 lg:columns-2 print:columns-2">
                {comItens.map((t) => (
                  <div
                    key={t.tipo}
                    className={cn("mb-2 break-inside-avoid border-l-4 pl-2", COR_FORCA[t.forca])}
                  >
                    <div className="font-semibold">
                      {t.titulo}{" "}
                      <span className="font-normal text-muted-foreground">
                        (ligação {NOME_FORCA[t.forca]})
                      </span>
                    </div>
                    <ul className="list-disc pl-4">
                      {t.itens.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                {res.semLigacao.length > 0 && (
                  <div className="mb-2 break-inside-avoid border-l-4 border-l-slate-300 pl-2">
                    <div className="font-semibold">Empresas sem nenhuma ligação</div>
                    <ul className="list-disc pl-4">
                      {res.semLigacao.map((e) => (
                        <li key={e.cnpj}>
                          {e.razao_social} ({e.cnpj})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {res.naoConsultados.length > 0 && (
                  <div className="mb-2 break-inside-avoid border-l-4 border-l-destructive pl-2">
                    <div className="font-semibold">Não consultados</div>
                    <ul className="list-disc pl-4">
                      {res.naoConsultados.map((e) => (
                        <li key={e.cnpj}>
                          {e.cnpj}: {e.motivo}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {semItens.length > 0 && res.empresas.length > 1 && (
                  <p className="break-inside-avoid text-muted-foreground">
                    Sem ocorrência: {semItens.map((t) => t.titulo.toLowerCase()).join(", ")}.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <Dialog open={dados} onOpenChange={setDados}>
        <DialogContent className="max-h-[90vh] max-w-[95vw] overflow-auto rounded-xl">
          <DialogHeader>
            <DialogTitle>Dados das empresas</DialogTitle>
          </DialogHeader>
          <table className="w-max min-w-full text-xs">
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                {[
                  "CNPJ",
                  "Razão social / fantasia",
                  "Situação",
                  "Fundação",
                  "Endereço",
                  "Telefone",
                  "E-mail",
                  "CNAE principal",
                  "Quadro social",
                ].map((h) => (
                  <th key={h} className="px-2 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {res?.empresas.map((e) => (
                <tr key={e.cnpj} className="border-b align-top">
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono">
                    {formatarCnpj(e.cnpj)}
                    <div className="text-[10px] text-muted-foreground">{e.fonte}</div>
                  </td>
                  <td className="max-w-64 px-2 py-1.5">
                    {e.razao_social}
                    {e.nome_fantasia && (
                      <div className="text-muted-foreground">{e.nome_fantasia}</div>
                    )}
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-2 py-1.5",
                      e.situacao.toUpperCase() !== "ATIVA" && "font-semibold text-destructive",
                    )}
                  >
                    {e.situacao}
                    <div className="text-muted-foreground">{data(e.data_situacao)}</div>
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-2 py-1.5",
                      empresaNova(e) && "font-semibold text-orange-600",
                    )}
                  >
                    {data(e.fundacao)}
                  </td>
                  <td className="max-w-72 px-2 py-1.5">{endereco(e)}</td>
                  <td className="px-2 py-1.5">{e.telefone}</td>
                  <td className="px-2 py-1.5">{e.email}</td>
                  <td className="max-w-64 px-2 py-1.5">{e.cnae_principal}</td>
                  <td className="min-w-56 px-2 py-1.5">
                    {e.socios.length === 0 && <span className="text-muted-foreground">—</span>}
                    {e.socios.map((s) => (
                      <div key={`${s.nome}-${s.documento ?? ""}`}>
                        {s.nome} <span className="text-muted-foreground">({s.qualificacao})</span>
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            Situação diferente de Ativa em vermelho; empresa aberta há menos de 1 ano em laranja.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Legenda({ estilo, texto }: { estilo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="inline-block w-8" style={{ borderTop: `${estilo} #334155` }} />
      {texto}
    </div>
  );
}
