import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, Building2, ClipboardList, KanbanSquare, Mail } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";

export const Route = createFileRoute("/_authenticated/inicio")({
  head: () => ({
    meta: [
      { title: "Painel — Análise de Crédito" },
      { name: "description", content: "Painel central da análise de crédito." },
    ],
  }),
  component: InicioPage,
});

const CARTOES = [
  {
    to: "/kanban",
    icon: KanbanSquare,
    titulo: "Análise de crédito",
    texto: "Quadro dos pedidos bloqueados: triagem, preparação, análise e liberação.",
  },
  {
    to: "/dashboard",
    icon: BarChart3,
    titulo: "Dashboard",
    texto: "Entradas, liberados, cancelados e bloqueados por unidade, por dia e por mês.",
  },
  {
    to: "/cnpjs",
    icon: Building2,
    titulo: "CNPJs",
    texto: "Informe vários CNPJs e veja as ligações entre as empresas: sócios, matriz e filial, endereço e contatos.",
  },
  {
    to: "/informacoes-comerciais",
    icon: Mail,
    titulo: "Solicitar informações comerciais",
    texto: "Busque o cliente pelo CNPJ e abra um e-mail pronto. Você escolhe os destinatários.",
  },
  {
    to: "/pendencias",
    icon: ClipboardList,
    titulo: "Pedidos em aberto",
    texto: "Cole a tabela do painel e cobre os vendedores por e-mail: BLU, CIELO, títulos em atraso e no prazo.",
  },
] as const;

function InicioPage() {
  return (
    <>
      <PageHeader titulo="Início" />
      <main className="mx-auto w-full max-w-5xl p-4 sm:p-8">
        <h1 className="mb-1 text-xl font-semibold">Painel Castor</h1>
        <p className="mb-6 text-sm text-muted-foreground">Escolha por onde começar.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {CARTOES.map(({ to, icon: Icon, titulo, texto }) => (
            <Link
              key={to}
              to={to}
              className="group flex gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <div className="font-semibold group-hover:text-primary">{titulo}</div>
                <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
