import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { MESES, hojeISO, type LinhaDia, type LinhaMes, type Unidade } from "@/lib/dashboard";
import { limitesMes, montarFluxo, type DiaFluxo, type LancamentoFluxo } from "@/lib/fluxo";

/** Cores de cada unidade, as mesmas da planilha. */
const CORES: Record<number, { forte: string; texto: string }> = {
  10: { forte: "#f07b16", texto: "#fff" }, // Ourinhos
  20: { forte: "#6aa84f", texto: "#fff" }, // Sul
  30: { forte: "#3d6db5", texto: "#fff" }, // Minas
  9: { forte: "#f1d900", texto: "#1f1f1f" }, // Nordeste
};
const corDe = (u: number) => CORES[u] ?? { forte: "#888", texto: "#fff" };
/** Fundo clarinho da coluna: a cor forte com transparência funciona no tema claro e no escuro. */
const tinta = (u: number) => `${corDe(u).forte}2e`;

const COR_ENTRADAS = "#2563eb";
const COR_LIBERADOS = "#16a34a";
const num = (v: number) => Number(v).toLocaleString("pt-BR");
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (iso: string) => SEMANA[new Date(`${iso}T12:00:00`).getDay()];

async function buscarLancamentos(desde: string) {
  const todos: LancamentoFluxo[] = [];
  // O Supabase devolve no máximo 1000 linhas por vez; busca em páginas.
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db
      .from("lancamentos_dashboard")
      .select("id, data, quantidade, unidade, tipo")
      .gte("data", desde)
      .order("id")
      .range(de, de + 999);
    if (error) throw error;
    todos.push(...((data ?? []) as LancamentoFluxo[]));
    if (!data || data.length < 1000) return [...todos, ...(await buscarAutomaticos(desde))];
  }
}

/** Movimentos automáticos vindos da Conferência de Pedidos (não se excluem por aqui). */
async function buscarAutomaticos(desde: string): Promise<LancamentoFluxo[]> {
  const { data, error } = await db
    .from("movimentos_conferencia")
    .select("data, quantidade, unidade, tipo")
    .gte("data", desde);
  if (error) throw error;
  return ((data ?? []) as Omit<LancamentoFluxo, "id">[]).map((l) => ({ ...l, id: 0 })) as LancamentoFluxo[];
}

export function FluxoMes({
  mes,
  ano,
  unidades,
  mensal,
  versao,
  seletor,
}: {
  mes: number;
  ano: number;
  unidades: Unidade[];
  mensal: LinhaMes[];
  /** Muda quando um lançamento é salvo ou excluído, para recarregar. */
  versao: number;
  /** Seletores de mês/ano (os mesmos da Média mensal). */
  seletor: React.ReactNode;
}) {
  const [fluxo, setFluxo] = useState<DiaFluxo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const rolagem = useRef<HTMLDivElement>(null);
  const codigos = useMemo(() => unidades.map((u) => u.codigo), [unidades]);

  useEffect(() => {
    if (!codigos.length) return;
    let ativo = true;
    setCarregando(true);
    const hoje = hojeISO();
    Promise.all([
      buscarLancamentos(limitesMes(mes, ano).inicio),
      db.rpc("dashboard_dia", { p_data: hoje }),
      db.from("feriados").select("data"),
    ])
      .then(([lancs, dia, fer]) => {
        if (!ativo) return;
        if (dia.error) throw dia.error;
        const bloqueados = Object.fromEntries(
          ((dia.data ?? []) as LinhaDia[]).map((l) => [l.unidade, Number(l.bloqueados)]),
        );
        const feriados = new Set(((fer.data ?? []) as { data: string }[]).map((f) => f.data));
        setFluxo(montarFluxo(mes, ano, codigos, lancs, bloqueados, hoje, feriados));
      })
      .catch(() => ativo && toast.error("Erro ao carregar o fluxo do mês"))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [mes, ano, codigos, versao]);

  // Abre já mostrando os últimos dias do mês.
  useEffect(() => {
    const el = rolagem.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [fluxo]);

  const linhasLista = Math.max(
    3,
    ...fluxo.flatMap((d) => d.unidades.map((u) => Math.max(u.entradas.length, u.saidas.length))),
  );
  const nome = (c: number) => unidades.find((u) => u.codigo === c)?.nome ?? String(c);
  const rolar = (dir: number) =>
    rolagem.current?.scrollBy({
      left: dir * rolagem.current.clientWidth * 0.8,
      behavior: "smooth",
    });

  const grafico = fluxo.map((d) => ({
    dia: diaMes(d.data),
    Entradas: d.chegou,
    Liberados: d.liberados,
  }));
  const titulo = `${MESES[mes - 1]}/${ano}`;

  return (
    <>
      <section className="min-w-0 rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <h2 className="font-semibold">Fluxo de pedidos — {titulo}</h2>
          <div className="flex items-center gap-2">
            {seletor}
            <button
              onClick={() => rolar(-1)}
              aria-label="Voltar dias"
              className="rounded-lg border p-1.5 hover:bg-accent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => rolar(1)}
              aria-label="Avançar dias"
              className="rounded-lg border p-1.5 hover:bg-accent"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="p-4">
          {carregando && fluxo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : fluxo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum dia com lançamento neste mês.</p>
          ) : (
            <div ref={rolagem} className="flex overflow-x-auto rounded-lg border pb-1">
              <MediaLateral unidades={codigos} nome={nome} mensal={mensal} />
              {fluxo.map((d) => (
                <BlocoDia key={d.data} dia={d} nome={nome} linhas={linhasLista} />
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Cada número em Entrada/Saída é um lançamento. P/ LIB. é o saldo para liberar no fim do
            dia. Role para os lados (ou use as setas) para ver os outros dias.
          </p>
        </div>
      </section>

      <section className="min-w-0 rounded-xl border bg-card">
        <div className="border-b px-4 py-2.5">
          <h2 className="font-semibold">Entradas x Liberados por dia — {titulo}</h2>
        </div>
        <div className="p-4">
          {grafico.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem dados neste mês.</p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={grafico} margin={{ top: 20, right: 16, left: -10, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    strokeOpacity={0.12}
                  />
                  <XAxis dataKey="dia" tick={{ fontSize: 11 }} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip formatter={(v) => num(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {(
                    [
                      ["Entradas", COR_ENTRADAS],
                      ["Liberados", COR_LIBERADOS],
                    ] as const
                  ).map(([chave, cor]) => (
                    <Line
                      key={chave}
                      type="linear"
                      dataKey={chave}
                      stroke={cor}
                      strokeWidth={2}
                      dot={{ r: 3, fill: cor }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    >
                      <LabelList dataKey={chave} position="top" fontSize={10} fill={cor} />
                    </Line>
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

const cel =
  "h-6 min-w-[52px] border-b border-r px-1.5 text-center text-xs tabular-nums whitespace-nowrap";

function MediaLateral({
  unidades,
  nome,
  mensal,
}: {
  unidades: number[];
  nome: (c: number) => string;
  mensal: LinhaMes[];
}) {
  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const media = (u: number) => Number(mensal.find((l) => l.unidade === u)?.media ?? 0);
  const geral = unidades.reduce((s, u) => s + media(u), 0);
  return (
    <div className="sticky left-0 z-10 flex w-24 shrink-0 flex-col border-r-2 bg-card text-center text-xs">
      <div className="bg-neutral-800 px-1 py-1.5 font-semibold leading-tight text-white">
        Média de pedidos/dia
      </div>
      {unidades.map((u) => (
        <div key={u}>
          <div
            className="px-1 py-1 font-semibold"
            style={{ background: corDe(u).forte, color: corDe(u).texto }}
          >
            {nome(u)}
          </div>
          <div className="py-1 font-semibold tabular-nums" style={{ background: tinta(u) }}>
            {fmt(media(u))}
          </div>
        </div>
      ))}
      <div className="bg-purple-600 px-1 py-1 font-semibold text-white">GERAL</div>
      <div className="bg-purple-600/15 py-1 font-semibold tabular-nums">{fmt(geral)}</div>
      <div className="flex-1 bg-muted/40" />
    </div>
  );
}

function BlocoDia({
  dia,
  nome,
  linhas,
}: {
  dia: DiaFluxo;
  nome: (c: number) => string;
  linhas: number;
}) {
  const us = dia.unidades;
  // Quadro Cancelados: Our./Minas na 2ª linha, Sul/Nord. na 3ª (como na planilha).
  const resumo: [string, number, number[]][] = [
    ["Liberados:", dia.liberados, []],
    ["Chegou:", dia.chegou, [0, 2]],
    ["P/ Liberar:", dia.pLiberar, [1, 3]],
  ];
  const abrev = (c: number) => {
    const n = nome(c);
    return n.length > 5 ? `${n.slice(0, 4)}.` : n;
  };
  return (
    <table className="shrink-0 border-separate border-spacing-0 border-r-2">
      <thead>
        <tr>
          <th colSpan={4} className="bg-neutral-800 py-1 text-sm font-semibold text-white">
            Resumo
          </th>
          <th
            colSpan={4}
            className="border-l border-neutral-600 bg-neutral-800 py-1 text-sm font-semibold text-white"
          >
            {diaMes(dia.data)} <span className="font-normal opacity-70">{diaSemana(dia.data)}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {resumo.map(([rotulo, valor, idxs], i) => (
          <tr key={rotulo}>
            <td colSpan={3} className={`${cel} text-right font-medium`}>
              {rotulo}
            </td>
            <td className={`${cel} font-semibold`}>{num(valor)}</td>
            {i === 0 ? (
              <td colSpan={4} className={`${cel} bg-red-500/25 font-semibold`}>
                Cancelados {dia.cancelados ? `(${num(dia.cancelados)})` : ""}
              </td>
            ) : (
              idxs.map((idx) => {
                const u = us[idx];
                return u ? (
                  <CelCancelado key={idx} rotulo={abrev(u.unidade)} valor={u.cancelados} />
                ) : (
                  <td key={idx} colSpan={2} className={cel} />
                );
              })
            )}
          </tr>
        ))}
        <tr>
          {us.map((u) => (
            <td
              key={u.unidade}
              colSpan={2}
              className={`${cel} font-semibold`}
              style={{ background: corDe(u.unidade).forte, color: corDe(u.unidade).texto }}
            >
              {nome(u.unidade)}
            </td>
          ))}
        </tr>
        <tr>
          {us.flatMap((u) => [
            <td
              key={`${u.unidade}r`}
              className={`${cel} font-semibold`}
              style={{ background: corDe(u.unidade).forte, color: corDe(u.unidade).texto }}
            >
              P/ LIB.
            </td>,
            <td
              key={`${u.unidade}v`}
              className={`${cel} font-bold`}
              style={{ background: tinta(u.unidade) }}
            >
              {num(u.pLiberar)}
            </td>,
          ])}
        </tr>
        <tr>
          {us.flatMap((u) => [
            <td
              key={`${u.unidade}e`}
              className={`${cel} font-medium`}
              style={{ background: tinta(u.unidade) }}
            >
              Entrada
            </td>,
            <td
              key={`${u.unidade}s`}
              className={`${cel} font-medium`}
              style={{ background: tinta(u.unidade) }}
            >
              Saída
            </td>,
          ])}
        </tr>
        {Array.from({ length: linhas }, (_, i) => (
          <tr key={i}>
            {us.flatMap((u) => [
              <td
                key={`${u.unidade}e`}
                className={`${cel} text-blue-700 dark:text-blue-300`}
                style={{ background: tinta(u.unidade) }}
              >
                {u.entradas[i] ?? ""}
              </td>,
              <td
                key={`${u.unidade}s`}
                className={`${cel} text-blue-700 dark:text-blue-300`}
                style={{ background: tinta(u.unidade) }}
              >
                {u.saidas[i] ?? ""}
              </td>,
            ])}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CelCancelado({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <>
      <td className={`${cel} bg-red-500/10 text-right`}>{rotulo}:</td>
      <td className={`${cel} bg-red-500/10 font-semibold text-red-700 dark:text-red-300`}>
        {valor || ""}
      </td>
    </>
  );
}
