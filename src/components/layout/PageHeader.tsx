import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserEmail } from "@/hooks/useAuth";

/** Cabeçalho das abas do painel: título, ações da página, e-mail do usuário e Sair. */
export function PageHeader({ titulo, children }: { titulo: string; children?: ReactNode }) {
  const navigate = useNavigate();
  const email = useUserEmail();

  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <span className="font-semibold">Análise de Crédito</span>
        <span className="text-muted-foreground">/ {titulo}</span>
      </div>

      <div className="flex items-center gap-3 text-sm">
        {children}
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
