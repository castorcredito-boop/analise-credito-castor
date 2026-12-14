import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { acharVendedor, nomeCurto, type Pendencia } from "@/lib/pendencias";
import {
  MOTIVOS_ORDEM_ATO, montarEmailOrdemAto, validarOrdemAto,
  type ModalidadeOrdemAto, type DadosOrdemAto,
} from "@/lib/ordem-ato";
import type { Vendedor } from "@/types";

type Props = {
  lista: Pendencia[];
  vendedores: Vendedor[];
  pedidoInicial?: string;
  onFechar: () => void;
};

export function ModalOrdemAto({ lista, vendedores, pedidoInicial = "", onFechar }: Props) {
  const [numero, setNumero] = useState(pedidoInicial);
  const [modalidade, setModalidade] = useState<ModalidadeOrdemAto>("ordem_pagamento");
  const [percentual, setPercentual] = useState<string>("50");
  const [motivos, setMotivos] = useState<string[]>([]);
  const [outro, setOutro] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const pedido = useMemo(
    () => lista.find((p) => p.pedido.trim() === numero.trim()),
    [lista, numero],
  );

  function alternarMotivo(m: string) {
    setMotivos((atual) => (atual.includes(m) ? atual.filter((x) => x !== m) : [...atual, m]));
  }

  function abrirEmail() {
    if (!pedido) { setErro("Pedido não encontrado na lista atual. Confira o número."); return; }
    const dados: DadosOrdemAto = {
      modalidade,
      percentualAto: modalidade === "ato" ? Number(percentual.replace(",", ".")) : null,
      motivos: MOTIVOS_ORDEM_ATO.filter((m) => motivos.includes(m)),
      outroMotivo: outro,
    };
    const falha = validarOrdemAto(dados);
    if (falha) { setErro(falha); return; }
    const v = acharVendedor(pedido.vendedor, vendedores);
    const { assunto, corpo } = montarEmailOrdemAto(pedido, nomeCurto(pedido.vendedor, v), dados);
    window.location.href = `mailto:${v?.email ?? ""}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
    onFechar();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onFechar}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border bg-card p-5 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Ordem de pagamento / ATO</h2>
          <button onClick={onFechar} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        <label className="mb-1 block text-sm font-medium">Número do pedido</label>
        <input
          value={numero}
          onChange={(e) => { setNumero(e.target.value); setErro(null); }}
          placeholder="Ex.: 712199"
          className="mb-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <p className="mb-4 text-xs text-muted-foreground">
          {numero && !pedido ? "Pedido não está na lista atual." : pedido ? `${pedido.cliente} · ${pedido.vendedor || "sem vendedor"}` : "Digite o número, como aparece na lista."}
        </p>

        <label className="mb-1 block text-sm font-medium">Modalidade</label>
        <div className="mb-4 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" checked={modalidade === "ordem_pagamento"} onChange={() => setModalidade("ordem_pagamento")} />
            Ordem de pagamento
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={modalidade === "ato"} onChange={() => setModalidade("ato")} />
            ATO
          </label>
        </div>

        {modalidade === "ato" && (
          <div className="mb-4">
            <label className="mb-1 block text-sm font-medium">Percentual do ATO (%)</label>
            <input
              inputMode="decimal"
              value={percentual}
              onChange={(e) => setPercentual(e.target.value)}
              className="w-32 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        )}

        <label className="mb-1 block text-sm font-medium">Motivos</label>
        <div className="mb-4 grid gap-1.5">
          {MOTIVOS_ORDEM_ATO.map((m) => (
            <label key={m} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={motivos.includes(m)} onChange={() => alternarMotivo(m)} />
              {m}
            </label>
          ))}
        </div>

        <label className="mb-1 block text-sm font-medium">Outro motivo (opcional)</label>
        <textarea
          rows={3}
          value={outro}
          onChange={(e) => setOutro(e.target.value)}
          placeholder="Descreva um motivo que não está na lista"
          className="mb-4 w-full rounded-md border bg-background p-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        />

        {erro && <p className="mb-3 text-sm text-destructive">{erro}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onFechar} className="rounded-lg border px-3 py-1.5 text-sm hover:bg-accent">Cancelar</button>
          <button onClick={abrirEmail} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            Abrir e-mail
          </button>
        </div>
      </div>
    </div>
  );
}
