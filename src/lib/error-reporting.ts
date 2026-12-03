/** Registra um erro da tela no console do navegador, com a rota e o contexto. */
export function reportarErro(error: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  console.error("[erro na tela]", error, { rota: window.location.pathname, ...context });
}
