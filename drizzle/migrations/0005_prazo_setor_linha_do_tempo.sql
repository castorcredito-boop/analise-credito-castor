-- Prazo no setor, linha do tempo e negar sem motivo (rodar uma vez no SQL Editor do Supabase).
-- 1. Pedido ganha a data de entrada no setor (o prazo é de 10 dias corridos a partir dela)
--    e a data em que entrou na coluna atual.
-- 2. Negar não exige mais o motivo: a explicação vai na Observação.
-- 3. A linha do tempo (historico_status) passa a ser gravada pelo próprio banco a cada troca de coluna.
-- 4. Índices para buscar o histórico do cliente por CNPJ ou código.
-- Pode rodar mais de uma vez.

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS data_entrada_setor date,
  ADD COLUMN IF NOT EXISTS status_desde timestamptz;

UPDATE public.pedidos
   SET data_entrada_setor = (created_at AT TIME ZONE 'America/Sao_Paulo')::date
 WHERE data_entrada_setor IS NULL;

UPDATE public.pedidos p
   SET status_desde = coalesce(
         (SELECT max(h.alterado_em) FROM public.historico_status h
           WHERE h.pedido_id = p.id AND h.status_novo = p.status_pipeline),
         p.created_at, now())
 WHERE status_desde IS NULL;

ALTER TABLE public.pedidos
  ALTER COLUMN data_entrada_setor SET DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  ALTER COLUMN data_entrada_setor SET NOT NULL,
  ALTER COLUMN status_desde SET DEFAULT now(),
  ALTER COLUMN status_desde SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pedidos_cnpj ON public.pedidos(cnpj);
CREATE INDEX IF NOT EXISTS idx_pedidos_codigo_cliente ON public.pedidos(codigo_cliente);
CREATE INDEX IF NOT EXISTS idx_historico_status_pedido ON public.historico_status(pedido_id, alterado_em);

-- Negar sem motivo; troca de coluna atualiza status_desde; liberado/negado continua travado.
CREATE OR REPLACE FUNCTION public.validar_status_pedido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline THEN
    NEW.status_desde = now();
  END IF;
  IF OLD.status_pipeline IN ('liberado','negado') AND NEW.status_pipeline = OLD.status_pipeline
     AND (NEW.empresa, NEW.numero_pedido, NEW.tipo, NEW.valor, NEW.vendedor_id, NEW.cidade, NEW.estado,
          NEW.responsavel, NEW.prioridade, NEW.razao_social, NEW.cnpj, NEW.codigo_cliente,
          NEW.motivo_recusa, NEW.historico_contraproposta, NEW.observacao, NEW.data_entrada_setor)
       IS DISTINCT FROM
         (OLD.empresa, OLD.numero_pedido, OLD.tipo, OLD.valor, OLD.vendedor_id, OLD.cidade, OLD.estado,
          OLD.responsavel, OLD.prioridade, OLD.razao_social, OLD.cnpj, OLD.codigo_cliente,
          OLD.motivo_recusa, OLD.historico_contraproposta, OLD.observacao, OLD.data_entrada_setor) THEN
    RAISE EXCEPTION 'Pedido liberado ou negado não pode ser editado';
  END IF;
  RETURN NEW;
END $$;

-- Linha do tempo: cada troca de coluna vira uma linha em historico_status, com o e-mail de quem moveu.
CREATE OR REPLACE FUNCTION public.registrar_historico_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.historico_status (pedido_id, status_anterior, status_novo, alterado_por)
  VALUES (NEW.id, OLD.status_pipeline, NEW.status_pipeline,
          coalesce(auth.jwt() ->> 'email', 'sistema'));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_registrar_historico_status ON public.pedidos;
CREATE TRIGGER trg_registrar_historico_status AFTER UPDATE OF status_pipeline ON public.pedidos
  FOR EACH ROW WHEN (NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline)
  EXECUTE FUNCTION public.registrar_historico_status();
