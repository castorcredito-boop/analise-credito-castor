import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Download, RefreshCw, Search, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { cn } from "@/lib/utils";
import { dataBR } from "@/lib/dashboard";
import {
  NOME_CAMPO,
  buscarCnpj,
  chaveEndereco,
  cnpjValido,
  empresaNova,
  encontrarCoincidencias,
  formatarCnpj,
  limparCnpj,
  normalizarTexto,
  sobrenome,
  type CampoComparado,
  type Empresa,
} from "@/lib/cnpj";

export const Route = createFileRoute("/_authenticated/cnpjs")({
  head: () => ({
    meta: [
      { title: "CNPJs — Análise de Crédito" },
      { name: "description", content: "Consultar e comparar empresas pelo CNPJ." },
    ],
  }),
  component: CnpjsPage,
});

const MAX_CNPJS = 20;
const CORES = [
  "bg-yellow-100",
  "bg-sky-100",
  "bg-pink-100",
  "bg-lime-100",
  "bg-orange-100",
  "bg-violet-100",
  "bg-teal-100",
  "bg-rose-100",
];

type Linha = { cnpj: string; status: "aguardando" | "ok" | "nao_encontrado"; empresa?: Empresa };

const brl = (v: number | null) =>
  v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (v: string | null) => (v ? dataBR(v.slice(0, 10)) : "");

const COLUNAS: {
  titulo: string;
  valor: (e: Empresa) => string;
  /** Coincidências que pintam a célula, em ordem de prioridade. */
  campos?: CampoComparado[];
  largo?: boolean;
}[] = [
  { titulo: "Razão social", valor: (e) => e.razao_social, campos: ["nome"], largo: true },
  { titulo: "Nome fantasia", valor: (e) => e.nome_fantasia, campos: ["nome"] },
  { titulo: "Situação", valor: (e) => e.situacao },
  { titulo: "Data da situação", valor: (e) => data(e.data_situacao) },
  { titulo: "Fundação", valor: (e) => data(e.fundacao) },
  {
    titulo: "Endereço",
    valor: (e) => e.logradouro,
    campos: ["endereco", "rua"],
    largo: true,
  },
  { titulo: "Nº", valor: (e) => e.numero, campos: ["endereco"] },
  { titulo: "Bairro", valor: (e) => e.bairro },
  { titulo: "Cidade", valor: (e) => e.cidade, campos: ["endereco", "rua"] },
  { titulo: "UF", valor: (e) => e.uf },
  { titulo: "CEP", valor: (e) => e.cep },
  { titulo: "Telefone", valor: (e) => e.telefone, campos: ["telefone"] },
  { titulo: "E-mail", valor: (e) => e.email, campos: ["email"] },
  { titulo: "Capital social", valor: (e) => brl(e.capital_social) },
  { titulo: "Porte", valor: (e) => e.porte },
  { titulo: "CNAE principal", valor: (e) => e.cnae_principal, largo: true },
];

function CnpjsPage() {
  const [entrada, setEntrada] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [rodando, setRodando] = useState(false);

  async function consultar(ignorarCache = false) {
    const lista = [
      ...new Set(
        entrada
          .split(/[\n,;]+/)
          .map(limparCnpj)
          .filter(Boolean),
      ),
    ];
    if (lista.length === 0) {
      toast.error("Cole pelo menos um CNPJ");
      return;
    }
    if (lista.length > MAX_CNPJS) {
      toast.error(`Máximo de ${MAX_CNPJS} CNPJs por consulta`);
      return;
    }
    const invalidos = lista.filter((c) => !cnpjValido(c));
    if (invalidos.length) {
      toast.error(`CNPJ inválido: ${invalidos.map(formatarCnpj).join(", ")}`);
      return;
    }

    setRodando(true);
    setLinhas(lista.map((cnpj) => ({ cnpj, status: "aguardando" })));
    for (const [i, cnpj] of lista.entries()) {
      const empresa = await buscarCnpj(cnpj, ignorarCache).catch(() => null);
      const nova: Linha = empresa
        ? { cnpj, status: "ok", empresa }
        : { cnpj, status: "nao_encontrado" };
      setLinhas((prev) => prev.map((l) => (l.cnpj === cnpj ? nova : l)));
      if (i < lista.length - 1) await new Promise((r) => setTimeout(r, 1000));
    }
    setRodando(false);
  }

  const empresas = useMemo(() => linhas.flatMap((l) => (l.empresa ? [l.empresa] : [])), [linhas]);
  const coincidencias = useMemo(() => encontrarCoincidencias(empresas), [empresas]);

  // Cor de cada grupo repetido, para pintar as células iguais com a mesma cor.
  const cores = useMemo(() => {
    const m = new Map<string, string>();
    coincidencias.forEach((c, i) => {
      for (const cnpj of c.cnpjs) {
        const k =
          c.campo === "socio"
            ? `${cnpj}:socio:${normalizarTexto(c.valor)}`
            : c.campo === "familia"
              ? `${cnpj}:familia:${c.chave}`
              : `${cnpj}:${c.campo}`;
        if (!m.has(k)) m.set(k, CORES[i % CORES.length] ?? "");
      }
    });
    return m;
  }, [coincidencias]);

  const nomeDe = (cnpj: string) =>
    empresas.find((e) => e.cnpj === cnpj)?.razao_social || formatarCnpj(cnpj);
  const feitas = linhas.filter((l) => l.status !== "aguardando").length;

  function exportar() {
    const cab = ["CNPJ", ...COLUNAS.map((c) => c.titulo), "Quadro social"];
    const linhasCsv = empresas.map((e) => [
      formatarCnpj(e.cnpj),
      ...COLUNAS.map((c) => c.valor(e).replace(/\n/g, " | ")),
      e.socios.map((s) => `${s.nome} (${s.qualificacao})`).join(" | "),
    ]);
    const csv = [cab, ...linhasCsv]
      .map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cnpjs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageHeader titulo="CNPJs" />
      <main className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4">
        <section className="rounded-xl border bg-card p-4">
          <label className="label-caps mb-1 block">
            CNPJs (até {MAX_CNPJS}, um por linha, com ou sem pontuação)
          </label>
          <textarea
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            rows={4}
            placeholder={"67.949.557/0001-44\n43.664.799/0001-23"}
            className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring/30"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              disabled={rodando}
              onClick={() => consultar()}
              className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <Search className="h-4 w-4" /> Consultar
            </button>
            <button
              disabled={rodando || !linhas.length}
              onClick={() => consultar(true)}
              className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
              title="Consulta de novo na internet, sem usar o que foi salvo nos últimos 7 dias"
            >
              <RefreshCw className="h-4 w-4" /> Atualizar
            </button>
            <button
              disabled={!empresas.length}
              onClick={exportar}
              className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Exportar CSV
            </button>
            <button
              disabled={rodando}
              onClick={() => {
                setEntrada("");
                setLinhas([]);
              }}
              className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> Limpar
            </button>
            {rodando && (
              <span className="text-sm text-muted-foreground">
                Consultando {feitas + 1} de {linhas.length}…
              </span>
            )}
          </div>
        </section>

        {linhas.length > 0 && (
          <section className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-max min-w-full text-xs">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="sticky left-0 bg-muted px-2 py-2 text-left font-semibold">CNPJ</th>
                  {COLUNAS.map((c) => (
                    <th key={c.titulo} className="px-2 py-2 text-left font-semibold">
                      {c.titulo}
                    </th>
                  ))}
                  <th className="px-2 py-2 text-left font-semibold">Quadro social</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const e = l.empresa;
                  return (
                    <tr key={l.cnpj} className="border-b align-top">
                      <td className="sticky left-0 whitespace-nowrap bg-card px-2 py-1.5 font-mono">
                        {formatarCnpj(l.cnpj)}
                        {e && <div className="text-[10px] text-muted-foreground">{e.fonte}</div>}
                      </td>
                      {!e ? (
                        <td
                          colSpan={COLUNAS.length + 1}
                          className="px-2 py-1.5 text-muted-foreground"
                        >
                          {l.status === "aguardando"
                            ? "Consultando…"
                            : "Não encontrado (tente Atualizar em alguns minutos)"}
                        </td>
                      ) : (
                        <>
                          {COLUNAS.map((c) => (
                            <td
                              key={c.titulo}
                              className={cn(
                                "whitespace-pre-line px-2 py-1.5",
                                c.largo ? "min-w-48 max-w-72" : "whitespace-nowrap",
                                (c.campos ?? [])
                                  .filter((k) => k !== "endereco" || chaveEndereco(e))
                                  .map((k) => cores.get(`${e.cnpj}:${k}`))
                                  .find(Boolean),
                                c.titulo === "Situação" &&
                                  e.situacao.toUpperCase() !== "ATIVA" &&
                                  "font-semibold text-destructive",
                                c.titulo === "Fundação" &&
                                  empresaNova(e) &&
                                  "font-semibold text-orange-600",
                              )}
                            >
                              {c.valor(e)}
                            </td>
                          ))}
                          <td className="min-w-56 px-2 py-1.5">
                            {e.socios.length === 0 && (
                              <span className="text-muted-foreground">—</span>
                            )}
                            {e.socios.map((s) => (
                              <div
                                key={s.nome}
                                className={cn(
                                  "rounded px-1",
                                  cores.get(`${e.cnpj}:socio:${normalizarTexto(s.nome)}`) ??
                                    cores.get(`${e.cnpj}:familia:${sobrenome(s.nome)}`),
                                )}
                              >
                                {s.nome}{" "}
                                <span className="text-muted-foreground">({s.qualificacao})</span>
                              </div>
                            ))}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {empresas.length > 1 && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 font-semibold">Coincidências encontradas</h2>
            {coincidencias.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum endereço, rua, telefone, e-mail, sócio, sobrenome ou nome parecido em comum
                entre as empresas consultadas.
              </p>
            ) : (
              <ul className="grid gap-1.5 text-sm">
                {coincidencias.map((c, i) => (
                  <li
                    key={`${c.campo}:${c.valor}`}
                    className={cn("rounded-md px-2 py-1", CORES[i % CORES.length])}
                  >
                    <b>{NOME_CAMPO[c.campo]}</b> ({c.valor}): {c.cnpjs.map(nomeDe).join(", ")}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {linhas.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Células com a mesma cor se repetem (ou se parecem) entre empresas diferentes. Situação
            diferente de Ativa aparece em vermelho; empresa aberta há menos de 1 ano, em laranja.
          </p>
        )}
      </main>
    </>
  );
}
