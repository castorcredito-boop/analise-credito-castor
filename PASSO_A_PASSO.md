# Análise de Crédito — Colchões Castor
## Passo a passo completo (instalação fora do Lovable) e manual técnico

---

## 1. O que o sistema faz

Quadro (Kanban) de pedidos bloqueados por crédito. A analista recebe o pedido, cobra do vendedor os itens que faltam, levanta/confere as informações e libera ou nega o crédito. O vendedor recebe e-mails automáticos.

### Colunas do quadro
| Coluna | Código interno |
|---|---|
| Entrada / Triagem | `triagem` |
| Em preparação | `aguardando_info` |
| Analisando | `alcada_1` |
| Gerência/Direção | `alcada_2` |
| Liberado | `liberado` |
| Negado | `negado` |

> Os códigos internos não mudaram (só os nomes na tela), para não perder pedidos antigos.

### Tipo (urgência) do pedido
| Tipo | Cor do cartão |
|---|---|
| Normal | branco |
| Moderado | amarelo |
| Urgente | vermelho claro |

### Checklist duplo (Vendedor x Processo)
Para cada item há duas marcações:

- **Vendedor — Recebido / Não recebido**: o vendedor já mandou o item?
- **Processo — OK / Validar**: a analista levantou ou conferiu o item?
  - "OK" em *Referências comerciais* e *Banco* (a analista liga/manda e-mail e, quando consegue a informação, clica em OK).
  - "Validar" em *Documentos*, *Notas fiscais*, *Instrumento particular de fiança* e *Parecer comercial do vendedor* (ela confere e clica em Validar).

Itens (todos obrigatórios): Referências comerciais, Banco, Documentos, Notas fiscais, Instrumento particular de fiança, Parecer comercial do vendedor.

### Regras de negócio (aplicadas na tela **e** no banco de dados)
1. Só é possível **Liberar** quando todos os itens obrigatórios estão **validados** (coluna Processo).
2. Só é possível **Negar** com motivo de pelo menos 10 caracteres.
3. O e-mail de cobrança pede **somente os itens não recebidos**. O que o vendedor já mandou não é pedido de novo (aparece como "já recebido").
4. Cobrança tem intervalo mínimo de 60 segundos por pedido.
5. Assunto dos e-mails: `Codigo: 999999 - Razão social: XXXXX XXXX`.
6. Ao negar, o vendedor recebe e-mail com o motivo.
7. Campo **Observação** é livre para anotações internas (salvo com o botão **Salvar**).

---

## 2. O que você precisa

| Item | Para quê | Custo |
|---|---|---|
| Computador com **Node.js 20+** (ou Bun) | rodar/compilar | grátis |
| Conta **Supabase** (supabase.com) | banco de dados + login | plano grátis serve |
| Conta **Resend** (resend.com) | envio de e-mails | grátis até 3.000/mês |
| Domínio de e-mail próprio (colchoescastor.com.br) | e-mails chegarem ao vendedor | já possui |
| Conta **Cloudflare** (ou Vercel/Netlify) | colocar o site no ar | grátis |
| Editor de código (VS Code) | ajustes | grátis |

---

## 3. Passo a passo

### Passo 1 — Baixar e abrir o projeto
1. Descompacte `analise-credito-fonte.zip`.
2. Abra a pasta `analise-credito` no VS Code.
3. No terminal, dentro da pasta: `npm install` (ou `bun install`).

### Passo 2 — Criar o banco de dados (Supabase)
1. supabase.com → **New project** → nome "analise-credito", região São Paulo, senha forte (guarde).
2. Aguarde o projeto ficar pronto (~2 min).
3. Menu **SQL Editor** → **New query** → cole todo o conteúdo de `database/schema_completo.sql` → **Run**.
   - Cria tabelas, regras, gatilhos, segurança, 40 vendedores e 12 pedidos de exemplo.
4. Troque os vendedores de exemplo pelos reais (**Table Editor → vendedores**) ou via SQL:
   ```sql
   INSERT INTO vendedores (nome, email) VALUES ('Nome Real', 'email.real@colchoescastor.com.br');
   ```
5. **Authentication → Providers → Email**: deixe ligado. Se não quiser confirmação por e-mail no cadastro, desligue "Confirm email".
6. **Authentication → Users → Add user**: crie os usuários das analistas (Maiara, Janne, Rafael, Gerência).
7. **Project Settings → API**: copie **Project URL**, **Project ref** e a **anon/publishable key**.

### Passo 3 — Configurar o envio de e-mails (Resend)
1. Crie conta em resend.com.
2. **Domains → Add domain** → `colchoescastor.com.br` → cadastre os registros DNS mostrados (TI/provedor do domínio) → aguarde "Verified".
3. **API Keys → Create** → copie a chave (`re_...`).

### Passo 4 — Arquivo de configuração `.env`
Na raiz do projeto, copie `.env.example` para `.env` e preencha:
```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-anon-key
VITE_SUPABASE_PROJECT_ID=SEU-PROJETO
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_PUBLISHABLE_KEY=sua-anon-key
RESEND_API_KEY=re_xxxxxxxx
EMAIL_FROM=credito@colchoescastor.com.br
EMAIL_FROM_NAME=Análise de Crédito Castor
```
> Fora do Lovable **não** use `LOVABLE_API_KEY` — sem ela o sistema envia direto pela Resend.
> Sem `RESEND_API_KEY` o sistema funciona, mas registra o e-mail como "não configurado" sem enviar.

### Passo 5 — Rodar no seu computador
```
npm run dev
```
Abra http://localhost:8080 e entre com um usuário do Passo 2.6.

Teste rápido:
1. **+ Novo pedido** → preencha código, CNPJ, razão social, Tipo = Urgente → cartão aparece vermelho claro.
2. Abra o pedido → marque "Recebido" em Banco → **Cobrar vendedor** → o e-mail pede tudo menos Banco.
3. Arraste para **Liberado** → bloqueia. Clique OK/Validar nos 6 itens → **Liberar crédito** fica disponível.
4. Arraste para **Negado** sem motivo → bloqueia e abre o pedido.
5. Testes automáticos: `npm test` (5 testes devem passar).

### Passo 6 — Colocar no ar (Cloudflare Workers — padrão do projeto)
1. `npm install -g wrangler` e `wrangler login`.
2. `npm run build`.
3. `wrangler deploy` seguindo a instrução impressa no fim do build (pasta `.output`).
4. Cloudflare → seu Worker → **Settings → Variables**: cadastre as mesmas variáveis do `.env` (`RESEND_API_KEY` como *secret*).
5. Supabase → **Authentication → URL Configuration**: coloque o endereço publicado em "Site URL".

> Alternativa mais simples: manter no Lovable e clicar em **Publicar** — nada deste passo é necessário.
> Para Vercel/Netlify, ajuste o alvo de build do Nitro no `vite.config.ts` (ex.: preset `vercel`).

### Passo 7 — Finalização / entrega
- [ ] Vendedores reais cadastrados
- [ ] Usuários das analistas criados
- [ ] Domínio verificado na Resend e e-mail de teste recebido
- [ ] Site publicado e Site URL configurada no Supabase
- [ ] Pedidos de exemplo apagados: `DELETE FROM pedidos WHERE numero_pedido LIKE '6521%';` (apague antes os registros ligados em checklist, historico_status e emails_log)

---

## 4. Mapa dos arquivos (para o TI)

| Arquivo | Função |
|---|---|
| `src/types/index.ts` | Nomes das colunas, responsáveis, tipos de urgência, itens do checklist |
| `src/lib/rules.ts` | Regras: liberar, negar, itens a cobrar, assunto do e-mail |
| `src/lib/rules.test.ts` | Testes automáticos das regras |
| `src/lib/email.functions.ts` | Envio dos e-mails (cobrança e negativa) + modelos HTML |
| `src/hooks/usePedidos.ts` | Busca dos pedidos e atualização em tempo real |
| `src/components/kanban/*` | Quadro, colunas, cartão (cores de urgência) |
| `src/components/modals/NovoPedidoModal.tsx` | Tela de inclusão do pedido |
| `src/components/modals/PedidoModal.tsx` | Tela do pedido (checklist duplo, observação, botões) |
| `src/routes/login.tsx` | Tela de login |
| `src/routes/_authenticated/*` | Páginas que exigem login |
| `src/styles.css` | Cores do sistema |
| `database/schema_completo.sql` | Banco completo para recriar do zero |
| `drizzle/migrations/*.sql` | Histórico de mudanças do banco |
| `fluxograma_analise_credito.mmd` | Fluxograma (abrir em mermaid.live) |

### Ajustes comuns
- **Renomear coluna**: `COLUMNS` em `src/types/index.ts`.
- **Adicionar item no checklist**: (1) `ITENS_CHECKLIST` e `ITEM_ABBR` em `src/types/index.ts`; (2) função `criar_checklist_ao_inserir_pedido` e restrição `checklist_item_check` no banco.
- **Mudar regra de liberar/negar**: alterar **nos dois lugares** — `src/lib/rules.ts` e a função `validar_status_pedido` no banco. Depois `npm test`.
- **Mudar texto do e-mail**: `src/lib/email.functions.ts`.
- **Novo responsável**: `RESPONSAVEIS` em `src/types/index.ts` + restrição de `responsavel` na tabela `pedidos`.

### Banco de dados
| Tabela | Conteúdo |
|---|---|
| `vendedores` | nome, e-mail |
| `pedidos` | empresa, nº, código cliente, razão social, CNPJ, prioridade (Tipo), operação (Novo/Renovação), valor, cidade/UF, responsável, status, motivo, contraproposta, observação |
| `checklist` | item, obrigatório, **recebido** (vendedor), **validado** (processo), datas |
| `historico_status` | toda mudança de coluna (quem/quando) |
| `emails_log` | todo e-mail enviado e o resultado |

Colunas antigas mantidas por segurança (não usadas): `pedidos.prazo_dias`, `checklist.status`.

### Problemas comuns
| Sintoma | Causa provável |
|---|---|
| "Erro ao conectar" | `.env` com URL/chave errada |
| Aviso "e-mail não configurado" | falta `RESEND_API_KEY` |
| E-mail "falhou" | domínio não verificado na Resend ou `EMAIL_FROM` de outro domínio |
| Não consegue liberar | algum item sem OK/Validar na coluna Processo |
| Cadastro não entra | confirmação de e-mail ligada no Supabase |

---

## 5. Painel com abas (Início, Dashboard, CNPJs, Informações comerciais)

Depois do login a pessoa cai em **/inicio**, com um menu de abas fixo no topo:

| Aba | Rota | O que faz |
|---|---|---|
| Início | `/inicio` | Cartões para cada área |
| Análise de crédito | `/kanban` | O quadro de sempre (sem mudança de regra) |
| Dashboard | `/dashboard` | Substitui a aba Dashboard da planilha "Controle de pedidos": lançar entradas/liberados/cancelados, quadro do dia com bloqueados, média mensal por dias úteis e gráficos por unidade |
| CNPJs | `/cnpjs` | Consulta até 20 CNPJs (BrasilAPI, com CNPJá de reserva) e destaca endereço, telefone, e-mail e sócios repetidos |
| Informações comerciais | `/informacoes-comerciais` | Busca o cliente pelo CNPJ e abre um e-mail pronto, sem destinatário: quem envia escolhe os fornecedores nos próprios contatos |

### Banco
Rode no **SQL Editor** do Supabase, nesta ordem (pode rodar de novo sem duplicar nada):
1. `drizzle/migrations/0002_painel_abas.sql` — tabelas `unidades`, `lancamentos_dashboard`, `feriados`, `cnpj_consultas`, `fornecedores` (não usada mais), `configuracoes`, `solicitacoes_comerciais` e as funções `dashboard_dia` / `dashboard_mes`.
2. `drizzle/migrations/0003_importar_historico_dashboard.sql` — os 7.395 lançamentos de 2026 da planilha (só entra se a tabela estiver vazia).
3. `drizzle/migrations/0004_edicao_pedidos_vendedores.sql` — liberar sem exigir o checklist validado; pedido liberado/negado bloqueado para edição; vendedores: todos incluem, só o admin edita ou exclui.

Conferência: `select * from dashboard_dia('2026-10-22');` deve mostrar bloqueados 220 / 38 / 41 / 8 (total 307), igual à planilha.

### Ajustes comuns
- **Saldo inicial de bloqueados e feriados**: botão **Configurar** no Dashboard (só admin).
- **Texto do e-mail aos fornecedores**: botão **Modelo do e-mail** (só admin). Variáveis: `{razao_social}`, `{cnpj}`, `{cidade}`, `{uf}`, `{usuario}`.
- **Corrigir pedido**: no cartão, botão **Editar** em "Dados do pedido". Depois de liberado ou negado fica bloqueado; para corrigir, mova o cartão de volta para outra coluna.
- **Vendedores**: botão **Vendedores** (todos incluem; editar/excluir só admin) ou "Não achou? Incluir vendedor" ao escolher o vendedor do pedido.

| Arquivo | Função |
|---|---|
| `src/components/layout/AppNav.tsx` | Menu de abas |
| `src/routes/_authenticated/inicio.tsx`, `dashboard.tsx`, `cnpjs.tsx`, `informacoes-comerciais.tsx` | As telas novas |
| `src/lib/cnpj.ts` | Consulta, cache de 7 dias e comparação de CNPJs |
| `src/lib/informacoes-comerciais.ts` | Modelo do e-mail e link `mailto:` |
| `src/lib/db.ts` | Acesso às tabelas novas (ainda fora de `types.ts`) |
