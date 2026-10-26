import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowRight, Check, Clock, Loader2, Lock, Mail, MapPin, Pencil, Trash2 } from "lucide-react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { mascaraCnpj } from "./NovoPedidoModal";
import { VendedorSelect } from "./VendedoresButton";
import { HistoricoCliente } from "@/components/pedido/HistoricoCliente";
import { LinhaDoTempo } from "@/components/pedido/LinhaDoTempo";
import {
  diasNoSetor,
  faixaDoPedido,
  plural,
  PRAZO_SETOR_DIAS,
  prontoParaAnalise,
  SELO_FAIXA,
  tempoNaColuna,
} from "@/lib/prazo";
import { supabase } from "@/integrations/supabase/client";
import { enviarNegativa } from "@/lib/email.functions";
import {
  assuntoEmail,
  brl,
  checklistCompleto,
  COOLDOWN_MS,
  itensACobrar,
  itensAtuais,
  pedidoBloqueado,
} from "@/lib/rules";
import { cn } from "@/lib/utils";
import {
  COLUMNS,
  PRIORIDADES,
  RESPONSAVEIS,
  STATUS_LABEL,
  type ChecklistItem,
  type Pedido,
  type Prioridade,
  type Status,
  type Vendedor,
} from "@/types";

const campo =
  "w-full rounded-lg border bg-card px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring/30";

/** Campos do cadastro que podem ser corrigidos enquanto o pedido não foi liberado/negado. */
type Dados = {
  empresa: string;
  numero_pedido: string;
  codigo_cliente: string;
  cnpj: string;
  razao_social: string;
  tipo: string;
  valor: string;
  vendedor_id: string;
  cidade: string;
  estado: string;
  data_entrada_setor: string;
};

const dadosDe = (p: Pedido): Dados => ({
  empresa: p.empresa,
  numero_pedido: p.numero_pedido,
  codigo_cliente: p.codigo_cliente ?? "",
  cnpj: p.cnpj ?? "",
  razao_social: p.razao_social ?? "",
  tipo: p.tipo,
  valor: Number(p.valor).toFixed(2).replace(".", ","),
  vendedor_id: p.vendedor_id,
  cidade: p.cidade,
  estado: p.estado,
  data_entrada_setor: p.data_entrada_setor,
});

const cooldowns = new Map<string, number>();

const LEVANTAMENTO = new Set(["Referências comerciais", "Banco"]);

export function PedidoModal({
  pedido,
  onClose,
  patchLocal,
  moverStatus,
  vendedores,
  onVendedorCriado,
}: {
  pedido: Pedido | null;
  onClose: () => void;
  patchLocal: (id: string, p: Partial<Pedido>) => void;
  moverStatus: (p: Pedido, s: Status, extra?: Partial<Pedido>) => Promise<boolean>;
  vendedores: Vendedor[];
  onVendedorCriado: (v: Vendedor) => void;
}) {
  const isAdmin = useIsAdmin();
  const [obs, setObs] = useState("");
  const [savingItem, setSavingItem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [editando, setEditando] = useState(false);
  const [dados, setDados] = useState<Dados | null>(null);
  const [salvandoDados, setSalvandoDados] = useState(false);

  const pid = pedido?.id;

  useEffect(() => {
    if (!pedido) return;

    setObs(pedido.observacao ?? "");
    setEditando(false);
  }, [pid]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!pedido) return null;

  const p = pedido;
  const itens = itensAtuais(p.checklist);
  const aCobrar = itensACobrar(p.checklist);
  const completo = checklistCompleto(itens);
  const coolLeft = Math.max(0, (cooldowns.get(p.id) ?? 0) - now);
  const idx = COLUMNS.findIndex((c) => c.id === p.status_pipeline);
  const bloqueado = pedidoBloqueado(p.status_pipeline);
  const faixa = faixaDoPedido(p);
  const dias = diasNoSetor(p);
  const naColuna = tempoNaColuna(p.status_desde);
  const pronto = prontoParaAnalise(p);
  const setDado =
    (k: keyof Dados) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDados((d) => (d ? { ...d, [k]: e.target.value } : d));

  function editar() {
    setDados(dadosDe(p));
    setEditando(true);
  }

  async function salvarDados(e: React.FormEvent) {
    e.preventDefault();
    if (!dados) return;
    const valor = Number(dados.valor.replace(/\./g, "").replace(",", "."));
    if (!dados.numero_pedido.trim()) {
      toast.error("Informe o número do pedido");
      return;
    }
    if (!dados.vendedor_id || isNaN(valor) || valor <= 0) {
      toast.error("Preencha valor e vendedor");
      return;
    }
    if (dados.cnpj && dados.cnpj.replace(/\D/g, "").length !== 14) {
      toast.error("CNPJ deve ter 14 dígitos");
      return;
    }
    if (!dados.data_entrada_setor) {
      toast.error("Informe a data de entrada no setor");
      return;
    }
    if (dados.estado.trim().length !== 2) {
      toast.error("Estado deve ter 2 letras");
      return;
    }
    const patch = {
      empresa: dados.empresa,
      numero_pedido: dados.numero_pedido.trim(),
      codigo_cliente: dados.codigo_cliente.trim() || null,
      cnpj: dados.cnpj || null,
      razao_social: dados.razao_social.trim() || null,
      tipo: dados.tipo,
      valor,
      vendedor_id: dados.vendedor_id,
      cidade: dados.cidade.trim(),
      estado: dados.estado.trim().toUpperCase(),
      data_entrada_setor: dados.data_entrada_setor,
    };
    setSalvandoDados(true);
    const { error } = await supabase.from("pedidos").update(patch).eq("id", p.id);
    setSalvandoDados(false);
    if (error) {
      toast.error(error.message || "Erro ao conectar. Tente novamente.");
      return;
    }
    patchLocal(p.id, {
      ...patch,
      vendedor: vendedores.find((v) => v.id === patch.vendedor_id) ?? p.vendedor,
    });
    setEditando(false);
    toast.success("Dados do pedido atualizados");
  }

  async function setItem(
    c: ChecklistItem,
    patch: Partial<Pick<ChecklistItem, "recebido" | "validado">>,
  ) {
    setSavingItem(c.id);

    const { error } = await supabase.from("checklist").update(patch).eq("id", c.id);

    setSavingItem(null);

    if (error) {
      toast.error("Erro ao conectar. Tente novamente.");
      return;
    }

    patchLocal(p.id, {
      checklist: p.checklist.map((x) => (x.id === c.id ? { ...x, ...patch } : x)),
    });
  }

  function cobrar() {
    const email = p.vendedor?.email;

    if (!email) {
      toast.error("Vendedor sem e-mail cadastrado");
      return;
    }

    const recebidos = itens.filter((c) => c.recebido).map((c) => c.item);

    const corpo = [
      `Olá ${p.vendedor?.nome ?? ""},`,
      "",
      "O pedido abaixo está aguardando informações para a análise de crédito.",
      "",
      `Código: ${p.codigo_cliente ?? "-"}`,
      `Razão social: ${p.razao_social ?? "-"}`,
      `CNPJ: ${p.cnpj ?? "-"}`,
      `Nº Pedido: ${p.numero_pedido}`,
      `Valor: ${brl(p.valor)}`,
      `Cidade/Estado: ${p.cidade}/${p.estado}`,
      "",
      "Precisamos que você envie:",
      ...aCobrar.map((c) => `- ${c.item}`),
      ...(recebidos.length
        ? ["", `Já recebidos (não precisa reenviar): ${recebidos.join(", ")}.`]
        : []),
      "",
      "Por favor responda este e-mail com os itens acima para que possamos prosseguir com a análise.",
      "",
      "Análise de Crédito Castor",
    ].join("\n");

    const assunto = assuntoEmail(p.codigo_cliente, p.razao_social, p.numero_pedido);

    window.location.href = `mailto:${email}?subject=${encodeURIComponent(
      assunto,
    )}&body=${encodeURIComponent(corpo)}`;

    cooldowns.set(p.id, Date.now() + COOLDOWN_MS);
    setNow(Date.now());

    supabase
      .from("emails_log")
      .insert({
        pedido_id: p.id,
        tipo_email: "cobranca_checklist",
        destinatario: email,
        status_envio: "rascunho_aberto",
      })
      .then(() => {});
  }

  async function salvar() {
    const patch = { observacao: obs || null };

    const { error } = await supabase.from("pedidos").update(patch).eq("id", p.id);

    if (error) {
      toast.error("Erro ao conectar. Tente novamente.");
      return;
    }

    patchLocal(p.id, patch);
    toast.success("Salvo");
  }

  async function negar() {
    const ok = await moverStatus(p, "negado", { observacao: obs || null });

    if (!ok) return;

    try {
      const r = await enviarNegativa({ data: { pedidoId: p.id } });

      if (r.status === "enviado") {
        toast.success(`Negativa enviada para ${r.email}`);
      } else {
        toast(
          r.status === "nao_configurado"
            ? "Pedido negado — e-mail não configurado"
            : "Pedido negado — falha ao enviar e-mail",
          { icon: "⚠️" },
        );
      }
    } catch {
      toast.error("Pedido negado, mas o e-mail falhou");
    }

    onClose();
  }

  async function excluir() {
    if (!confirm(`Excluir definitivamente o pedido #${p.numero_pedido}?`)) {
      return;
    }

    const { error, count } = await supabase
      .from("pedidos")
      .delete({ count: "exact" })
      .eq("id", p.id);

    if (error || !count) {
      toast.error("Somente o administrador pode excluir cartões");
      return;
    }

    toast.success("Pedido excluído");
    onClose();
  }

  async function liberar() {
    if (await moverStatus(p, "liberado", { observacao: obs || null })) {
      toast.success("Crédito liberado");
      onClose();
    }
  }

  async function setCampo(patch: Partial<Pick<Pedido, "responsavel" | "prioridade">>) {
    const { error } = await supabase.from("pedidos").update(patch).eq("id", p.id);

    if (error) {
      toast.error("Erro ao conectar. Tente novamente.");
      return;
    }

    patchLocal(p.id, patch);
  }

  const Info = ({ k, v }: { k: string; v: string }) => (
    <div className="min-w-0">
      <div className="label-caps">{k}</div>
      <div className="truncate font-medium" title={v}>
        {v}
      </div>
    </div>
  );

  const chip = (on: boolean, onCls: string) =>
    cn(
      "rounded-full border px-2 py-0.5 text-[11px] font-medium",
      on ? `${onCls} border-transparent` : "text-muted-foreground hover:bg-accent",
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-[760px] overflow-y-auto rounded-xl p-0 shadow-xl sm:max-w-[760px]">
        <DialogHeader
          className={cn(
            "border-b px-5 py-3",
            p.prioridade === "urgente" && "bg-danger-soft",
            p.prioridade === "moderado" && "bg-warning-soft",
          )}
        >
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Pedido #{p.numero_pedido}
            <span className="text-sm font-normal text-muted-foreground">
              {STATUS_LABEL[p.status_pipeline]}
            </span>
            {p.prioridade !== "normal" && (
              <span className="flex items-center gap-1 text-xs font-bold uppercase text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" />
                {p.prioridade}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="grid md:grid-cols-2 md:divide-x">
          <div className="space-y-4 p-5">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Dados do pedido</h3>
                {!bloqueado && !editando && (
                  <button
                    onClick={editar}
                    className="flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs hover:bg-accent"
                  >
                    <Pencil className="h-3 w-3" /> Editar
                  </button>
                )}
              </div>

              {editando && dados ? (
                <form onSubmit={salvarDados} className="grid grid-cols-2 gap-2">
                  <label className="col-span-2">
                    <span className="label-caps">Razão social</span>
                    <input
                      className={campo}
                      value={dados.razao_social}
                      onChange={setDado("razao_social")}
                    />
                  </label>
                  <label>
                    <span className="label-caps">Nº do pedido</span>
                    <input
                      className={campo}
                      value={dados.numero_pedido}
                      onChange={setDado("numero_pedido")}
                    />
                  </label>
                  <label>
                    <span className="label-caps">Código do cliente</span>
                    <input
                      className={campo}
                      value={dados.codigo_cliente}
                      onChange={setDado("codigo_cliente")}
                    />
                  </label>
                  <label>
                    <span className="label-caps">CNPJ</span>
                    <input
                      className={campo}
                      value={dados.cnpj}
                      onChange={(e) => setDados({ ...dados, cnpj: mascaraCnpj(e.target.value) })}
                    />
                  </label>
                  <label>
                    <span className="label-caps">Empresa</span>
                    <select className={campo} value={dados.empresa} onChange={setDado("empresa")}>
                      {["09", "10", "20", "30"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="label-caps">Operação</span>
                    <select className={campo} value={dados.tipo} onChange={setDado("tipo")}>
                      <option>Novo</option>
                      <option>Renovação</option>
                    </select>
                  </label>
                  <label>
                    <span className="label-caps">Valor</span>
                    <input
                      inputMode="decimal"
                      className={campo}
                      value={dados.valor}
                      onChange={setDado("valor")}
                    />
                  </label>
                  <label>
                    <span className="label-caps">Cidade</span>
                    <input className={campo} value={dados.cidade} onChange={setDado("cidade")} />
                  </label>
                  <label>
                    <span className="label-caps">Estado</span>
                    <input
                      maxLength={2}
                      className={`${campo} uppercase`}
                      value={dados.estado}
                      onChange={(e) => setDados({ ...dados, estado: e.target.value.toUpperCase() })}
                    />
                  </label>
                  <label>
                    <span className="label-caps">Entrada no setor</span>
                    <input
                      type="date"
                      className={campo}
                      value={dados.data_entrada_setor}
                      onChange={setDado("data_entrada_setor")}
                    />
                  </label>
                  <div className="col-span-2">
                    <span className="label-caps">Vendedor</span>
                    <VendedorSelect
                      className={campo}
                      vendedores={vendedores}
                      value={dados.vendedor_id}
                      onChange={(id) => setDados((d) => (d ? { ...d, vendedor_id: id } : d))}
                      onVendedorCriado={onVendedorCriado}
                    />
                  </div>
                  <div className="col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditando(false)}
                      className="rounded-lg border px-3 py-1.5 text-sm hover:bg-accent"
                    >
                      Cancelar
                    </button>
                    <button
                      disabled={salvandoDados}
                      className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
                    >
                      {salvandoDados ? "Salvando…" : "Salvar dados"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <Info k="Razão social" v={p.razao_social ?? "—"} />
                    </div>

                    <Info k="Código" v={p.codigo_cliente ?? "—"} />
                    <Info k="CNPJ" v={p.cnpj ?? "—"} />
                    <Info k="Empresa" v={p.empresa} />
                    <Info k="Operação" v={p.tipo} />
                    <Info k="Valor" v={brl(p.valor)} />

                    <div>
                      <div className="label-caps mb-0.5">Tipo</div>
                      <select
                        disabled={bloqueado}
                        value={p.prioridade}
                        onChange={(e) =>
                          setCampo({
                            prioridade: e.target.value as Prioridade,
                          })
                        }
                        className="w-full rounded-lg border bg-card px-2 py-1 text-sm disabled:opacity-70"
                      >
                        {PRIORIDADES.map((x) => (
                          <option key={x.value} value={x.value}>
                            {x.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 text-sm">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                    {p.cidade}/{p.estado}
                  </div>

                  <div className="flex items-start gap-2 text-sm">
                    <Mail className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                    <div>
                      <div className="font-semibold">{p.vendedor?.nome}</div>
                      <div className="text-xs text-muted-foreground">{p.vendedor?.email}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="label-caps">Entrada no setor</span>
                    <span>{new Date(`${p.data_entrada_setor}T12:00:00`).toLocaleDateString("pt-BR")}</span>
                    <span
                      title={`Prazo de ${PRAZO_SETOR_DIAS} dias corridos`}
                      className={cn(
                        "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold",
                        faixa ? SELO_FAIXA[faixa] : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Clock className="h-3 w-3" />
                      {plural(dias, "dia", "dias")} no setor
                    </span>
                  </div>
                  {naColuna.texto && (
                    <div className={cn("text-xs", naColuna.parado ? "font-semibold text-destructive" : "text-muted-foreground")}>
                      Em {STATUS_LABEL[p.status_pipeline]} {naColuna.texto}
                    </div>
                  )}
                </>
              )}

              <div>
                <div className="label-caps mb-1">Responsável</div>
                <select
                  disabled={bloqueado}
                  value={p.responsavel}
                  onChange={(e) =>
                    setCampo({
                      responsavel: e.target.value as Pedido["responsavel"],
                    })
                  }
                  className="w-full rounded-lg border bg-card px-2 py-1.5 text-sm disabled:opacity-70"
                >
                  {RESPONSAVEIS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="space-y-1">
              <h3 className="text-sm font-semibold">Checklist</h3>

              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1.5 text-sm">
                <span />
                <span className="label-caps text-center">Vendedor</span>
                <span className="label-caps text-center">Processo</span>

                {itens.map((c) => (
                  <div key={c.id} className="contents">
                    <span className="flex min-w-0 items-center gap-1">
                      {savingItem === c.id && <Loader2 className="h-3 w-3 shrink-0 animate-spin" />}
                      <span className="truncate" title={c.item}>
                        {c.item}
                      </span>
                    </span>

                    <button
                      disabled={bloqueado || savingItem === c.id}
                      onClick={() => setItem(c, { recebido: !c.recebido })}
                      className={chip(c.recebido, "bg-warning text-primary-foreground")}
                    >
                      {c.recebido ? "Recebido" : "Não recebido"}
                    </button>

                    <button
                      disabled={bloqueado || savingItem === c.id}
                      onClick={() => setItem(c, { validado: !c.validado })}
                      className={cn(
                        chip(c.validado, "bg-success text-primary-foreground"),
                        "flex items-center gap-1",
                      )}
                    >
                      {c.validado && <Check className="h-3 w-3" />}
                      {LEVANTAMENTO.has(c.item) ? "OK" : "Validar"}
                    </button>
                  </div>
                ))}
              </div>

              <p className="pt-1 text-[11px] text-muted-foreground">
                <b>Vendedor:</b> o que ele já mandou. <b>Processo:</b> o que você levantou/conferiu.
                Dá para liberar ou negar mesmo com itens pendentes.
              </p>

              {aCobrar.length > 0 && !bloqueado && (
                <button
                  disabled={sending || coolLeft > 0}
                  onClick={cobrar}
                  className="mt-2 flex w-full items-center gap-2 rounded-lg border border-warning bg-warning-soft px-3 py-2 text-left text-sm text-warning-ink disabled:opacity-60"
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  {sending
                    ? "Enviando..."
                    : coolLeft > 0
                      ? `Aguarde ${Math.ceil(coolLeft / 1000)}s para cobrar novamente`
                      : `Cobrar vendedor — solicitar: ${aCobrar.map((c) => c.item).join(", ")}`}
                </button>
              )}
            </section>
          </div>

          <div className="space-y-4 p-5">
            <section>
              <h3 className="mb-2 text-sm font-semibold">Pipeline</h3>

              <div className="flex flex-wrap items-center gap-1">
                {COLUMNS.map((c, i) => {
                  const final = p.status_pipeline === "liberado" || p.status_pipeline === "negado";
                  const current = c.id === p.status_pipeline;
                  const done = !current && (final ? i < 4 : i < idx);

                  return (
                    <span
                      key={c.id}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-medium",
                        current
                          ? "bg-primary text-primary-foreground"
                          : done
                            ? "bg-success-soft text-success-ink"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {c.short}
                    </span>
                  );
                })}
              </div>

              {p.status_pipeline === "alcada_1" && (
                <button
                  onClick={() => moverStatus(p, "alcada_2")}
                  className="mt-3 w-full rounded-lg bg-col-a2 px-3 py-2 text-sm font-medium hover:opacity-90"
                >
                  Enviar para Gerência/Direção
                </button>
              )}

              {pronto && (
                <div className="mt-3 rounded-lg border border-success/60 bg-success-soft p-3 text-sm text-success-ink">
                  <p>
                    <b>Sugestão:</b> referências comerciais e documentos já estão validados. Este pedido pode ir
                    para Analisando.
                  </p>
                  <button
                    onClick={() => moverStatus(p, "alcada_1")}
                    className="mt-2 flex items-center gap-1 rounded-lg bg-success px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                  >
                    <ArrowRight className="h-4 w-4" /> Mover para Analisando
                  </button>
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Linha do tempo</h3>
              <LinhaDoTempo pedido={p} />
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Observação</h3>
              <textarea
                readOnly={bloqueado}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                rows={9}
                placeholder="Anotações sobre este pedido, inclusive o motivo se for negado…"
                className={cn(
                  "w-full rounded-lg border bg-card p-2 text-sm",
                  bloqueado && "bg-muted",
                )}
              />
            </section>

            <HistoricoCliente cnpj={p.cnpj} codigo={p.codigo_cliente} excluirId={p.id} />
          </div>
        </div>

        {bloqueado ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted px-5 py-3 text-sm">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Lock className="h-4 w-4" />
              Pedido {p.status_pipeline === "liberado" ? "liberado" : "negado"}: edição bloqueada.
              Para corrigir, mova o cartão para outra coluna.
            </span>
            {isAdmin && (
              <button
                onClick={excluir}
                className="flex items-center gap-1 rounded-lg border border-destructive px-3 py-2 text-sm font-medium text-destructive hover:bg-danger-soft"
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap justify-between gap-2 border-t px-5 py-3">
            <div className="flex gap-2">
              <button
                onClick={negar}
                className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground hover:opacity-90"
              >
                Negar crédito
              </button>

              {isAdmin && (
                <button
                  onClick={excluir}
                  className="flex items-center gap-1 rounded-lg border border-destructive px-3 py-2 text-sm font-medium text-destructive hover:bg-danger-soft"
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir
                </button>
              )}
            </div>

            <button
              onClick={salvar}
              className="rounded-lg border bg-secondary px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Salvar
            </button>

            <button
              onClick={liberar}
              title={completo ? undefined : "Há itens do checklist sem validar"}
              className="rounded-lg bg-success px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Liberar crédito
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
