-- =====================================================================
-- Pipeline RAC — migração definitiva (NÃO EXECUTADA — aguardando autorização)
-- • Não altera nenhum registro existente; só cria tabelas, funções e gatilhos novos.
-- • Sem carga histórica: os gatilhos só alimentam origens registradas após a ativação.
--   A carga posterior usa private.rac_backfill (criada, sem permissão de execução, não chamada).
-- • Tabelas sem acesso direto: tudo por RPC (private SECURITY DEFINER + public SECURITY INVOKER).
-- =====================================================================
CREATE SCHEMA IF NOT EXISTS private;

-- 1. Configuração (data de ativação = corte da alimentação automática)
CREATE TABLE public.rac_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  activated_at timestamptz NOT NULL DEFAULT now(),
  historical_loaded_at timestamptz
);
INSERT INTO public.rac_settings DEFAULT VALUES;

-- 2. Oportunidades
CREATE TABLE public.rac_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,  -- 'checklist:<product_id>' | 'pop:<pops_machine_id>:<service_id>'
  origin text NOT NULL CHECK (origin IN ('pop','checklist')),
  source_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  source_product_id uuid,
  source_pops_machine_id uuid REFERENCES public.pops_machines(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id),
  client_code text, client_name text NOT NULL,
  machine_serial text, machine_model text,
  need text NOT NULL, family text, technical_status text,
  -- venda_parcial: valor vendido entra nos resultados, mas NÃO é conclusão (saldo em aberto)
  stage text NOT NULL DEFAULT 'nova'
    CHECK (stage IN ('nova','em_atendimento','em_negociacao','venda_parcial','realizada','perdida')),
  revisited_at timestamptz,
  revisit_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  open_balance_note text, loss_reason text,
  responsible_user_id uuid,
  is_test boolean NOT NULL DEFAULT false,      -- TESTE PIPELINE RAC
  generated_by text NOT NULL DEFAULT 'automatico' CHECK (generated_by IN ('automatico','carga_historica','teste')),
  concluded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rac_opp_scope_idx ON public.rac_opportunities (filial_id, stage) WHERE NOT is_test;
CREATE INDEX rac_opp_client_idx ON public.rac_opportunities (client_code);
CREATE INDEX rac_opp_crm_idx ON public.rac_opportunities (crm_opportunity_id);
CREATE INDEX rac_opp_resp_idx ON public.rac_opportunities (responsible_user_id);

-- 3. Histórico (nunca apagado nem reescrito)
CREATE TABLE public.rac_opportunity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rac_opportunity_id uuid NOT NULL REFERENCES public.rac_opportunities(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('gerada','ligacao','visita','agendamento','etapa')),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  visit_schedule_id uuid REFERENCES public.visit_schedules(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  from_stage text, to_stage text, note text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
-- Repetir a mesma vinculação (nova tentativa após falha) não cria duplicidade
CREATE UNIQUE INDEX rac_events_task_once ON public.rac_opportunity_events (rac_opportunity_id, task_id, event_type) WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX rac_events_schedule_once ON public.rac_opportunity_events (rac_opportunity_id, visit_schedule_id) WHERE visit_schedule_id IS NOT NULL;
CREATE INDEX rac_events_opp_idx ON public.rac_opportunity_events (rac_opportunity_id, created_at);

GRANT ALL ON public.rac_settings, public.rac_opportunities, public.rac_opportunity_events TO service_role;
REVOKE ALL ON public.rac_settings, public.rac_opportunities, public.rac_opportunity_events FROM public, anon, authenticated;
ALTER TABLE public.rac_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_opportunity_events ENABLE ROW LEVEL SECURITY;
-- Sem políticas: nenhum acesso direto; somente as funções abaixo.

CREATE TRIGGER rac_opportunities_updated_at BEFORE UPDATE ON public.rac_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Permissão (servidor é a autoridade; filtros da tela só restringem)
CREATE OR REPLACE FUNCTION private.rac_caller_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
                  AND p.approval_status = 'approved' AND p.employment_status = 'active')
     AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
       OR public.has_role(auth.uid(),'supervisor') OR public.has_role(auth.uid(),'rac')
       OR public.has_role(auth.uid(),'cpa') OR public.has_role(auth.uid(),'csa'))
$$;

-- Filiais efetivas = escopo autorizado ∩ seleção da tela (vazia = todo o escopo)
CREATE OR REPLACE FUNCTION private.rac_effective_filiais(p_filial_ids uuid[], p_divisionals text[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(s.filial_id), '{}')
    FROM private.rac_filial_scope() s
   WHERE (COALESCE(cardinality(p_filial_ids),0) = 0 OR s.filial_id = ANY(p_filial_ids))
     AND (COALESCE(cardinality(p_divisionals),0) = 0
          OR COALESCE(NULLIF(trim(s.divisional),''),'Sem divisional') = ANY(p_divisionals))
$$;

-- 5. Alimentação (idempotente; edição da origem nunca duplica nem reabre)
CREATE OR REPLACE FUNCTION private.rac_upsert_from_checklist_item(p_product_id uuid, p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.rac_opportunities (source_key, origin, source_task_id, source_product_id, filial_id,
         client_code, client_name, machine_serial, machine_model, need, family, technical_status, responsible_user_id, generated_by)
  SELECT 'checklist:'||p.id, 'checklist', t.id, p.id, f.id,
         NULLIF(trim(t.clientcode),''), COALESCE(NULLIF(trim(t.client),''),'Cliente não informado'),
         NULLIF(t.checklist_machine->>'chassi_serie',''), NULLIF(t.checklist_machine->>'modelo',''),
         p.name, public.map_checklist_item_to_service(p.name), p.response_status, NULL, p_mode
    FROM public.products p
    JOIN public.tasks t ON t.id = p.task_id AND t.task_type = 'checklist'
    LEFT JOIN public.filiais f ON lower(trim(f.nome)) = lower(trim(t.filial))
   WHERE p.id = p_product_id
     AND p.response_status IN ('atencao','nao_conforme')
     AND public.map_checklist_item_to_service(p.name) IS NOT NULL      -- exclui Limpeza Geral
  ON CONFLICT (source_key) DO NOTHING                                  -- já existe: preserva etapa e histórico
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, to_stage, note)
    VALUES (v_id, 'gerada', 'nova', p_mode);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.rac_upsert_from_pop(p_machine_id uuid, p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.rac_opportunities (source_key, origin, source_pops_machine_id, filial_id,
         client_code, client_name, machine_serial, machine_model, need, family, technical_status, responsible_user_id, generated_by)
  SELECT 'pop:'||m.id||':'||m.final_service_id, 'pop', m.id, m.pops_filial_id,
         NULLIF(trim(m.pops_client_code),''), COALESCE(NULLIF(trim(m.pops_client_name),''),'Cliente não informado'),
         NULLIF(trim(m.pops_serial),''), NULLIF(trim(m.pops_model),''),
         s.name||' executada — revisitar com o resultado', s.name, 'pop', NULL, p_mode
    FROM public.pops_machines m
    JOIN public.pops_services s ON s.id = m.final_service_id
   WHERE m.id = p_machine_id AND m.active AND m.status = 'servicada'      -- só máquinas serviçadas
  ON CONFLICT (source_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, to_stage, note)
    VALUES (v_id, 'gerada', 'nova', p_mode);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.rac_trg_products() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NEW.response_status IN ('atencao','nao_conforme')
     AND EXISTS (SELECT 1 FROM public.tasks t, public.rac_settings c
                  WHERE t.id = NEW.task_id AND t.task_type = 'checklist' AND t.created_at >= c.activated_at) THEN
    BEGIN
      PERFORM private.rac_upsert_from_checklist_item(NEW.id, 'automatico');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'rac: geração por checklist falhou (%), salvamento preservado', SQLSTATE;  -- nunca bloqueia o checklist
    END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_feed_products AFTER INSERT OR UPDATE OF response_status, name ON public.products
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_products();

CREATE OR REPLACE FUNCTION private.rac_trg_pops() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NEW.status = 'servicada' AND NEW.final_service_id IS NOT NULL
     AND COALESCE(NEW.executed_at, now()) >= (SELECT activated_at FROM public.rac_settings) THEN
    BEGIN
      PERFORM private.rac_upsert_from_pop(NEW.id, 'automatico');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'rac: geração por POP falhou (%), salvamento preservado', SQLSTATE;
    END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_feed_pops AFTER INSERT OR UPDATE OF status, final_service_id ON public.pops_machines
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_pops();

-- Carga histórica preparada (NÃO executada; sem permissão para usuários)
CREATE OR REPLACE FUNCTION private.rac_backfill() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT p.id FROM public.products p JOIN public.tasks t ON t.id = p.task_id
            WHERE t.task_type = 'checklist' AND p.response_status IN ('atencao','nao_conforme') LOOP
    PERFORM private.rac_upsert_from_checklist_item(r.id, 'carga_historica'); n := n + 1; END LOOP;
  FOR r IN SELECT id FROM public.pops_machines WHERE active AND status = 'servicada' LOOP
    PERFORM private.rac_upsert_from_pop(r.id, 'carga_historica'); n := n + 1; END LOOP;
  UPDATE public.rac_settings SET historical_loaded_at = now();
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION private.rac_backfill() FROM public, anon, authenticated;

-- 6. Leitura: carteira e indicadores (escopo sempre aplicado no servidor)
CREATE OR REPLACE FUNCTION private.rac_list(p_filial_ids uuid[], p_divisionals text[], p_responsible uuid,
  p_origin text, p_stage text, p_revisit text, p_search text, p_test boolean)
RETURNS SETOF public.rac_opportunities LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_f uuid[];
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  v_f := private.rac_effective_filiais(p_filial_ids, p_divisionals);
  RETURN QUERY SELECT o.* FROM public.rac_opportunities o
   WHERE o.filial_id = ANY(v_f)                          -- sem filial autorizada = zero registros
     AND o.is_test = COALESCE(p_test,false)
     AND (p_responsible IS NULL OR o.responsible_user_id = p_responsible)
     AND (p_origin IS NULL OR o.origin = p_origin)
     AND (p_stage IS NULL OR o.stage = p_stage)
     AND (p_revisit IS NULL OR (p_revisit='revisitada') = (o.revisited_at IS NOT NULL))
     AND (NULLIF(trim(p_search),'') IS NULL OR o.client_code ILIKE '%'||trim(p_search)||'%' OR o.client_name ILIKE '%'||trim(p_search)||'%');
END $$;

CREATE OR REPLACE FUNCTION public.get_rac_portfolio(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL,
  p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL,
  p_search text DEFAULT NULL, p_test boolean DEFAULT false, p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 1000)
RETURNS TABLE(id uuid, origin text, filial_id uuid, client_code text, client_name text, machine_serial text, machine_model text,
  need text, family text, technical_status text, stage text, revisited_at timestamptz, crm_opportunity_id uuid,
  open_balance_note text, loss_reason text, responsible_user_id uuid, source_task_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT l.id, l.origin, l.filial_id, l.client_code, l.client_name, l.machine_serial, l.machine_model, l.need, l.family,
         l.technical_status, l.stage, l.revisited_at, l.crm_opportunity_id, l.open_balance_note, l.loss_reason,
         l.responsible_user_id, l.source_task_id, l.created_at
    FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, p_test) l
   WHERE p_after_id IS NULL OR l.id > p_after_id
   ORDER BY l.id LIMIT LEAST(GREATEST(COALESCE(p_limit,1000),1),1000)
$$;

-- Indicadores: clientes/máquinas DISTINCT; valores 1x por negócio CRM; parcial soma o vendido sem concluir
CREATE OR REPLACE FUNCTION public.get_rac_indicators(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL,
  p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL,
  p_search text DEFAULT NULL, p_test boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  WITH o AS (SELECT * FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, p_test)),
  b AS (SELECT DISTINCT crm_opportunity_id FROM o WHERE crm_opportunity_id IS NOT NULL),
  v AS (SELECT * FROM private.rac_business_values((SELECT array_agg(crm_opportunity_id) FROM b)))
  SELECT jsonb_build_object(
    'clients_total', (SELECT count(DISTINCT COALESCE(client_code, lower(client_name))) FROM o),
    'clients_revisited', (SELECT count(DISTINCT COALESCE(client_code, lower(client_name))) FROM o WHERE revisited_at IS NOT NULL),
    'machines_total', (SELECT count(DISTINCT COALESCE(client_code,'')||'|'||COALESCE(machine_serial,id::text)) FROM o),
    'machines_revisited', (SELECT count(DISTINCT COALESCE(client_code,'')||'|'||COALESCE(machine_serial,id::text)) FROM o WHERE revisited_at IS NOT NULL),
    'total', (SELECT count(*) FROM o),
    'worked', (SELECT count(*) FROM o WHERE stage <> 'nova'),
    'open', (SELECT count(*) FROM o WHERE stage NOT IN ('realizada','perdida')),
    'partial', (SELECT count(*) FROM o WHERE stage = 'venda_parcial'),
    'won', (SELECT count(*) FROM o WHERE stage = 'realizada'),
    'lost', (SELECT count(*) FROM o WHERE stage = 'perdida'),
    'sold_value', COALESCE((SELECT sum(sold) FROM v),0),
    'lost_value', COALESCE((SELECT sum(lost) FROM v),0))
$$;

CREATE OR REPLACE FUNCTION private.rac_business_values(p_ids uuid[])
RETURNS TABLE(id uuid, sold numeric, lost numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT op.id,
         CASE WHEN op.status IN ('Venda Total','Venda Parcial') THEN COALESCE(op.valor_venda_fechada,0) ELSE 0 END,
         CASE WHEN op.status = 'Venda Perdida' THEN COALESCE(op.valor_total_oportunidade,0) ELSE 0 END
    FROM public.opportunities op WHERE op.id = ANY(COALESCE(p_ids,'{}'))
$$;

CREATE OR REPLACE FUNCTION public.get_rac_opportunity_history(p_id uuid)
RETURNS TABLE(event_type text, task_id uuid, visit_schedule_id uuid, crm_opportunity_id uuid, from_stage text, to_stage text, note text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT e.event_type, e.task_id, e.visit_schedule_id, e.crm_opportunity_id, e.from_stage, e.to_stage, e.note, e.created_at
    FROM private.rac_history(p_id) e
$$;
CREATE OR REPLACE FUNCTION private.rac_history(p_id uuid) RETURNS SETOF public.rac_opportunity_events
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM private.rac_list(NULL,NULL,NULL,NULL,NULL,NULL,NULL,false) l WHERE l.id = p_id)
     AND NOT EXISTS (SELECT 1 FROM private.rac_list(NULL,NULL,NULL,NULL,NULL,NULL,NULL,true) l WHERE l.id = p_id) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT * FROM public.rac_opportunity_events WHERE rac_opportunity_id = p_id ORDER BY created_at, id;
END $$;

-- 7. Escrita: vinculação após salvar pelos formulários reais (idempotente → pode repetir após falha)
-- p_lines: [{"id": uuid, "result": "em_atendimento|em_negociacao|prospect|venda|venda_parcial|perdida|nao_trabalhada",
--            "open_balance_note": text, "loss_reason": text}]
CREATE OR REPLACE FUNCTION private.rac_register_activity(p_task_id uuid, p_lines jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t record; l jsonb; o record; v_kind text; v_new text; v_crm uuid; v_f uuid[]; n integer := 0;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF NOT public.can_access_task_related_data(p_task_id) THEN RAISE EXCEPTION 'Acesso negado à atividade' USING ERRCODE='42501'; END IF;
  SELECT id, task_type, clientcode, client, filial INTO t FROM public.tasks WHERE id = p_task_id;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Atividade inexistente' USING ERRCODE='P0002'; END IF;
  v_kind := CASE WHEN t.task_type IN ('ligacao','call') THEN 'ligacao' ELSE 'visita' END;
  -- negócio = oportunidade criada pelo fluxo atual da própria atividade (a mais antiga = principal)
  SELECT id INTO v_crm FROM public.opportunities WHERE task_id = p_task_id ORDER BY created_at, id LIMIT 1;
  v_f := private.rac_effective_filiais(NULL, NULL);
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines,'[]')) LOOP
    SELECT * INTO o FROM public.rac_opportunities WHERE id = (l->>'id')::uuid FOR UPDATE;
    IF o.id IS NULL OR NOT (o.filial_id = ANY(v_f)) THEN RAISE EXCEPTION 'Oportunidade fora do escopo' USING ERRCODE='42501'; END IF;
    IF COALESCE(o.client_code,'') <> COALESCE(NULLIF(trim(t.clientcode),''),'') THEN
      RAISE EXCEPTION 'Atividade de outro cliente' USING ERRCODE='22023'; END IF;
    IF l->>'result' = 'nao_trabalhada' THEN CONTINUE; END IF;
    v_new := CASE l->>'result'
      WHEN 'venda' THEN 'realizada' WHEN 'perdida' THEN 'perdida' WHEN 'venda_parcial' THEN 'venda_parcial'
      WHEN 'prospect' THEN 'em_negociacao' WHEN 'em_negociacao' THEN 'em_negociacao' ELSE 'em_atendimento' END;
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, crm_opportunity_id, from_stage, to_stage, created_by)
    VALUES (o.id, v_kind, p_task_id, CASE WHEN l->>'result' IN ('prospect','venda','venda_parcial','perdida') THEN v_crm END, o.stage, v_new, auth.uid())
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN CONTINUE; END IF;                 -- já vinculada: repetição não altera nada
    UPDATE public.rac_opportunities SET
      stage = v_new,
      crm_opportunity_id = CASE WHEN l->>'result' IN ('prospect','venda','venda_parcial','perdida') THEN COALESCE(v_crm, crm_opportunity_id) ELSE crm_opportunity_id END,
      revisited_at = CASE WHEN v_kind = 'visita' AND revisited_at IS NULL THEN now() ELSE revisited_at END,
      revisit_task_id = CASE WHEN v_kind = 'visita' AND revisit_task_id IS NULL THEN p_task_id ELSE revisit_task_id END,
      open_balance_note = CASE WHEN v_new = 'venda_parcial' THEN NULLIF(l->>'open_balance_note','') ELSE open_balance_note END,
      loss_reason = CASE WHEN v_new = 'perdida' THEN NULLIF(l->>'loss_reason','') ELSE loss_reason END,
      concluded_at = CASE WHEN v_new IN ('realizada','perdida') THEN now() ELSE NULL END,
      responsible_user_id = COALESCE(responsible_user_id, auth.uid())
    WHERE id = o.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_register_activity(p_task_id uuid, p_lines jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_register_activity(p_task_id, p_lines) $$;

CREATE OR REPLACE FUNCTION private.rac_link_schedule(p_schedule_id uuid, p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE s record; v_f uuid[]; n integer := 0; i uuid;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT id, client_code, filial_id, created_by, seller_id INTO s FROM public.visit_schedules WHERE id = p_schedule_id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Agendamento inexistente' USING ERRCODE='P0002'; END IF;
  v_f := private.rac_effective_filiais(NULL, NULL);
  IF NOT (s.filial_id = ANY(v_f)) THEN RAISE EXCEPTION 'Agendamento fora do escopo' USING ERRCODE='42501'; END IF;
  FOREACH i IN ARRAY COALESCE(p_ids,'{}') LOOP
    IF NOT EXISTS (SELECT 1 FROM public.rac_opportunities o WHERE o.id = i AND o.filial_id = ANY(v_f)
                    AND COALESCE(o.client_code,'') = COALESCE(s.client_code,'')) THEN
      RAISE EXCEPTION 'Oportunidade fora do escopo ou de outro cliente' USING ERRCODE='42501'; END IF;
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, visit_schedule_id, created_by)
    VALUES (i, 'agendamento', p_schedule_id, auth.uid()) ON CONFLICT DO NOTHING;   -- agendamento não conta revisita
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_link_schedule(p_schedule_id uuid, p_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_link_schedule(p_schedule_id, p_ids) $$;

-- Oportunidades ligadas a um agendamento (para "Realizar visita" preservar o vínculo)
CREATE OR REPLACE FUNCTION public.get_rac_schedule_links(p_schedule_id uuid)
RETURNS TABLE(rac_opportunity_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT x FROM unnest(private.rac_schedule_links(p_schedule_id)) x $$;
CREATE OR REPLACE FUNCTION private.rac_schedule_links(p_schedule_id uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(e.rac_opportunity_id),'{}') FROM public.rac_opportunity_events e
    JOIN public.rac_opportunities o ON o.id = e.rac_opportunity_id
   WHERE private.rac_caller_ok() AND e.visit_schedule_id = p_schedule_id
     AND o.filial_id = ANY(private.rac_effective_filiais(NULL,NULL))
$$;

-- 8. Teste controlado (somente administrador; tudo marcado TESTE PIPELINE RAC)
CREATE OR REPLACE FUNCTION private.rac_test_seed(p_filial_id uuid) RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE ids uuid[];
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  WITH ins AS (
    INSERT INTO public.rac_opportunities (source_key, origin, filial_id, client_code, client_name, machine_serial, machine_model,
           need, family, technical_status, is_test, generated_by)
    SELECT 'teste:'||gen_random_uuid(), v.origin, p_filial_id, '999999', 'TESTE PIPELINE RAC', v.serial, v.model, v.need, v.family, v.tech, true, 'teste'
      FROM (VALUES ('checklist','TESTE-RAC-01','TESTE S680','TESTE PIPELINE RAC — Verificação de Pneus','Pneus','nao_conforme'),
                   ('checklist','TESTE-RAC-01','TESTE S680','TESTE PIPELINE RAC — Teste de Bateria','Baterias','atencao'),
                   ('pop','TESTE-RAC-02','TESTE 8R','TESTE PIPELINE RAC — Análise de Óleo executada','Análise de Óleo','pop')) v(origin,serial,model,need,family,tech)
    RETURNING id)
  SELECT array_agg(id) INTO ids FROM ins;
  RETURN ids;
END $$;
CREATE OR REPLACE FUNCTION private.rac_test_cleanup() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE n integer;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  DELETE FROM public.rac_opportunities WHERE is_test AND generated_by = 'teste';  -- eventos removidos em cascata
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_test_seed(p_filial_id uuid) RETURNS uuid[] LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_test_seed(p_filial_id) $$;
CREATE OR REPLACE FUNCTION public.rac_test_cleanup() RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_test_cleanup() $$;

-- 9. Permissões de execução
REVOKE ALL ON FUNCTION private.rac_caller_ok(), private.rac_effective_filiais(uuid[],text[]),
  private.rac_upsert_from_checklist_item(uuid,text), private.rac_upsert_from_pop(uuid,text),
  private.rac_list(uuid[],text[],uuid,text,text,text,text,boolean), private.rac_business_values(uuid[]),
  private.rac_history(uuid), private.rac_register_activity(uuid,jsonb), private.rac_link_schedule(uuid,uuid[]),
  private.rac_schedule_links(uuid), private.rac_test_seed(uuid), private.rac_test_cleanup(),
  private.rac_trg_products(), private.rac_trg_pops() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.rac_caller_ok(), private.rac_effective_filiais(uuid[],text[]),
  private.rac_list(uuid[],text[],uuid,text,text,text,text,boolean), private.rac_business_values(uuid[]),
  private.rac_history(uuid), private.rac_register_activity(uuid,jsonb), private.rac_link_schedule(uuid,uuid[]),
  private.rac_schedule_links(uuid), private.rac_test_seed(uuid), private.rac_test_cleanup() TO authenticated;
REVOKE ALL ON FUNCTION public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer),
  public.get_rac_indicators(uuid[],text[],uuid,text,text,text,text,boolean), public.get_rac_opportunity_history(uuid),
  public.rac_register_activity(uuid,jsonb), public.rac_link_schedule(uuid,uuid[]), public.get_rac_schedule_links(uuid),
  public.rac_test_seed(uuid), public.rac_test_cleanup() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer),
  public.get_rac_indicators(uuid[],text[],uuid,text,text,text,text,boolean), public.get_rac_opportunity_history(uuid),
  public.rac_register_activity(uuid,jsonb), public.rac_link_schedule(uuid,uuid[]), public.get_rac_schedule_links(uuid),
  public.rac_test_seed(uuid), public.rac_test_cleanup() TO authenticated;
