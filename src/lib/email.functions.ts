import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assuntoEmail, itensACobrar } from "@/lib/rules";
import type { ChecklistItem } from "@/types";

const fmt = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function layout(headerBg: string, titleColor: string, title: string, body: string) {
  return `<div style="font-family:Arial,sans-serif;background:#fff;max-width:560px;margin:0 auto;border:1px solid #E5E4E0;border-radius:8px;overflow:hidden">
  <div style="background:${headerBg};padding:20px"><h2 style="margin:0;color:${titleColor};font-size:18px">${title}</h2></div>
  <div style="padding:20px;color:#1A1918;font-size:14px">${body}</div>
  <div style="background:#F5F5F5;padding:12px 20px;color:#6B6966;font-size:12px">Análise de Crédito — Sistema Interno</div></div>`;
}
type DadosEmail = { numero_pedido: string; valor: number; cidade: string; estado: string; razao_social: string | null; cnpj: string | null; codigo_cliente: string | null };
function tabela(p: DadosEmail) {
  const row = (k: string, v: string) => `<tr><td style="padding:6px 0;color:#6B6966">${k}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`;
  return `<table style="width:100%;border-collapse:collapse;margin:12px 0">${row("Código", p.codigo_cliente ?? "-")}${row("Razão social", p.razao_social ?? "-")}${row("CNPJ", p.cnpj ?? "-")}${row("Nº Pedido", p.numero_pedido)}${row("Valor", fmt(p.valor))}${row("Cidade/Estado", `${p.cidade}/${p.estado}`)}</table>`;
}

async function enviar(to: string, subject: string, html: string): Promise<"enviado" | "falhou" | "nao_configurado"> {
  const key = process.env["RESEND_API_KEY"];
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!key) return "nao_configurado";
  const from = `${process.env["EMAIL_FROM_NAME"] ?? "Análise de Crédito"} <${process.env["EMAIL_FROM"] ?? "onboarding@resend.dev"}>`;
  const viaGateway = !!lovableKey;
  const res = await fetch(viaGateway ? "https://connector-gateway.lovable.dev/resend/emails" : "https://api.resend.com/emails", {
    method: "POST",
    headers: viaGateway
      ? { "Content-Type": "application/json", Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": key }
      : { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!res.ok) { console.error("Resend falhou", res.status, await res.text()); return "falhou"; }
  return "enviado";
}

const input = (d: unknown) => {
  const id = (d as { pedidoId?: unknown })?.pedidoId;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("pedidoId inválido");
  return { pedidoId: id };
};

export const enviarCobranca = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: p, error } = await sb.from("pedidos").select("*, vendedor:vendedores(*), checklist(*)").eq("id", data.pedidoId).single();
    if (error || !p) throw new Error("Pedido não encontrado");
    const pend = itensACobrar(p.checklist as ChecklistItem[]);
    const recebidos = (p.checklist as ChecklistItem[]).filter((c) => c.recebido).map((c) => c.item);
    if (!pend.length) return { message: "Todos OK", status: "ok" as const, email: p.vendedor!.email };
    const html = layout("#F5F5F5", "#1A1918", "Pedido Bloqueado — Informações Pendentes",
      `<p>Olá ${esc(p.vendedor!.nome)},</p><p>O pedido abaixo está aguardando informações para a análise de crédito.</p>${tabela(p)}
      <div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:12px;margin:12px 0"><strong>Precisamos que você envie:</strong><ul style="margin:6px 0 0">${pend.map((c) => `<li>${esc(c.item)}</li>`).join("")}</ul></div>
      ${recebidos.length ? `<p style="color:#6B6966;font-size:13px">Já recebidos (não precisa reenviar): ${recebidos.map(esc).join(", ")}.</p>` : ""}
      <p>Por favor responda este e-mail com os itens acima para que possamos prosseguir com a análise.</p>`);
    const status = await enviar(p.vendedor!.email, assuntoEmail(p.codigo_cliente, p.razao_social, p.numero_pedido), html);
    await sb.from("emails_log").insert({ pedido_id: p.id, tipo_email: "cobranca_checklist", destinatario: p.vendedor!.email, status_envio: status });
    return { message: "ok", status, email: p.vendedor!.email };
  });

export const enviarNegativa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: p, error } = await sb.from("pedidos").select("*, vendedor:vendedores(*)").eq("id", data.pedidoId).single();
    if (error || !p) throw new Error("Pedido não encontrado");
    if ((p.motivo_recusa ?? "").trim().length < 10) throw new Error("Preencha o motivo antes de negar");
    const html = layout("#FEF2F2", "#DC2626", "Crédito Não Aprovado",
      `<p>Olá ${esc(p.vendedor!.nome)},</p><p>Informamos o resultado da análise de crédito do pedido abaixo.</p>${tabela(p)}
      <div style="background:#FEE2E2;border:1px solid #DC2626;border-radius:6px;padding:12px;margin:12px 0"><strong style="color:#DC2626">Motivo:</strong><p style="margin:6px 0 0">${esc(p.motivo_recusa!)}</p></div>
      <p>Para solicitar reavaliação com novas informações, entre em contato com a equipe de análise.</p>`);
    const status = await enviar(p.vendedor!.email, assuntoEmail(p.codigo_cliente, p.razao_social, p.numero_pedido), html);
    await sb.from("emails_log").insert({ pedido_id: p.id, tipo_email: "negativa_credito", destinatario: p.vendedor!.email, status_envio: status });
    return { status, email: p.vendedor!.email };
  });
