import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ClipboardEvent } from "react";
import { ArrowLeft, ClipboardPaste, Mail, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { ModalOrdemAto } from "@/components/pendencias/ModalOrdemAto";
import type { Vendedor } from "@/types";
import {
  acharVendedor, diasEmAberto, htmlParaTexto, montarEmail, nomeCurto, parseColado, tipoDe,
  type Pendencia, type TipoPendencia,
} from "@/lib/pendencias";

export const Route = createFileRoute("/_authenticated/pendencias")({
  head: () => ({ meta: [
    { title: "Pedidos em aberto — Análise de Crédito" },
    { name: "description", content: "Pedidos em aberto separados por BLU, CIELO, títulos em atraso e no prazo." },
    { property: "og:title", content: "Pedidos em aberto — Análise de Crédito" },
    { property: "og:description", content: "Pedidos em aberto separados por BLU, CIELO, títulos em atraso e no prazo." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PendenciasPage,
});

const ABAS: { id: TipoPendencia | "todos"; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "blu", label: "BLU" },
  { id: "cielo", label: "CIELO" },
  { id: "motivo20", label: "Títulos em atraso (Motivo 20)" },
  { id: "prazo", label: "No prazo" },
];
const KEY = "pendencias-coladas";

/** Lê a área de transferência preferindo o HTML (mantém a estrutura da tabela). */
async function lerClipboard(): Promise<string> {
  try {
    const itens = await navigator.clipboard.read();
    for (const it of itens) {
      if (it.types.includes("text/html")) {
        const html = await (await it.getType("text/html")).text();
        const t = htmlParaTexto(html);
        if (t) return t;
      }
    }
  } catch { /* cai para readText */ }
  return navigator.clipboard.readText();
}

function PendenciasPage() {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<Pendencia[]>([]);
  const [aba, setAba] = useState<TipoPendencia | "todos">("todos");
  const [vendedores, setVendedores] = useState<Vendedor[]>([]);
  const [colar, setColar] = useState(false);
  const [buscaPedido, setBuscaPedido] = useState(""); // Estado para o campo de busca de pedido
  const [ordemAto, setOrdemAto] = useState<{ pedido: string } | null>(null);

  useEffect(() => {
    const salvo = localStorage.getItem(KEY);
    if (salvo) setLista(parseColado(salvo));
    else setColar(true);
    supabase.from("vendedores").select("*").order("nome").then(({ data }) => setVendedores(data ?? []));
  }, []);

  async function colarDoPainel() {
    try { importar(await lerClipboard()); }
    catch { alert("Não consegui ler a área de transferência. Cole com Ctrl + V no campo abaixo."); setColar(true); }
  }

  // Colar direto no campo (Ctrl+V): converte a tabela copiada e importa na hora
  function aoColar(e: ClipboardEvent<HTMLTextAreaElement>) {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const t = (html && htmlParaTexto(html)) || e.clipboardData.getData("text/plain");
    importar(t);
  }

  function importar(bruto = texto) {
    const r = parseColado(bruto);
    if (!r.length) { alert("Não encontrei pedidos. Copie a tabela inteira, incluindo a linha de títulos."); return; }
    localStorage.setItem(KEY, bruto);
    setLista(r); setTexto(""); setColar(false);
  }


  const contagem = useMemo(() => {
    const c: Record<string, number> = { todos: lista.length };
    lista.forEach((p) => { const t = tipoDe(p); c[t] = (c[t] ?? 0) + 1; });
    return c;
  }, [lista]);

  // Filtra por aba selecionada e também pelo número do pedido digitado na busca
  const visiveis = useMemo(() => {
    let filtrados = aba === "todos" ? lista : lista.filter((p) => tipoDe(p) === aba);
    if (buscaPedido.trim() !== "") {
      const q = buscaPedido.trim().toLowerCase();
      filtrados = filtrados.filter((p) => p.pedido.toLowerCase().includes(q));
    }
    return filtrados;
  }, [lista, aba, buscaPedido]);

  function email(p: Pendencia) {
    const v = acharVendedor(p.vendedor, vendedores);
    const { assunto, corpo } = montarEmail(p, nomeCurto(p.vendedor, v));
    window.location.href = `mailto:${v?.email ?? ""}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-12 items-center justify-between border-b bg-card px-4">
        <div className="flex items-center gap-3">
          <Link to="/kanban" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Kanban
          </Link>
          <span className="font-semibold">Pedidos em aberto</span>
        </div>
        <div className="flex gap-2">
        <button onClick={colarDoPainel} className="flex items-center gap-1 rounded-lg border px-3 py-1 text-sm font-medium hover:bg-accent">
          <ClipboardPaste className="h-4 w-4" /> Colar do painel
        </button>
        <button onClick={() => setColar((x) => !x)} className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-sm font-medium text-primary-foreground hover:opacity-90">
          Atualizar lista
        </button>
        </div>
      </header>

      {colar && (
        <div className="space-y-2 border-b bg-muted p-4">
          <p className="text-sm"><b>Como atualizar:</b> no painel, selecione a tabela inteira (da linha de títulos até o último pedido) e copie com <b>Ctrl + C</b>. Depois clique em <b>Colar do painel</b> ou cole abaixo com <b>Ctrl + V</b> (a importação é feita na hora).</p>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} onPaste={aoColar} rows={6}
            className="w-full rounded-lg border bg-card p-2 font-mono text-xs" placeholder="Cole aqui a tabela de pedidos..." />
          <div className="flex gap-2">
            <button onClick={() => importar()} className="rounded-lg bg-primary px-3 py-1 text-sm font-medium text-primary-foreground">Importar</button>
            {lista.length > 0 && (
              <button onClick={() => { localStorage.removeItem(KEY); setLista([]); }} className="flex items-center gap-1 rounded-lg border px-3 py-1 text-sm text-destructive">
                <Trash2 className="h-3.5 w-3.5" /> Limpar lista atual
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barra de abas e campo de busca reposicionado no canto superior direito (local do quadrado vermelho) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-2">
        <div className="flex flex-wrap gap-1.5">
          {ABAS.map((a) => (
            <button key={a.id} onClick={() => setAba(a.id)}
              className={cn("rounded-full px-3 py-1 text-xs font-medium", aba === a.id ? "bg-foreground text-background" : "border bg-card hover:bg-accent")}>
              {a.label} ({contagem[a.id] ?? 0})
            </button>
          ))}
        </div>
        
        {/* Campo de Busca Rápida por Número de Pedido */}
        <div className="relative flex items-center">
          <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={buscaPedido}
            onChange={(e) => setBuscaPedido(e.target.value)}
            placeholder="Buscar nº do pedido..."
            className="h-8 w-52 rounded-md border bg-background pl-8 pr-7 text-xs outline-none focus:ring-2 focus:ring-primary"
          />
          {buscaPedido && (
            <button onClick={() => setBuscaPedido("")} className="absolute right-2 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card text-left text-xs text-muted-foreground shadow-sm">
            <tr className="border-b">
              {["#", "Empresa", "Motivo", "Código", "Razão social", "Pedido", "Condição de pagamento", "Vendedor", "Dias em aberto", ""].map((h) => <th key={h} className="whitespace-nowrap px-2 py-2">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((p, i) => {
              const d = diasEmAberto(p.emissao);
              const v = acharVendedor(p.vendedor, vendedores);
              return (
                <tr key={`${p.pedido}-${i}`} className="border-b hover:bg-muted/50">
                  <td className="px-2 py-1.5">{i + 1}</td>
                  <td className="px-2 py-1.5">{p.empresa}</td>
                  <td className="px-2 py-1.5">{p.motivo || "0"}</td>
                  <td className="px-2 py-1.5">{p.codigo || "-"}</td>
                  <td className="px-2 py-1.5">{p.cliente || "-"}</td>
                  <td className="px-2 py-1.5 font-medium">{p.pedido}</td>
                  <td className="px-2 py-1.5 font-medium">{p.pagamento || "-"}</td>
                  <td className="px-2 py-1.5">{p.vendedor || "-"}{p.vendedor && !v && <span className="text-muted-foreground" title="Cadastre em Vendedores (aba Análise de crédito) com este nome completo"> (sem e-mail)</span>}</td>
                  <td className={cn("px-2 py-1.5 font-semibold", d === null ? "" : d > 7 ? "text-destructive" : d > 3 ? "text-warning" : "text-success")}>{d ?? "-"}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    <button onClick={() => email(p)} className="flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-xs hover:bg-accent">
                      <Mail className="h-3.5 w-3.5 shrink-0" /> E-mail
                    </button>
                    <button onClick={() => setOrdemAto({ pedido: p.pedido })} className="ml-1 flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-xs hover:bg-accent">
                      Ordem / ATO
                    </button>
                  </td>
                </tr>
              );
            })}
            {!visiveis.length && <tr><td colSpan={10} className="p-6 text-center text-muted-foreground">Nenhum pedido encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {ordemAto && (
        <ModalOrdemAto
          lista={lista}
          vendedores={vendedores}
          pedidoInicial={ordemAto.pedido}
          onFechar={() => setOrdemAto(null)}
        />
      )}
    </div>
  );
}
