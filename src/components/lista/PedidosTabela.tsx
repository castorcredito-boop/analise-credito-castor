import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, FilterX } from "lucide-react";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/rules";
import {
  FILTROS_VAZIOS,
  distintos,
  nomePrioridade,
  progressoChecklist,
  type Chave,
  type Filtros,
  type Ordem,
} from "@/lib/pedidos-lista";
import { COLUMNS, PRIORIDADES, RESPONSAVEIS, type Pedido, type Vendedor } from "@/types";

const field =
  "h-8 rounded-md border bg-card px-2 text-xs outline-none focus:ring-2 focus:ring-ring/30";

const CABECALHO: { chave: Chave; titulo: string; className?: string }[] = [
  { chave: "numero_pedido", titulo: "Pedido" },
  { chave: "empresa", titulo: "Emp." },
  { chave: "razao_social", titulo: "Cliente" },
  { chave: "codigo_cliente", titulo: "Cód." },
  { chave: "cidade", titulo: "Cidade/UF" },
  { chave: "valor", titulo: "Valor", className: "text-right" },
  { chave: "tipo", titulo: "Operação" },
  { chave: "vendedor", titulo: "Vendedor" },
  { chave: "responsavel", titulo: "Responsável" },
  { chave: "prioridade", titulo: "Prioridade" },
  { chave: "status", titulo: "Status" },
  { chave: "checklist", titulo: "Checklist" },
  { chave: "created_at", titulo: "Entrada" },
  { chave: "updated_at", titulo: "Atualizado" },
];

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function FiltrosLista({
  todos,
  vendedores,
  filtros,
  onChange,
}: {
  todos: Pedido[];
  vendedores: Vendedor[];
  filtros: Filtros;
  onChange: (f: Filtros) => void;
}) {
  const set = (k: keyof Filtros) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...filtros, [k]: e.target.value });
  const ufs = distintos(todos, (p) => p.estado?.toUpperCase());
  const tipos = distintos(todos, (p) => p.tipo);
  const empresas = distintos(todos, (p) => p.empresa);
  const ativos = Object.values(filtros).some(Boolean);
  return (
    <div className="flex flex-wrap items-end gap-2 border-b bg-card px-4 py-2">
      <select aria-label="Status" value={filtros.status} onChange={set("status")} className={field}>
        <option value="">Todos os status</option>
        {COLUMNS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Prioridade"
        value={filtros.prioridade}
        onChange={set("prioridade")}
        className={field}
      >
        <option value="">Todas as prioridades</option>
        {PRIORIDADES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Vendedor"
        value={filtros.vendedor}
        onChange={set("vendedor")}
        className={field}
      >
        <option value="">Todos os vendedores</option>
        {vendedores.map((v) => (
          <option key={v.id} value={v.id}>
            {v.nome}
          </option>
        ))}
      </select>
      <select aria-label="UF" value={filtros.uf} onChange={set("uf")} className={field}>
        <option value="">Todas as UFs</option>
        {ufs.map((u) => (
          <option key={u}>{u}</option>
        ))}
      </select>
      <select aria-label="Operação" value={filtros.tipo} onChange={set("tipo")} className={field}>
        <option value="">Todas as operações</option>
        {tipos.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <select
        aria-label="Empresa"
        value={filtros.empresa}
        onChange={set("empresa")}
        className={field}
      >
        <option value="">Todas as empresas</option>
        {empresas.map((t) => (
          <option key={t} value={t}>
            Emp. {t}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1 text-xs text-muted-foreground">
        Entrada de
        <input type="date" value={filtros.de} onChange={set("de")} className={field} />
      </label>
      <label className="flex items-center gap-1 text-xs text-muted-foreground">
        até
        <input type="date" value={filtros.ate} onChange={set("ate")} className={field} />
      </label>
      {ativos && (
        <button
          onClick={() => onChange(FILTROS_VAZIOS)}
          className="flex h-8 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <FilterX className="h-3.5 w-3.5" /> Limpar filtros
        </button>
      )}
    </div>
  );
}

export function PedidosTabela({
  pedidos,
  loading,
  ordem,
  onOrdem,
  onOpen,
}: {
  pedidos: Pedido[];
  loading: boolean;
  ordem: Ordem;
  onOrdem: (o: Ordem) => void;
  onOpen: (id: string) => void;
}) {
  const total = pedidos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[1200px] border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-10 bg-muted text-left text-xs">
          <tr>
            {CABECALHO.map((c) => {
              const ativa = ordem.chave === c.chave;
              const Icone = !ativa ? ArrowUpDown : ordem.asc ? ArrowUp : ArrowDown;
              return (
                <th
                  key={c.chave}
                  aria-sort={ativa ? (ordem.asc ? "ascending" : "descending") : "none"}
                  className={cn("whitespace-nowrap border-b px-2 py-2 font-semibold", c.className)}
                >
                  <button
                    onClick={() => onOrdem({ chave: c.chave, asc: ativa ? !ordem.asc : true })}
                    className={cn(
                      "inline-flex items-center gap-1 hover:text-foreground",
                      ativa ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {c.titulo}
                    <Icone className={cn("h-3 w-3", !ativa && "opacity-40")} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td
                colSpan={CABECALHO.length}
                className="px-3 py-8 text-center text-muted-foreground"
              >
                Carregando pedidos…
              </td>
            </tr>
          )}
          {!loading && pedidos.length === 0 && (
            <tr>
              <td
                colSpan={CABECALHO.length}
                className="px-3 py-8 text-center text-muted-foreground"
              >
                Nenhum pedido com esses filtros.
              </td>
            </tr>
          )}
          {pedidos.map((p) => {
            const col = COLUMNS.find((c) => c.id === p.status_pipeline);
            const resp = RESPONSAVEIS.find((r) => r.value === p.responsavel);
            const { validados, total: tot } = progressoChecklist(p);
            return (
              <tr
                key={p.id}
                onClick={() => onOpen(p.id)}
                className={cn(
                  "cursor-pointer hover:bg-accent [&>td]:border-b [&>td]:px-2 [&>td]:py-1.5",
                  p.prioridade === "urgente" && "bg-danger-soft",
                  p.prioridade === "moderado" && "bg-warning-soft",
                )}
              >
                <td className="whitespace-nowrap font-semibold">#{p.numero_pedido}</td>
                <td>{p.empresa}</td>
                <td className="max-w-[260px]">
                  <div className="truncate" title={p.razao_social ?? ""}>
                    {p.razao_social || <span className="text-muted-foreground">—</span>}
                  </div>
                  {p.cnpj && (
                    <div className="font-mono text-[11px] text-muted-foreground">{p.cnpj}</div>
                  )}
                </td>
                <td>{p.codigo_cliente}</td>
                <td className="whitespace-nowrap">
                  {p.cidade}/{p.estado}
                </td>
                <td className="whitespace-nowrap text-right tabular-nums">{brl(p.valor)}</td>
                <td>{p.tipo}</td>
                <td className="whitespace-nowrap">{p.vendedor?.nome}</td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2.5 w-2.5 rounded-full", resp?.color)} />
                    {resp?.label ?? p.responsavel}
                  </span>
                </td>
                <td className="whitespace-nowrap">
                  {p.prioridade === "normal" ? (
                    <span className="text-muted-foreground">Normal</span>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                        p.prioridade === "urgente"
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-warning text-primary-foreground",
                      )}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {nomePrioridade(p.prioridade)}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2.5 w-2.5 rounded-sm", col?.color)} />
                    {col?.label ?? p.status_pipeline}
                  </span>
                </td>
                <td className="whitespace-nowrap tabular-nums">
                  {tot ? (
                    <span className={validados === tot ? "font-medium text-success-ink" : ""}>
                      {validados}/{tot}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="whitespace-nowrap text-xs">{dataCurta(p.created_at)}</td>
                <td className="whitespace-nowrap text-xs">{dataCurta(p.updated_at)}</td>
              </tr>
            );
          })}
        </tbody>
        {pedidos.length > 0 && (
          <tfoot className="sticky bottom-0 bg-muted text-xs font-semibold">
            <tr className="[&>td]:border-t [&>td]:px-2 [&>td]:py-2">
              <td colSpan={5}>{pedidos.length === 1 ? "1 pedido" : `${pedidos.length} pedidos`}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{brl(total)}</td>
              <td colSpan={CABECALHO.length - 6} />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
