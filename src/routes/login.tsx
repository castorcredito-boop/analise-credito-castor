import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import toast from "react-hot-toast";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    { title: "Entrar — Análise de Crédito" },
    { name: "description", content: "Acesso à plataforma interna de análise de crédito." },
    { property: "og:title", content: "Entrar — Análise de Crédito" },
    { property: "og:description", content: "Acesso à plataforma interna de análise de crédito." },
  ] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setBusy(false);
    if (error) { toast.error("Credenciais inválidas"); return; }
    navigate({ to: "/inicio" });
  }

  const field = "w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/30";
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2">
          <ShieldCheck className="h-8 w-8 text-primary" />
          <h1 className="text-xl font-semibold">Análise de Crédito</h1>
        </div>
        <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-6">
          <div><label className="label-caps mb-1 block">E-mail</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} /></div>
          <div><label className="label-caps mb-1 block">Senha</label><input type="password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} className={field} /></div>
          <button disabled={busy} className="w-full rounded-lg bg-primary py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
            {busy ? "Aguarde…" : "Entrar"}
          </button>
          <p className="text-center text-xs text-muted-foreground">Sem acesso? Peça ao administrador da ferramenta.</p>
        </form>
      </div>
    </div>
  );
}
