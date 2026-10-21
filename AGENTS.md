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

- Credit rules (negar needs 10-char motivo, liberar needs mandatory checklist ok) live in src/lib/rules.ts and are also enforced by a DB trigger — keep both in sync.
- Emails are sent from server functions in src/lib/email.functions.ts; missing RESEND_API_KEY logs status "nao_configurado" instead of failing.
