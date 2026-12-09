import { Link } from "@tanstack/react-router";
import { BarChart3, Building2, ClipboardList, Home, KanbanSquare, Mail, Search } from "lucide-react";

export const ABAS = [
  { to: "/inicio", label: "Início", icon: Home },
  { to: "/kanban", label: "Análise de crédito", icon: KanbanSquare },
  { to: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { to: "/cnpjs", label: "CNPJs", icon: Building2 },
  { to: "/informacoes-comerciais", label: "Informações comerciais", icon: Mail },
  { to: "/pendencias", label: "Pedidos em aberto", icon: ClipboardList },
  { to: "/buscar-concentre", label: "Buscar Concentre", icon: Search },
] as const;

/** Menu de abas fixo no topo de todas as páginas que exigem login. */
export function AppNav() {
  return (
    <nav className="flex shrink-0 gap-1 overflow-x-auto border-b bg-foreground px-2 text-sm">
      {ABAS.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          className="flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-background/70 hover:text-background"
          activeProps={{ className: "!border-primary !text-background font-medium" }}
        >
          <Icon className="h-4 w-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
