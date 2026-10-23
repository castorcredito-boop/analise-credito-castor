import { useNavigate } from "@tanstack/react-router";
import { LogOut, Search, ShieldCheck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { VendedoresButton } from "@/components/modals/VendedoresButton";

type TopBarProps = {
  email: string;
  busca: string;
  onBuscaChange: (valor: string) => void;
  onVendedoresChange: () => void;
};

export function TopBar({ email, busca, onBuscaChange, onVendedoresChange }: TopBarProps) {
  const navigate = useNavigate();

  return (
    <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <span className="font-semibold">Análise de Crédito</span>
        <span className="text-muted-foreground">/ Pedidos</span>
      </div>

      <div className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

        <input
          type="text"
          value={busca}
          onChange={(event) => onBuscaChange(event.target.value)}
          placeholder="Pesquisar pedido, cliente, CNPJ, cidade ou vendedor"
          className="h-9 w-full rounded-lg border bg-background py-2 pl-9 pr-9 text-sm outline-none focus:ring-2 focus:ring-ring"
        />

        {busca && (
          <button
            type="button"
            onClick={() => onBuscaChange("")}
            aria-label="Limpar pesquisa"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 text-sm">
        <VendedoresButton onChange={onVendedoresChange} />
        <span className="hidden text-muted-foreground sm:inline">{email}</span>

        <button
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/login", replace: true });
          }}
          className="flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:bg-accent"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair
        </button>
      </div>
    </header>
  );
}
