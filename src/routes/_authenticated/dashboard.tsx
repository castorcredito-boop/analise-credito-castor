import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { Plus, Settings, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { FluxoMes } from "@/components/dashboard/FluxoMes";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { db } from "@/lib/db";
import {
  MESES,
  TIPOS_LANCAMENTO,
  codigoUnidade,
  dataBR,
  hojeISO,
  somar,
  type Feriado,
  type Lancamento,
  type LinhaDia,
  type LinhaMes,
  type TipoLancamento,
  type Unidade,
} from "@/lib/dashboard";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Análise de Crédito" },
      { name: "description", content: "Acompanhamento de pedidos por unidade." },
    ],
  }),
  component: DashboardPage,
});

const field =
  "rounded-lg border bg-card px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring/30";
const th = "px-3 py-2 text-right font-semibold first:text-left";
const td = "px-3 py-1.5 text-right tabular-nums first:text-left";
const COR_LIBERADOS = "#16a34a";
const COR_CANCELADOS = "#dc2626";
const num = (v: number) => Number(v).toLocaleString("pt-BR");

function Card({
  titulo,
  acoes,
  children,
}: {
  titulo: string;
  acoes?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="font-semibold">{titulo}</h2>
        {acoes}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function DashboardPage() {
  const isAdmin = useIsAdmin();
  const [userId, setUserId] = useState<string | null>(null);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [dataConsulta, setDataConsulta] = useState(hojeISO());
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [dia, setDia] = useState<LinhaDia[]>([]);
  const [mensal, setMensal] = useState<LinhaMes[]>([]);
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [automaticos, setAutomaticos] = useState<
    { data: string; quantidade: number; unidade: number; tipo: string }[]
  >([]);
  const [config, setConfig] = useState(false);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);

  const carregarUnidades = useCallback(async () => {
    const { data, error } = await db.from("unidades").select("*");
    if (error) {
      toast.error("Tabelas do Dashboard não encontradas. Rode o SQL do painel no Supabase.");
      return;
    }
    const ordem = [10, 20, 30, 9];
    setUnidades(
      ((data ?? []) as Unidade[]).sort((a, b) => ordem.indexOf(a.codigo) - ordem.indexOf(b.codigo)),
    );
  }, []);

  const carregarDia = useCallback(async () => {
    const [r, l, a] = await Promise.all([
      db.rpc("dashboard_dia", { p_data: dataConsulta }),
      db.from("lancamentos_dashboard").select("*").eq("data", dataConsulta).order("criado_em"),
      db.from("movimentos_conferencia").select("data, quantidade, unidade, tipo").eq("data", dataConsulta),
    ]);
    if (r.error || l.error || a.error) {
      toast.error("Erro ao carregar os números do dia");
      return;
    }
    setDia((r.data ?? []) as LinhaDia[]);
    setLancamentos((l.data ?? []) as Lancamento[]);
    setAutomaticos((a.data ?? []) as { data: string; quantidade: number; unidade: number; tipo: string }[]);
  }, [dataConsulta]);

  const carregarMes = useCallback(async () => {
    const { data, error } = await db.rpc("dashboard_mes", { p_mes: mes, p_ano: ano });
    if (error) {
      toast.error("Erro ao carregar a média mensal");
      return;
    }
    setMensal((data ?? []) as LinhaMes[]);
  }, [mes, ano]);

  useEffect(() => {
    carregarUnidades();
  }, [carregarUnidades]);
  useEffect(() => {
    carregarDia();
  }, [carregarDia]);
  useEffect(() => {
    carregarMes();
  }, [carregarMes]);

  const recarregar = () => {
    carregarDia();
    carregarMes();
    setVersao((v) => v + 1);
  };

  async function excluir(l: Lancamento) {
    if (
      !confirm(
        `Excluir o lançamento de ${l.quantidade} ${l.tipo.toLowerCase()} da unidade ${codigoUnidade(l.unidade)}?`,
      )
    )
      return;
    const { error } = await db.from("lancamentos_dashboard").delete().eq("id", l.id);
    if (error) {
      toast.error("Não foi possível excluir");
      return;
    }
    toast.success("Lançamento excluído");
    recarregar();
  }

  const nomeUnidade = (c: number) => unidades.find((u) => u.codigo === c)?.nome ?? String(c);
  const anos = Array.from({ length: 5 }, (_, i) => hoje.getFullYear() - 3 + i);
  const seletorMes = (
    <div className="flex gap-2">
      <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className={field}>
        {MESES.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </select>
      <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className={field}>
        {anos.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <PageHeader titulo="Dashboard">
        {isAdmin && (
          <button
            onClick={() => setConfig(true)}
            className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent"
          >
            <Settings className="h-3.5 w-3.5" /> Configurar
          </button>
        )}
      </PageHeader>

      <main className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 p-4">
        <h1 className="text-lg font-semibold">Acompanhamento de Pedidos {ano}</h1>

        <LancarPedidos
          unidades={unidades}
          onSalvo={(d) => {
            if (d === dataConsulta) carregarDia();
            else setDataConsulta(d);
            carregarMes();
            setVersao((v) => v + 1);
          }}
        />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          <Card
            titulo="Pedidos por dia"
            acoes={
              <input
                type="date"
                value={dataConsulta}
                onChange={(e) => e.target.value && setDataConsulta(e.target.value)}
                className={field}
              />
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50">
                  <tr>
                    <th className={th}>Unidade</th>
                    <th className={th}>Entrada</th>
                    <th className={th}>Liberados</th>
                    <th className={th}>Cancelados</th>
                    <th className={th}>Bloqueados</th>
                  </tr>
                </thead>
                <tbody>
                  {dia.map((l) => (
                    <tr key={l.unidade} className="border-b">
                      <td className={td}>
                        {codigoUnidade(l.unidade)} {l.nome}
                      </td>
                      <td className={td}>{num(l.entradas)}</td>
                      <td className={td}>{num(l.liberados)}</td>
                      <td className={td}>{num(l.cancelados)}</td>
                      <td className={`${td} font-semibold`}>{num(l.bloqueados)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="font-semibold">
                  <tr>
                    <td className={td}>TOTAL</td>
                    <td className={td}>{num(somar(dia, "entradas"))}</td>
                    <td className={td}>{num(somar(dia, "liberados"))}</td>
                    <td className={td}>{num(somar(dia, "cancelados"))}</td>
                    <td className={td}>{num(somar(dia, "bloqueados"))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Bloqueados é o saldo acumulado até agora (saldo inicial + entradas − liberados −
              cancelados), não só o do dia.
            </p>

            <div className="mt-4">
              <div className="label-caps mb-1">Lançamentos de {dataBR(dataConsulta)}</div>
              {lancamentos.length + automaticos.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum lançamento nesta data.</p>
              ) : (
                <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm">
                  {lancamentos.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                      <span>
                        <b className="tabular-nums">{l.quantidade}</b> {l.tipo} ·{" "}
                        {codigoUnidade(l.unidade)} {nomeUnidade(l.unidade)}
                        {(l.mes !== Number(l.data.slice(5, 7)) ||
                          l.ano !== Number(l.data.slice(0, 4))) && (
                          <span className="ml-1 text-xs text-muted-foreground">
                            (conta em {MESES[l.mes - 1]}/{l.ano})
                          </span>
                        )}
                      </span>
                      {(isAdmin || (userId && l.criado_por === userId)) && (
                        <button
                          onClick={() => excluir(l)}
                          aria-label="Excluir lançamento"
                          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                  {automaticos.map((a, i) => (
                    <li
                      key={`auto-${a.unidade}-${a.tipo}-${i}`}
                      className="flex items-center justify-between gap-2 bg-muted/30 px-3 py-1.5"
                    >
                      <span>
                        <b className="tabular-nums">{a.quantidade}</b> {a.tipo} ·{" "}
                        {codigoUnidade(a.unidade)} {nomeUnidade(a.unidade)}
                        <span className="ml-1 text-xs text-muted-foreground">(automático)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card titulo="Média mensal" acoes={seletorMes}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50">
                  <tr>
                    <th className={th}>Unidade</th>
                    <th className={th}>Entrada</th>
                    <th className={th}>Liberados</th>
                    <th className={th}>Cancelados</th>
                    <th className={th}>Média/dia</th>
                  </tr>
                </thead>
                <tbody>
                  {mensal.map((l) => (
                    <tr key={l.unidade} className="border-b">
                      <td className={td}>
                        {codigoUnidade(l.unidade)} {l.nome}
                      </td>
                      <td className={td}>{num(l.entradas)}</td>
                      <td className={td}>{num(l.liberados)}</td>
                      <td className={td}>{num(l.cancelados)}</td>
                      <td className={`${td} font-semibold`}>
                        {Number(l.media).toLocaleString("pt-BR", {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="font-semibold">
                  <tr>
                    <td className={td}>TOTAL</td>
                    <td className={td}>{num(somar(mensal, "entradas"))}</td>
                    <td className={td}>{num(somar(mensal, "liberados"))}</td>
                    <td className={td}>{num(somar(mensal, "cancelados"))}</td>
                    <td className={td}>
                      {somar(mensal, "media").toLocaleString("pt-BR", {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Média = entradas do mês ÷ {mensal[0]?.dias_uteis ?? 0} dias úteis (segunda a sexta,
              sem feriados) até hoje ou até o fim do mês.
            </p>
          </Card>
        </div>

        <FluxoMes
          mes={mes}
          ano={ano}
          unidades={unidades}
          mensal={mensal}
          versao={versao}
          seletor={seletorMes}
        />

        <Card titulo={`Liberados x Cancelados — ${MESES[mes - 1]}/${ano}`}>
          <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <i className="h-2.5 w-2.5 rounded-full" style={{ background: COR_LIBERADOS }} />{" "}
              Liberados
            </span>
            <span className="flex items-center gap-1">
              <i className="h-2.5 w-2.5 rounded-full" style={{ background: COR_CANCELADOS }} />{" "}
              Cancelados
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {mensal.map((l) => (
              <Rosca key={l.unidade} linha={l} />
            ))}
          </div>
        </Card>
      </main>

      <ConfigDialog
        open={config}
        onClose={() => {
          setConfig(false);
          carregarUnidades();
          recarregar();
        }}
        unidades={unidades}
      />
    </>
  );
}

function Rosca({ linha }: { linha: LinhaMes }) {
  const lib = Number(linha.liberados),
    can = Number(linha.cancelados);
  const total = lib + can;
  const dados = total
    ? [
        { name: "Liberados", value: lib, cor: COR_LIBERADOS },
        { name: "Cancelados", value: can, cor: COR_CANCELADOS },
      ]
    : [{ name: "Sem dados", value: 1, cor: "#e5e5e5" }];
  return (
    <div className="flex flex-col items-center">
      <div className="text-sm font-semibold uppercase">{linha.nome}</div>
      <div className="relative">
        <PieChart width={150} height={150}>
          <Pie
            data={dados}
            dataKey="value"
            nameKey="name"
            innerRadius={45}
            outerRadius={68}
            stroke="none"
            isAnimationActive={false}
          >
            {dados.map((d) => (
              <Cell key={d.name} fill={d.cor} />
            ))}
          </Pie>
          {total > 0 && <Tooltip formatter={(v) => num(Number(v))} />}
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-semibold tabular-nums">
            {total ? `${Math.round((lib / total) * 100)}%` : "—"}
          </span>
          <span className="text-[10px] text-muted-foreground">liberados</span>
        </div>
      </div>
      <div className="text-xs tabular-nums text-muted-foreground">
        {num(lib)} lib. · {num(can)} canc.
      </div>
    </div>
  );
}

function LancarPedidos({
  unidades,
  onSalvo,
}: {
  unidades: Unidade[];
  onSalvo: (data: string) => void;
}) {
  const [data, setData] = useState(hojeISO());
  const [quantidade, setQuantidade] = useState("");
  const [unidade, setUnidade] = useState("");
  const [tipo, setTipo] = useState<TipoLancamento | "">("");
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const q = Number(quantidade);
    if (!Number.isInteger(q) || q <= 0) {
      toast.error("Informe uma quantidade maior que zero");
      return;
    }
    if (!unidade) {
      toast.error("Escolha a unidade");
      return;
    }
    if (!tipo) {
      toast.error("Escolha Entradas, Liberados ou Cancelados");
      return;
    }
    setBusy(true);
    const registro = { data, quantidade: q, unidade: Number(unidade), tipo };
    const { error } = await db.from("lancamentos_dashboard").insert(registro);
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar o registro");
      return;
    }
    toast.success("Registro salvo");
    setQuantidade("");
    onSalvo(data);
  }

  return (
    <Card titulo="Lançar pedidos">
      <p className="mb-3 text-xs text-muted-foreground">
        Entradas e Liberados chegam automaticamente da Conferência de Pedidos. Use este formulário
        só para pedidos que entram ou saem por fora do sistema, e para Cancelados.
      </p>
      <form onSubmit={salvar} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          <span className="label-caps">Data</span>
          <input
            type="date"
            required
            value={data}
            onChange={(e) => setData(e.target.value)}
            className={field}
          />
        </label>
        <label className="grid gap-1">
          <span className="label-caps">Quantidade</span>
          <input
            type="number"
            min={1}
            step={1}
            required
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            className={`${field} w-28`}
          />
        </label>
        <label className="grid gap-1">
          <span className="label-caps">Unidade</span>
          <select value={unidade} onChange={(e) => setUnidade(e.target.value)} className={field}>
            <option value="">Escolha…</option>
            {unidades.map((u) => (
              <option key={u.codigo} value={u.codigo}>
                {codigoUnidade(u.codigo)} - {u.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label-caps">Entradas/Saídas</span>
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoLancamento)}
            className={field}
          >
            <option value="">Escolha…</option>
            {TIPOS_LANCAMENTO.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy}
          className="flex items-center gap-1 rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          <Plus className="h-4 w-4" /> {busy ? "Salvando…" : "Salvar registro"}
        </button>
      </form>
    </Card>
  );
}

function ConfigDialog({
  open,
  onClose,
  unidades,
}: {
  open: boolean;
  onClose: () => void;
  unidades: Unidade[];
}) {
  const [feriados, setFeriados] = useState<Feriado[]>([]);
  const [saldos, setSaldos] = useState<Record<number, string>>({});
  const [novaData, setNovaData] = useState("");
  const [novaDesc, setNovaDesc] = useState("");

  const carregar = useCallback(async () => {
    const { data } = await db.from("feriados").select("*").order("data");
    setFeriados((data ?? []) as Feriado[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    carregar();
    setSaldos(
      Object.fromEntries(unidades.map((u) => [u.codigo, String(u.saldo_inicial_bloqueados)])),
    );
  }, [open, unidades, carregar]);

  async function addFeriado(e: React.FormEvent) {
    e.preventDefault();
    if (!novaData || novaDesc.trim().length < 2) {
      toast.error("Informe a data e a descrição");
      return;
    }
    const { error } = await db
      .from("feriados")
      .upsert({ data: novaData, descricao: novaDesc.trim() });
    if (error) {
      toast.error("Não foi possível salvar o feriado");
      return;
    }
    setNovaData("");
    setNovaDesc("");
    carregar();
  }

  async function removerFeriado(f: Feriado) {
    const { error } = await db.from("feriados").delete().eq("data", f.data);
    if (error) {
      toast.error("Não foi possível remover");
      return;
    }
    carregar();
  }

  async function salvarSaldos() {
    for (const u of unidades) {
      const v = Number(saldos[u.codigo]);
      if (!Number.isInteger(v)) {
        toast.error(`Saldo inválido para ${u.nome}`);
        return;
      }
      if (v === u.saldo_inicial_bloqueados) continue;
      const { error } = await db
        .from("unidades")
        .update({ saldo_inicial_bloqueados: v })
        .eq("codigo", u.codigo);
      if (error) {
        toast.error("Não foi possível salvar os saldos");
        return;
      }
    }
    toast.success("Saldos salvos");
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-[560px] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>Configurar Dashboard</DialogTitle>
        </DialogHeader>

        <div className="label-caps">Saldo inicial de bloqueados</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {unidades.map((u) => (
            <label key={u.codigo} className="grid gap-1 text-sm">
              {u.nome}
              <input
                type="number"
                step={1}
                value={saldos[u.codigo] ?? ""}
                onChange={(e) => setSaldos({ ...saldos, [u.codigo]: e.target.value })}
                className={field}
              />
            </label>
          ))}
        </div>
        <button
          onClick={salvarSaldos}
          className="justify-self-start rounded-lg border px-3 py-1 text-sm hover:bg-accent"
        >
          Salvar saldos
        </button>

        <div className="label-caps mt-2">Feriados (não contam como dia útil)</div>
        <form onSubmit={addFeriado} className="flex flex-wrap gap-2">
          <input
            type="date"
            value={novaData}
            onChange={(e) => setNovaData(e.target.value)}
            className={field}
          />
          <input
            placeholder="Descrição"
            value={novaDesc}
            onChange={(e) => setNovaDesc(e.target.value)}
            className={`${field} flex-1`}
          />
          <button className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
            Adicionar
          </button>
        </form>
        <ul className="divide-y rounded-lg border text-sm">
          {feriados.map((f) => (
            <li key={f.data} className="flex items-center justify-between px-3 py-1.5">
              <span>
                <span className="tabular-nums">{dataBR(f.data)}</span> — {f.descricao}
              </span>
              <button
                onClick={() => removerFeriado(f)}
                aria-label="Remover feriado"
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
