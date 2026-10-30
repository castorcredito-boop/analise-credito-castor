-- Vendedor com nome curto e nome completo (rodar uma vez no SQL Editor do Supabase).
-- nome          = só o primeiro nome, usado nos e-mails ("Olá Eleandro") e nos cartões do Kanban.
-- nome_completo = nome como aparece no painel de Pedidos em aberto, usado para achar o e-mail do vendedor.
-- Os vendedores já cadastrados guardam o nome atual em nome_completo e ficam com o primeiro nome em nome.
-- Pode rodar mais de uma vez.

ALTER TABLE public.vendedores
  ADD COLUMN IF NOT EXISTS nome_completo text;

UPDATE public.vendedores
   SET nome_completo = trim(nome),
       nome = split_part(trim(nome), ' ', 1)
 WHERE nome_completo IS NULL OR nome_completo = '';
