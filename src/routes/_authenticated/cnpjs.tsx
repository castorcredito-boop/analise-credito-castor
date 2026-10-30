import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import toast from "react-hot-toast";
import { Download, Image as ImageIcon, Network, Printer, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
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
      htmlLabels: false,
      securityLevel: "strict",
      theme: "neutral",
      // Rótulos em SVG puro (sem HTML) para a imagem poder ser convertida em PNG.
      flowchart: { htmlLabels: false, curve: "basis" },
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

/** Colunas do quadro "Dados das empresas" (e do CSV), na ordem pedida. */
const COLUNAS: { titulo: string; valor: (e: Empresa) => string; classe?: string }[] = [
  { titulo: "CNPJ", valor: (e) => formatarCnpj(e.cnpj), classe: "whitespace-nowrap font-mono" },
  { titulo: "Razão Social", valor: (e) => e.razao_social, classe: "min-w-40" },
  { titulo: "Nome Fantasia", valor: (e) => e.nome_fantasia },
  { titulo: "Situação", valor: (e) => e.situacao },
  { titulo: "Fundação", valor: (e) => data(e.fundacao), classe: "whitespace-nowrap" },
  {
    titulo: "Endereço",
    valor: (e) => [e.logradouro, e.complemento].filter(Boolean).join(" - "),
    classe: "min-w-36",
  },
  { titulo: "Nº", valor: (e) => e.numero },
  { titulo: "Bairro", valor: (e) => e.bairro },
  { titulo: "Cidade", valor: (e) => e.cidade },
  { titulo: "UF", valor: (e) => e.uf },
  {
    titulo: "Fone",
    valor: (e) => e.telefone.replace(/ \/ /g, "\n"),
    classe: "whitespace-pre-line",
  },
  { titulo: "E-mail", valor: (e) => e.email, classe: "break-all" },
  { titulo: "CNAE", valor: (e) => e.cnae_principal, classe: "min-w-40" },
];

/** Converte o SVG da Mermaid em PNG com 3x a resolução (boa para zoom e impressão). */
async function svgParaPng(svg: string): Promise<Blob> {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const el = doc.documentElement;
  const [, , w = 800, h = 600] = (el.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  el.setAttribute("width", String(w));
  el.setAttribute("height", String(h));
  el.removeAttribute("style");
  const texto = new XMLSerializer().serializeToString(el);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(texto)}`;
  await img.decode();
  const escala = Math.min(3, 16000 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * escala);
  canvas.height = Math.round(h * escala);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, erro) =>
    canvas.toBlob((b) => (b ? ok(b) : erro(new Error("png"))), "image/png"),
  );
}

/** Página da imagem do fluxograma, aberta numa nova aba: zoom, impressão e download. */
function paginaImagem(url: string, titulo: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title>
<style>
  body{margin:0;font-family:system-ui,sans-serif;background:#f1f5f9}
  .barra{position:sticky;top:0;display:flex;gap:8px;align-items:center;padding:8px 12px;background:#fff;border-bottom:1px solid #e2e8f0}
  .barra a,.barra button{font:inherit;font-size:14px;padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;text-decoration:none;cursor:pointer}
  .barra span{color:#64748b;font-size:13px}
  img{display:block;max-width:100%;margin:12px auto;background:#fff;cursor:zoom-in}
  img.real{max-width:none;cursor:zoom-out}
  @media print{.barra{display:none}body{background:#fff}img{margin:0;max-width:100%!important;max-height:100vh;object-fit:contain}@page{size:A4 landscape;margin:8mm}}
</style></head><body>
<div class="barra"><button onclick="print()">Imprimir</button><a href="${url}" download="fluxograma-cnpjs.png">Baixar PNG</a>
<span>Clique na imagem para ver no tamanho real (ou use Ctrl + roda do mouse para dar zoom).</span></div>
<img src="${url}" alt="Fluxograma das ligações" onclick="this.classList.toggle('real')">
</body></html>`;
}

function CnpjsPage() {
  const [entrada, setEntrada] = useState("");
  const [rodando, setRodando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [res, setRes] = useState<ResultadoLigacoes | null>(null);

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

  /** Gera o fluxograma como imagem PNG em alta resolução e abre numa nova aba. */
  async function gerarFluxograma() {
    if (!res?.empresas.length) return;
    // Abre a aba já no clique (senão o navegador bloqueia como pop-up) e preenche depois.
    const aba = window.open("", "_blank");
    if (!aba) {
      toast.error("O navegador bloqueou a nova aba. Libere pop-ups para este site.");
      return;
    }
    aba.document.write("<p style='font-family:sans-serif;padding:16px'>Gerando o fluxograma…</p>");
    setGerando(true);
    try {
      const m = await carregarMermaid();
      const { svg } = await m.render(`ligacoes-${Date.now()}`, res.mermaid);
      const url = URL.createObjectURL(await svgParaPng(svg));
      aba.document.open();
      aba.document.write(
        paginaImagem(url, `Fluxograma - ${new Date().toLocaleDateString("pt-BR")}`),
      );
      aba.document.close();
    } catch {
      aba.close();
      toast.error("Não foi possível gerar o fluxograma agora. Tente de novo em instantes.");
    } finally {
      setGerando(false);
    }
  }

  function exportar() {
    if (!res) return;
    const cab = [...COLUNAS.map((c) => c.titulo), "Quadro Social"];
    const linhas = res.empresas.map((e) => [
      ...COLUNAS.map((c) => c.valor(e).replace(/\n/g, " / ")),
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
        <aside className="flex w-60 shrink-0 flex-col gap-2 print:hidden">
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
          <button
            disabled={!res?.empresas.length || gerando}
            onClick={gerarFluxograma}
            title="Abre o fluxograma numa nova aba, em imagem de alta resolução, para dar zoom, imprimir ou baixar"
            className="flex items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            <ImageIcon className="h-4 w-4" /> {gerando ? "Gerando…" : "Gerar fluxograma"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={!res?.empresas.length}
              onClick={exportar}
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              disabled={rodando}
              onClick={() => {
                setEntrada("");
                setRes(null);
              }}
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Limpar
            </button>
          </div>
          <div className="space-y-1 rounded-lg border bg-card p-2 text-[11px] text-muted-foreground">
            <div className="font-semibold text-foreground">Linhas do fluxograma</div>
            <Legenda estilo="3px solid" texto="Sócio, empresa sócia, matriz e filial" />
            <Legenda estilo="1.5px solid" texto="Parentesco, nomes parecidos" />
            <Legenda estilo="2px dashed" texto="Endereço" />
            <Legenda estilo="2px dotted" texto="Telefone ou e-mail" />
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto print:block print:overflow-visible">
          <div className="hidden print:mb-2 print:block">
            <div className="text-base font-semibold">Ligações entre empresas</div>
            <div className="text-xs">
              {new Date().toLocaleString("pt-BR")} · {res?.empresas.length ?? 0} empresa(s)
              consultada(s)
            </div>
          </div>

          {!res && (
            <div className="flex flex-1 items-center justify-center rounded-xl border bg-card p-6 text-sm text-muted-foreground">
              {rodando ? (
                "Consultando a Receita…"
              ) : (
                <span>
                  Informe os CNPJs e clique em <b>Ver ligações</b>.
                </span>
              )}
            </div>
          )}

          {res && res.empresas.length > 0 && (
            <div className="shrink-0 rounded-xl border bg-card print:break-inside-avoid">
              <div className="border-b px-3 py-1.5 text-xs font-semibold">Dados das empresas</div>
              <table className="w-full text-[11px]">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    {[...COLUNAS.map((c) => c.titulo), "Quadro Social"].map((h) => (
                      <th key={h} className="px-1.5 py-1 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {res.empresas.map((e) => (
                    <tr key={e.cnpj} className="border-t align-top">
                      {COLUNAS.map((c) => (
                        <td
                          key={c.titulo}
                          className={cn(
                            "px-1.5 py-1",
                            c.classe,
                            c.titulo === "Situação" &&
                              e.situacao.toUpperCase() !== "ATIVA" &&
                              "font-semibold text-destructive",
                            c.titulo === "Fundação" &&
                              empresaNova(e) &&
                              "font-semibold text-orange-600",
                          )}
                        >
                          {c.valor(e) || <span className="text-muted-foreground">—</span>}
                        </td>
                      ))}
                      <td className="min-w-48 px-1.5 py-1">
                        {e.socios.length === 0 && <span className="text-muted-foreground">—</span>}
                        {e.socios.map((s) => (
                          <div key={`${s.nome}-${s.documento ?? ""}`}>
                            {s.nome}{" "}
                            <span className="text-muted-foreground">({s.qualificacao})</span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {res && (
            <div className="rounded-xl border bg-card p-3 text-xs print:mt-2">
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
                    {t.itens.map((i) =>
                      i.empresas ? (
                        <div key={i.texto} className="mt-1">
                          <div className="font-medium">{i.texto}</div>
                          <ul className="list-disc pl-5">
                            {i.empresas.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <ul key={i.texto} className="list-disc pl-4">
                          <li>{i.texto}</li>
                        </ul>
                      ),
                    )}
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
