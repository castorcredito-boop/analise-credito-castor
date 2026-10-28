import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { VendedoresButton } from "@/components/modals/VendedoresButton";

export function TopBar({ email }: { email: string }) {
  const navigate = useNavigate();
  return (
    <header className="flex h-12 items-center justify-between border-b bg-card px-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <span className="font-semibold">Análise de Crédito</span>
        <span className="text-muted-foreground">/ Pedidos</span>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <Link to="/pendencias" className="rounded-lg border px-2.5 py-1 hover:bg-accent">
          Pedidos em aberto
        </Link>
        <VendedoresButton />
        <span className="hidden text-muted-foreground sm:inline">{email}</span>
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/login", replace: true });
          }}
          className="flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:bg-accent"
        >
          <LogOut className="h-3.5 w-3.5" /> Sair
        </button>
      </div>
    </header>
  );
}
