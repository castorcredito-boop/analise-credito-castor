CREATE TABLE public.vendedores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE public.pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa TEXT NOT NULL CHECK (empresa IN ('09','10','20','30')),
  numero_pedido TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('Novo','Renovação')),
  valor NUMERIC(14,2) NOT NULL,
  prazo_dias INTEGER NOT NULL,
  vendedor_id UUID NOT NULL REFERENCES public.vendedores(id),
  cidade TEXT NOT NULL,
  estado CHAR(2) NOT NULL,
  responsavel TEXT NOT NULL CHECK (responsavel IN ('Maiara','Janne','Rafael','Gerencia')),
  status_pipeline TEXT NOT NULL DEFAULT 'triagem' CHECK (status_pipeline IN ('triagem','aguardando_info','alcada_1','alcada_2','liberado','negado')),
  motivo_recusa TEXT,
  historico_contraproposta TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE public.checklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  item TEXT NOT NULL CHECK (item IN ('Documentos','Fornecedores','Banco','Aguardar Informações','Instrumento Particular de Fiança')),
  obrigatorio BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','cobrado','ok')),
  cobrado_em TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(pedido_id, item)
);
CREATE TABLE public.historico_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  status_anterior TEXT NOT NULL,
  status_novo TEXT NOT NULL,
  alterado_por TEXT NOT NULL,
  alterado_em TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE public.emails_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  tipo_email TEXT NOT NULL CHECK (tipo_email IN ('cobranca_checklist','negativa_credito','liberacao_credito')),
  destinatario TEXT NOT NULL,
  status_envio TEXT NOT NULL DEFAULT 'enviado',
  enviado_em TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pedidos_status ON public.pedidos(status_pipeline);
CREATE INDEX idx_pedidos_vendedor ON public.pedidos(vendedor_id);
CREATE INDEX idx_pedidos_responsavel ON public.pedidos(responsavel);
CREATE INDEX idx_checklist_pedido ON public.checklist(pedido_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['vendedores','pedidos','checklist','historico_status','emails_log'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY acesso_autenticado ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.criar_checklist_ao_inserir_pedido()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.checklist (pedido_id, item, obrigatorio, status) VALUES
    (NEW.id,'Documentos',true,'pendente'),
    (NEW.id,'Fornecedores',true,'pendente'),
    (NEW.id,'Banco',true,'pendente'),
    (NEW.id,'Aguardar Informações',false,'ok'),
    (NEW.id,'Instrumento Particular de Fiança',false,'ok');
  RETURN NEW;
END $$;
CREATE TRIGGER trg_criar_checklist AFTER INSERT ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.criar_checklist_ao_inserir_pedido();

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER trg_pedidos_updated BEFORE UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_checklist_updated BEFORE UPDATE ON public.checklist FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.set_cobrado_em()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cobrado' AND (OLD.status IS DISTINCT FROM 'cobrado') THEN NEW.cobrado_em = now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_checklist_cobrado BEFORE UPDATE ON public.checklist FOR EACH ROW EXECUTE FUNCTION public.set_cobrado_em();

-- Regras de negócio no banco
CREATE OR REPLACE FUNCTION public.validar_status_pedido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status_pipeline = 'negado' AND NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline
     AND length(coalesce(trim(NEW.motivo_recusa),'')) < 10 THEN
    RAISE EXCEPTION 'Preencha o motivo antes de negar';
  END IF;
  IF NEW.status_pipeline = 'liberado' AND NEW.status_pipeline IS DISTINCT FROM OLD.status_pipeline
     AND EXISTS (SELECT 1 FROM public.checklist WHERE pedido_id = NEW.id AND obrigatorio AND status <> 'ok') THEN
    RAISE EXCEPTION 'Checklist incompleto';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_validar_status BEFORE UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.validar_status_pedido();

ALTER TABLE public.pedidos REPLICA IDENTITY FULL;
ALTER TABLE public.checklist REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos;
ALTER PUBLICATION supabase_realtime ADD TABLE public.checklist;

INSERT INTO public.vendedores (nome, email)
SELECT n.p || ' ' || s.s,
       lower(translate(n.p,'áéíóúãõâêôçÁÉÍÓÚ','aeiouaoaeocAEIOU')) || '.' || lower(translate(s.s,'áéíóúãõâêôç','aeiouaoaeoc')) || '@colchoescastor.com.br'
FROM (SELECT p, row_number() OVER () rn FROM unnest(ARRAY['Ana','Bruno','Carla','Diego','Eduarda','Felipe','Gabriela','Henrique','Isabela','João','Karina','Lucas','Mariana','Nicolas','Olívia','Pedro','Quésia','Rodrigo','Sabrina','Tiago','Úrsula','Vinícius','Wagner','Yasmin','Zeca','Amanda','Bernardo','Camila','Daniel','Elisa','Fábio','Giovana','Hugo','Ingrid','Júlio','Larissa','Marcelo','Natália','Otávio','Paula']) p) n
JOIN (SELECT s, row_number() OVER () rn FROM unnest(ARRAY['Silva','Souza','Oliveira','Santos','Pereira','Costa','Rodrigues','Almeida','Nascimento','Lima','Araújo','Fernandes','Carvalho','Gomes','Martins','Rocha','Ribeiro','Alves','Monteiro','Mendes','Barros','Freitas','Barbosa','Pinto','Moura','Cavalcanti','Dias','Castro','Campos','Cardoso','Teixeira','Correia','Moreira','Nunes','Vieira','Machado','Ramos','Batista','Duarte','Farias']) s) s
ON n.rn = s.rn;

INSERT INTO public.pedidos (empresa, numero_pedido, tipo, valor, prazo_dias, vendedor_id, cidade, estado, responsavel, status_pipeline)
SELECT (ARRAY['09','10','20','30'])[1 + (g % 4)],
       (652100 + g)::text,
       (ARRAY['Novo','Renovação'])[1 + (g % 2)],
       (15000 + g * 7350)::numeric,
       (ARRAY[30,45,60,90])[1 + (g % 4)],
       (SELECT id FROM public.vendedores ORDER BY email OFFSET g LIMIT 1),
       (ARRAY['São Paulo','Curitiba','Belo Horizonte','Porto Alegre','Goiânia','Recife'])[1 + (g % 6)],
       (ARRAY['SP','PR','MG','RS','GO','PE'])[1 + (g % 6)],
       (ARRAY['Maiara','Janne','Rafael','Gerencia'])[1 + (g % 4)],
       (ARRAY['triagem','aguardando_info','alcada_1','alcada_2'])[1 + (g % 4)]
FROM generate_series(1, 12) g;