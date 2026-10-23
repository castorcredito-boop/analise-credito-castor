-- Ajustes do quadro de Análise de Crédito (rodar uma vez no SQL Editor do Supabase).
-- 1. Liberar crédito não exige mais o checklist validado. Negar continua exigindo o motivo.
-- 2. Pedido liberado ou negado fica bloqueado para edição (dados e checklist).
--    Para corrigir, mova o cartão de volta para outra coluna.
-- 3. Vendedores: qualquer usuário inclui; só o administrador edita ou exclui.

CREATE OR REPLACE FUNCTION public.validar_status_pedido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status_pipeline = 'negado' AND NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline
     AND length(coalesce(trim(NEW.motivo_recusa),'')) < 10 THEN
    RAISE EXCEPTION 'Preencha o motivo antes de negar';
  END IF;
  IF OLD.status_pipeline IN ('liberado','negado') AND NEW.status_pipeline = OLD.status_pipeline
     AND (NEW.empresa, NEW.numero_pedido, NEW.tipo, NEW.valor, NEW.vendedor_id, NEW.cidade, NEW.estado,
          NEW.responsavel, NEW.prioridade, NEW.razao_social, NEW.cnpj, NEW.codigo_cliente,
          NEW.motivo_recusa, NEW.historico_contraproposta, NEW.observacao)
       IS DISTINCT FROM
         (OLD.empresa, OLD.numero_pedido, OLD.tipo, OLD.valor, OLD.vendedor_id, OLD.cidade, OLD.estado,
          OLD.responsavel, OLD.prioridade, OLD.razao_social, OLD.cnpj, OLD.codigo_cliente,
          OLD.motivo_recusa, OLD.historico_contraproposta, OLD.observacao) THEN
    RAISE EXCEPTION 'Pedido liberado ou negado não pode ser editado';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.bloquear_checklist_finalizado()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.recebido, NEW.validado) IS DISTINCT FROM (OLD.recebido, OLD.validado)
     AND EXISTS (SELECT 1 FROM public.pedidos WHERE id = NEW.pedido_id AND status_pipeline IN ('liberado','negado')) THEN
    RAISE EXCEPTION 'Pedido liberado ou negado não pode ser editado';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bloquear_checklist_finalizado ON public.checklist;
CREATE TRIGGER trg_bloquear_checklist_finalizado BEFORE UPDATE ON public.checklist
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_checklist_finalizado();

-- Administrador = linha com role 'admin' em public.user_roles (a mesma regra que o app usa).
CREATE OR REPLACE FUNCTION public.eh_admin()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF to_regclass('public.user_roles') IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin');
END $$;
GRANT EXECUTE ON FUNCTION public.eh_admin() TO authenticated;

DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vendedores' LOOP
    EXECUTE format('DROP POLICY %I ON public.vendedores', pol.policyname);
  END LOOP;
END $$;
ALTER TABLE public.vendedores ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendedores_ler ON public.vendedores FOR SELECT TO authenticated USING (true);
CREATE POLICY vendedores_incluir ON public.vendedores FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY vendedores_editar_admin ON public.vendedores FOR UPDATE TO authenticated
  USING (public.eh_admin()) WITH CHECK (public.eh_admin());
CREATE POLICY vendedores_excluir_admin ON public.vendedores FOR DELETE TO authenticated USING (public.eh_admin());
