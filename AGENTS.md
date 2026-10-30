<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Credit rules live in src/lib/rules.ts and src/lib/prazo.ts (10-day sector deadline colors); the liberado/negado edit lock is also enforced by a DB trigger — keep both in sync. Negar no longer needs a motivo (it goes in observação).
- Emails are sent from server functions in src/lib/email.functions.ts; missing RESEND_API_KEY logs status "nao_configurado" instead of failing.
- Vendedores: `nome` is the first name only (used in "Olá ..." of every e-mail); `nome_completo` matches the seller name pasted in Pedidos em aberto (src/lib/pendencias.ts `acharVendedor`). Migration 0006.
- CNPJs tab: POST /api/ligacoes (src/routes/api/ligacoes.ts → src/lib/ligacoes.ts) queries BrasilAPI then CNPJá open (both free, no key, no cache) and returns Mermaid text + topics; Mermaid is loaded from jsDelivr in the browser.
