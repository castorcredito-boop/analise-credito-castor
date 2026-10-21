ALTER TABLE public.checklist DROP CONSTRAINT IF EXISTS checklist_item_check;
ALTER TABLE public.checklist ADD CONSTRAINT checklist_item_check CHECK (item IN ('Documentos','Fornecedores','Banco','Aguardar Informações','Instrumento Particular de Fiança','Referências comerciais','Notas fiscais','Instrumento particular de fiança','Parecer comercial do vendedor'));

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS prioridade text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS razao_social text,
  ADD COLUMN IF NOT EXISTS cnpj text,
  ADD COLUMN IF NOT EXISTS codigo_cliente text,
  ADD COLUMN IF NOT EXISTS observacao text;
ALTER TABLE public.pedidos ADD CONSTRAINT pedidos_prioridade_chk CHECK (prioridade IN ('normal','moderado','urgente'));
ALTER TABLE public.pedidos ALTER COLUMN prazo_dias SET DEFAULT 30;
COMMENT ON COLUMN public.pedidos.prazo_dias IS 'DEPRECATED: prazo removido do cadastro';

ALTER TABLE public.checklist
  ADD COLUMN IF NOT EXISTS recebido boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recebido_em timestamptz,
  ADD COLUMN IF NOT EXISTS validado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS validado_em timestamptz,
  ADD COLUMN IF NOT EXISTS ordem integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.checklist.status IS 'DEPRECATED: substituido por recebido (vendedor) e validado (processo)';

UPDATE public.checklist SET item = 'Referências comerciais' WHERE item = 'Fornecedores';
UPDATE public.checklist SET item = 'Instrumento particular de fiança', obrigatorio = true, status = 'pendente' WHERE item = 'Instrumento Particular de Fiança';
UPDATE public.checklist SET obrigatorio = false WHERE item = 'Aguardar Informações';
UPDATE public.checklist SET recebido = (status = 'ok'), validado = (status = 'ok');
INSERT INTO public.checklist (pedido_id, item, obrigatorio, status)
SELECT p.id, x.item, true, 'pendente' FROM public.pedidos p
CROSS JOIN (VALUES ('Notas fiscais'), ('Parecer comercial do vendedor')) x(item)
WHERE NOT EXISTS (SELECT 1 FROM public.checklist c WHERE c.pedido_id = p.id AND c.item = x.item);
UPDATE public.checklist SET ordem = CASE item
  WHEN 'Referências comerciais' THEN 1 WHEN 'Banco' THEN 2 WHEN 'Documentos' THEN 3
  WHEN 'Notas fiscais' THEN 4 WHEN 'Instrumento particular de fiança' THEN 5
  WHEN 'Parecer comercial do vendedor' THEN 6 ELSE 99 END;

CREATE OR REPLACE FUNCTION public.criar_checklist_ao_inserir_pedido()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.checklist (pedido_id, item, obrigatorio, status, ordem) VALUES
    (NEW.id,'Referências comerciais',true,'pendente',1),
    (NEW.id,'Banco',true,'pendente',2),
    (NEW.id,'Documentos',true,'pendente',3),
    (NEW.id,'Notas fiscais',true,'pendente',4),
    (NEW.id,'Instrumento particular de fiança',true,'pendente',5),
    (NEW.id,'Parecer comercial do vendedor',true,'pendente',6);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.set_cobrado_em()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cobrado' AND (OLD.status IS DISTINCT FROM 'cobrado') THEN NEW.cobrado_em = now(); END IF;
  IF NEW.recebido AND NOT OLD.recebido THEN NEW.recebido_em = now(); END IF;
  IF NOT NEW.recebido THEN NEW.recebido_em = NULL; END IF;
  IF NEW.validado AND NOT OLD.validado THEN NEW.validado_em = now(); END IF;
  IF NOT NEW.validado THEN NEW.validado_em = NULL; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.validar_status_pedido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status_pipeline = 'negado' AND NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline
     AND length(coalesce(trim(NEW.motivo_recusa),'')) < 10 THEN
    RAISE EXCEPTION 'Preencha o motivo antes de negar';
  END IF;
  IF NEW.status_pipeline = 'liberado' AND NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline
     AND EXISTS (SELECT 1 FROM public.checklist WHERE pedido_id = NEW.id AND obrigatorio AND NOT validado) THEN
    RAISE EXCEPTION 'Checklist incompleto';
  END IF;
  RETURN NEW;
END $$;