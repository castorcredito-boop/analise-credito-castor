-- Permite o tipo Cancelados nos movimentos automáticos (retiradas da lista de pedidos parados).
-- Pode rodar mais de uma vez.
alter table public.movimentos_conferencia drop constraint if exists movimentos_conferencia_tipo_check;
alter table public.movimentos_conferencia add constraint movimentos_conferencia_tipo_check
  check (tipo in ('Entradas', 'Liberados', 'Cancelados'));
