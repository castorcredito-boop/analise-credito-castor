import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Análise de Crédito" },
    { name: "description", content: "Plataforma interna de gestão de pedidos bloqueados." },
    { property: "og:title", content: "Análise de Crédito" },
    { property: "og:description", content: "Plataforma interna de gestão de pedidos bloqueados." },
  ] }),
  beforeLoad: () => { throw redirect({ to: "/kanban" }); },
});
