import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { MAX_CNPJS, analisarCnpjs } from "@/lib/ligacoes";

/** Só quem está logado no painel pode consultar (token do Supabase no cabeçalho Authorization). */
async function logado(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const url = process.env["SUPABASE_URL"];
  const chave = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !chave) return false;
  const { data } = await createClient(url, chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.getUser(token);
  return !!data.user;
}

/**
 * POST /api/ligacoes com { "cnpjs": ["12.345.678/0001-90", ...] }.
 * Devolve { mermaid, topicos, semLigacao, naoConsultados, empresas }.
 */
export const Route = createFileRoute("/api/ligacoes")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await logado(request)))
          return Response.json({ erro: "Faça login no painel." }, { status: 401 });
        const corpo = (await request.json().catch(() => null)) as { cnpjs?: unknown } | null;
        const cnpjs = Array.isArray(corpo?.cnpjs) ? corpo.cnpjs.map(String) : [];
        if (!cnpjs.length)
          return Response.json({ erro: "Informe pelo menos um CNPJ." }, { status: 400 });
        if (cnpjs.length > MAX_CNPJS)
          return Response.json(
            { erro: `Máximo de ${MAX_CNPJS} CNPJs por consulta.` },
            { status: 400 },
          );
        return Response.json(await analisarCnpjs(cnpjs));
      },
    },
  },
});
