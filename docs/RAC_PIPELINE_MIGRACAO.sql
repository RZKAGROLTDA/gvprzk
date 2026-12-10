-- =====================================================================
-- Pipeline RAC — migração definitiva v3
-- Regras confirmadas no banco (10/12/2026):
--  • Atividade realizada = status IN ('closed','completed') (mesma regra do Meu Dia).
--  • Visita = task_type IN ('visita','technical_visit'); ligação = ('ligacao','prospection') (Meu Dia).
--  • Checklist tecnicamente completo = todo item selecionado tem response_status (2.692 de 2.706).
--  • Limpeza Geral excluída por map_checklist_item_to_service (retorna NULL).
--  • Motivo de perda do fluxo comercial = tasks.prospect_notes.
--  • Parque: 598 séries repetidas → equipamento só quando a série tem correspondência única.
--  • Programação: mesma regra de leitura da RLS de visit_schedules.
-- Não altera registros existentes; não executa carga histórica.
-- =====================================================================
CREATE SCHEMA IF NOT EXISTS private;

-- ---------- Tabelas ----------
CREATE TABLE public.rac_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  activated_at timestamptz NOT NULL DEFAULT now(),
  historical_loaded_at timestamptz,
  test_user_id uuid,               -- única conta autorizada para os testes controlados
  test_filial_id uuid REFERENCES public.filiais(id)
);
INSERT INTO public.rac_settings DEFAULT VALUES;

-- Execuções de serviço POP: identificação estável (nova execução ≠ edição)
CREATE TABLE public.rac_pop_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pops_machine_id uuid NOT NULL REFERENCES public.pops_machines(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  service_id uuid, os_number text, executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pops_machine_id, seq)
);

CREATE TABLE public.rac_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,  -- 'checklist:<product_id>' | 'pop:<execution_id>' | 'teste:<uuid>'
  origin text NOT NULL CHECK (origin IN ('pop','checklist')),
  source_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  source_product_id uuid,
  source_pops_machine_id uuid REFERENCES public.pops_machines(id) ON DELETE SET NULL,
  source_pop_execution_id uuid REFERENCES public.rac_pop_executions(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id),
  client_code text, client_key text NOT NULL, client_name text NOT NULL,
  machine_serial text, machine_model text, machine_key text NOT NULL, equipment_id uuid,
  need text NOT NULL, family text, technical_status text,
  stage text NOT NULL DEFAULT 'nova'
    CHECK (stage IN ('nova','em_atendimento','em_negociacao','venda_parcial','realizada','perdida')),
  revisited_at date,
  revisit_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  loss_reason text,
  responsible_user_id uuid,
  is_test boolean NOT NULL DEFAULT false,
  generated_by text NOT NULL DEFAULT 'automatico' CHECK (generated_by IN ('automatico','carga_historica','teste')),
  concluded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rac_opp_scope_idx ON public.rac_opportunities (filial_id, stage);
CREATE INDEX rac_opp_client_idx ON public.rac_opportunities (client_key);
CREATE INDEX rac_opp_crm_idx ON public.rac_opportunities (crm_opportunity_id);
CREATE INDEX rac_opp_resp_idx ON public.rac_opportunities (responsible_user_id);

CREATE TABLE public.rac_opportunity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rac_opportunity_id uuid NOT NULL REFERENCES public.rac_opportunities(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('gerada','ligacao','visita','agendamento','negocio','etapa','atribuicao','revisita')),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  visit_schedule_id uuid REFERENCES public.visit_schedules(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  activity_date date,
  from_stage text, to_stage text, note text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX rac_events_task_once ON public.rac_opportunity_events (rac_opportunity_id, task_id, event_type)
  WHERE task_id IS NOT NULL AND event_type IN ('ligacao','visita','revisita');
CREATE UNIQUE INDEX rac_events_schedule_once ON public.rac_opportunity_events (rac_opportunity_id, visit_schedule_id) WHERE visit_schedule_id IS NOT NULL;
CREATE INDEX rac_events_opp_idx ON public.rac_opportunity_events (rac_opportunity_id, created_at);
CREATE INDEX rac_events_task_idx ON public.rac_opportunity_events (task_id);
CREATE INDEX rac_events_sched_idx ON public.rac_opportunity_events (visit_schedule_id);
CREATE INDEX rac_events_crm_idx ON public.rac_opportunity_events (crm_opportunity_id);

CREATE TABLE public.rac_generation_failures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('checklist_item','pop_execution','business')),
  source_id uuid NOT NULL,
  error_state text, error_message text,
  attempts integer NOT NULL DEFAULT 1,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id)
);

CREATE TABLE public.rac_test_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type text NOT NULL CHECK (record_type IN ('rac_opportunity','task','visit_schedule','opportunity','filial')),
  record_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (record_type, record_id)
);

GRANT ALL ON public.rac_settings, public.rac_pop_executions, public.rac_opportunities, public.rac_opportunity_events,
  public.rac_generation_failures, public.rac_test_records TO service_role;
REVOKE ALL ON public.rac_settings, public.rac_pop_executions, public.rac_opportunities, public.rac_opportunity_events,
  public.rac_generation_failures, public.rac_test_records FROM public, anon, authenticated;
ALTER TABLE public.rac_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_pop_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_opportunity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_generation_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_test_records ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER rac_opportunities_updated_at BEFORE UPDATE ON public.rac_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------- Auxiliares ----------
CREATE OR REPLACE FUNCTION private.rac_norm(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT NULLIF(upper(regexp_replace(COALESCE(p,''),'[^A-Za-z0-9]','','g')),'') $$;

CREATE OR REPLACE FUNCTION private.rac_active_user(p_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT p_uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = p_uid
           AND p.approval_status = 'approved' AND p.employment_status = 'active') $$;

-- Acesso ao módulo (inalterado): RAC = CPA = CSA, supervisor, gerente, administrador
CREATE OR REPLACE FUNCTION private.rac_caller_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_active_user(auth.uid())
     AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
       OR public.has_role(auth.uid(),'supervisor') OR public.has_role(auth.uid(),'rac')
       OR public.has_role(auth.uid(),'cpa') OR public.has_role(auth.uid(),'csa')) $$;

CREATE OR REPLACE FUNCTION private.rac_is_global() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_active_user(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) $$;

CREATE OR REPLACE FUNCTION private.rac_is_manager() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_is_global() OR (private.rac_active_user(auth.uid()) AND public.has_role(auth.uid(),'supervisor')) $$;

CREATE OR REPLACE FUNCTION private.rac_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_active_user(auth.uid()) AND public.has_role(auth.uid(),'admin') $$;

CREATE OR REPLACE FUNCTION private.rac_effective_filiais(p_filial_ids uuid[], p_divisionals text[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(s.filial_id), '{}')
    FROM private.rac_filial_scope() s
   WHERE (COALESCE(cardinality(p_filial_ids),0) = 0 OR s.filial_id = ANY(p_filial_ids))
     AND (COALESCE(cardinality(p_divisionals),0) = 0
          OR COALESCE(NULLIF(trim(s.divisional),''),'Sem divisional') = ANY(p_divisionals)) $$;

-- Oportunidade sem filial: somente gestão global
CREATE OR REPLACE FUNCTION private.rac_visible(p_filial uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_caller_ok() AND (
    (p_filial IS NOT NULL AND p_filial = ANY(private.rac_effective_filiais(NULL,NULL)))
    OR (p_filial IS NULL AND private.rac_is_global())) $$;

-- Mesma regra da RLS de leitura da Programação (visit_schedules_select)
CREATE OR REPLACE FUNCTION private.rac_can_see_schedule(p_seller uuid, p_filial uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_active_user(auth.uid()) AND (
    p_seller = auth.uid() OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'admin')
    OR (public.has_role(auth.uid(),'supervisor') AND public.user_can_access_filial(p_filial))) $$;

-- Somente RACs (papel 'rac') ativos da filial; CPA/CSA não entram na atribuição automática
CREATE OR REPLACE FUNCTION private.rac_users_of_filial(p_filial uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(DISTINCT ur.user_id), '{}')
    FROM public.user_roles ur
   WHERE p_filial IS NOT NULL AND ur.role = 'rac'::public.app_role
     AND public.has_role(ur.user_id, 'rac'::public.app_role)
     AND private.rac_active_user(ur.user_id)
     AND p_filial = ANY(COALESCE(public.get_user_filial_ids_internal(ur.user_id),'{}')) $$;

-- Um RAC → atribuição automática; zero ou vários → gestão (supervisor distribui). Nunca o autor da origem.
CREATE OR REPLACE FUNCTION private.rac_auto_responsible(p_filial uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE WHEN cardinality(u) = 1 THEN u[1] END FROM (SELECT private.rac_users_of_filial(p_filial) u) x $$;

-- Equipamento do Parque só quando a série corresponde a exatamente um equipamento
CREATE OR REPLACE FUNCTION private.rac_unique_equipment(p_serial text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE WHEN count(*) = 1 THEN (array_agg(e.id))[1] END
    FROM public.client_equipment e
   WHERE private.rac_norm(p_serial) IS NOT NULL AND private.rac_norm(e.serial_chassis) = private.rac_norm(p_serial) $$;

-- Identidade da máquina: série normalizada (comum a POP, checklist e Parque); sem série, equipamento; senão a própria origem
CREATE OR REPLACE FUNCTION private.rac_machine_key(p_serial text, p_equipment uuid, p_fallback text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE('sn:'||private.rac_norm(p_serial), 'eq:'||p_equipment::text, 'origem:'||p_fallback) $$;

-- Identidade do cliente: código normalizado; sem código, a própria origem (nunca agrupa por ausência)
CREATE OR REPLACE FUNCTION private.rac_client_key(p_code text, p_fallback text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE('cod:'||private.rac_norm(p_code), 'origem:'||p_fallback) $$;

CREATE OR REPLACE FUNCTION private.rac_task_realized(p_status text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(p_status,'pending') IN ('closed','completed') $$;

CREATE OR REPLACE FUNCTION private.rac_task_kind(p_type text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE WHEN p_type IN ('visita','technical_visit') THEN 'visita'
              WHEN p_type IN ('ligacao','prospection') THEN 'ligacao' END $$;

-- Etapa a partir do negócio; só aplicada a oportunidades explicitamente vinculadas a ele
CREATE OR REPLACE FUNCTION private.rac_stage_from_business(p_current text, p_status text, p_sold numeric, p_total numeric, p_loss text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE
    WHEN p_status = 'Venda Total' AND COALESCE(p_sold,0) > 0 THEN 'realizada'
    WHEN p_status = 'Venda Parcial' AND COALESCE(p_sold,0) > 0 AND COALESCE(p_total,0) - COALESCE(p_sold,0) > 0 THEN 'venda_parcial'
    WHEN p_status = 'Venda Parcial' AND COALESCE(p_sold,0) > 0 THEN 'realizada'
    WHEN p_status = 'Venda Perdida' AND NULLIF(trim(COALESCE(p_loss,'')),'') IS NOT NULL THEN 'perdida'
    WHEN p_status IN ('Prospect','Venda Perdida','Venda Total','Venda Parcial') THEN 'em_negociacao'
    ELSE p_current END $$;

CREATE OR REPLACE FUNCTION private.rac_checklist_complete(p_task uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  -- Obrigatórios do formulário Checklist da Oficina: chassi/nº de série informado, ao menos um item
  -- respondido, e todo item marcado com resposta (itens não marcados não são obrigatórios no formulário).
  SELECT NULLIF(btrim(COALESCE(t.checklist_machine->>'chassi_serie','')),'') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.products p WHERE p.task_id = t.id AND p.response_status IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.task_id = t.id
                      AND COALESCE(p.selected,false) AND p.response_status IS NULL)
    FROM public.tasks t WHERE t.id = p_task AND t.task_type = 'checklist' $$;

-- ---------- Falhas (registro persistente + reprocessamento) ----------
CREATE OR REPLACE FUNCTION private.rac_log_failure(p_type text, p_id uuid, p_state text, p_msg text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  INSERT INTO public.rac_generation_failures (source_type, source_id, error_state, error_message)
  VALUES (p_type, p_id, p_state, left(p_msg, 500))
  ON CONFLICT (source_type, source_id) DO UPDATE
    SET attempts = public.rac_generation_failures.attempts + 1, error_state = EXCLUDED.error_state,
        error_message = EXCLUDED.error_message, last_attempt_at = now(), resolved_at = NULL $$;

CREATE OR REPLACE FUNCTION private.rac_resolve_failure(p_type text, p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  UPDATE public.rac_generation_failures SET resolved_at = now()
   WHERE source_type = p_type AND source_id = p_id AND resolved_at IS NULL $$;

-- ---------- Alimentação ----------
CREATE OR REPLACE FUNCTION private.rac_upsert_from_checklist_item(p_product_id uuid, p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_id uuid; v_test boolean;
BEGIN
  INSERT INTO public.rac_opportunities (source_key, origin, source_task_id, source_product_id, filial_id,
         client_code, client_key, client_name, machine_serial, machine_model, machine_key, equipment_id,
         need, family, technical_status, generated_by, responsible_user_id, is_test)
  SELECT 'checklist:'||p.id, 'checklist', t.id, p.id, f.id,
         NULLIF(trim(t.clientcode),''), private.rac_client_key(t.clientcode, 'task:'||t.id),
         COALESCE(NULLIF(trim(t.client),''),'Cliente não informado'),
         NULLIF(trim(t.checklist_machine->>'chassi_serie'),''), NULLIF(trim(t.checklist_machine->>'modelo'),''),
         private.rac_machine_key(t.checklist_machine->>'chassi_serie', private.rac_unique_equipment(t.checklist_machine->>'chassi_serie'), 'task:'||t.id),
         private.rac_unique_equipment(t.checklist_machine->>'chassi_serie'),
         p.name, public.map_checklist_item_to_service(p.name), p.response_status, p_mode,
         CASE WHEN private.rac_norm(t.clientcode) = '999999' THEN NULL ELSE private.rac_auto_responsible(f.id) END,
         private.rac_norm(t.clientcode) = '999999'
    FROM public.products p
    JOIN public.tasks t ON t.id = p.task_id AND t.task_type = 'checklist'
    LEFT JOIN public.filiais f ON lower(trim(f.nome)) = lower(trim(t.filial))
   WHERE p.id = p_product_id
     AND p.response_status IN ('atencao','nao_conforme')
     AND public.map_checklist_item_to_service(p.name) IS NOT NULL       -- exclui Limpeza Geral
     AND private.rac_checklist_complete(t.id)                           -- independe da situação comercial
  ON CONFLICT (source_key) DO NOTHING
  RETURNING id, is_test INTO v_id, v_test;
  IF v_id IS NOT NULL THEN
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, to_stage, note)
    VALUES (v_id, 'gerada', 'nova', p_mode);
    IF v_test THEN INSERT INTO public.rac_test_records (record_type, record_id) VALUES ('rac_opportunity', v_id) ON CONFLICT DO NOTHING; END IF;
  END IF;
  PERFORM private.rac_resolve_failure('checklist_item', p_product_id);
END $$;

CREATE OR REPLACE FUNCTION private.rac_upsert_from_pop_execution(p_execution_id uuid, p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.rac_opportunities (source_key, origin, source_pops_machine_id, source_pop_execution_id, filial_id,
         client_code, client_key, client_name, machine_serial, machine_model, machine_key, equipment_id,
         need, family, technical_status, generated_by, responsible_user_id)
  SELECT 'pop:'||x.id, 'pop', m.id, x.id, m.pops_filial_id,
         NULLIF(trim(m.pops_client_code),''), private.rac_client_key(COALESCE(NULLIF(m.pops_client_code_norm,''), m.pops_client_code), 'pop:'||m.id),
         COALESCE(NULLIF(trim(m.pops_client_name),''),'Cliente não informado'),
         NULLIF(trim(m.pops_serial),''), NULLIF(trim(m.pops_model),''),
         private.rac_machine_key(COALESCE(NULLIF(m.pops_serial_norm,''), m.pops_serial), m.equipment_id, 'pop:'||m.id),
         m.equipment_id,
         s.name||' executada — revisitar com o resultado', s.name, 'pop', p_mode,
         private.rac_auto_responsible(m.pops_filial_id)
    FROM public.rac_pop_executions x
    JOIN public.pops_machines m ON m.id = x.pops_machine_id
    JOIN public.pops_services s ON s.id = COALESCE(x.service_id, m.final_service_id)
   WHERE x.id = p_execution_id AND m.active AND m.status = 'servicada'
  ON CONFLICT (source_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, to_stage, note)
    VALUES (v_id, 'gerada', 'nova', p_mode);
  END IF;
  PERFORM private.rac_resolve_failure('pop_execution', p_execution_id);
END $$;

-- ---------- Funil → carteira ----------
CREATE OR REPLACE FUNCTION private.rac_sync_business(p_business_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE b record; r record; v_new text; v_loss text; n integer := 0;
BEGIN
  SELECT op.id, op.status, op.valor_total_oportunidade total, op.valor_venda_fechada sold,
         NULLIF(trim(COALESCE(t.prospect_notes,'')),'') loss
    INTO b FROM public.opportunities op LEFT JOIN public.tasks t ON t.id = op.task_id WHERE op.id = p_business_id;
  IF b.id IS NULL THEN RETURN 0; END IF;
  FOR r IN SELECT ro.id, ro.stage, ro.loss_reason FROM public.rac_opportunities ro
            WHERE ro.crm_opportunity_id = p_business_id FOR UPDATE LOOP      -- só as explicitamente negociadas
    v_loss := CASE WHEN b.status = 'Venda Perdida' THEN COALESCE(b.loss, r.loss_reason) ELSE r.loss_reason END;
    v_new := private.rac_stage_from_business(r.stage, b.status, b.sold, b.total, v_loss);
    IF v_new IS DISTINCT FROM r.stage OR v_loss IS DISTINCT FROM r.loss_reason THEN
      UPDATE public.rac_opportunities SET stage = v_new, loss_reason = v_loss,
             concluded_at = CASE WHEN v_new IN ('realizada','perdida') THEN COALESCE(concluded_at, now()) ELSE NULL END
       WHERE id = r.id;
      IF v_new IS DISTINCT FROM r.stage THEN
        INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, crm_opportunity_id, from_stage, to_stage, note)
        VALUES (r.id, 'etapa', p_business_id, r.stage, v_new, 'funil: '||b.status);
      END IF;
      n := n + 1;
    END IF;
  END LOOP;
  PERFORM private.rac_resolve_failure('business', p_business_id);
  RETURN n;
END $$;

-- ---------- Revisita (visita realizada, após a geração; pendente conta quando concluída) ----------
CREATE OR REPLACE FUNCTION private.rac_apply_revisit(p_task_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t record; r record; n integer := 0;
BEGIN
  SELECT tk.id, tk.task_type, tk.status, tk.start_date,
         CASE WHEN tk.start_time ~ '^\s*([01]?[0-9]|2[0-3]):[0-5][0-9]'
              THEN ((tk.start_date + substring(tk.start_time from '([0-9]{1,2}:[0-9]{2})')::time) AT TIME ZONE 'America/Sao_Paulo')
              ELSE NULL END AS effective_at
    INTO t FROM public.tasks tk WHERE tk.id = p_task_id;
  IF t.id IS NULL OR private.rac_task_kind(t.task_type) IS DISTINCT FROM 'visita'
     OR NOT private.rac_task_realized(t.status) OR t.start_date IS NULL OR t.start_date > current_date THEN RETURN 0; END IF;
  FOR r IN SELECT ro.id, ro.revisited_at FROM public.rac_opportunity_events e
             JOIN public.rac_opportunities ro ON ro.id = e.rac_opportunity_id
            WHERE e.task_id = p_task_id AND e.event_type = 'visita'
              -- posterior à geração: com horário, compara data+hora; sem horário, só conta em dia seguinte
              AND CASE WHEN t.effective_at IS NOT NULL THEN t.effective_at > ro.created_at
                       ELSE t.start_date > (ro.created_at AT TIME ZONE 'America/Sao_Paulo')::date END
            FOR UPDATE OF ro LOOP
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, activity_date)
    VALUES (r.id, 'revisita', p_task_id, t.start_date) ON CONFLICT DO NOTHING;
    IF r.revisited_at IS NULL OR t.start_date < r.revisited_at THEN
      UPDATE public.rac_opportunities SET revisited_at = t.start_date, revisit_task_id = p_task_id WHERE id = r.id;  -- etapa preservada
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

-- ---------- Reprocessamento ----------
CREATE OR REPLACE FUNCTION private.rac_process_source(p_type text, p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF p_type = 'pop_execution' THEN PERFORM private.rac_upsert_from_pop_execution(p_id, 'automatico');
  ELSIF p_type = 'business' THEN PERFORM private.rac_sync_business(p_id);
  ELSE PERFORM private.rac_upsert_from_checklist_item(p_id, 'automatico'); END IF;
END $$;

CREATE OR REPLACE FUNCTION private.rac_try(p_type text, p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  BEGIN
    PERFORM private.rac_process_source(p_type, p_id);
  EXCEPTION WHEN OTHERS THEN
    PERFORM private.rac_log_failure(p_type, p_id, SQLSTATE, SQLERRM);
  END;
END $$;

-- Automático: até 20 pendentes (< 10 tentativas) a cada gravação de origem; sem agendamento
CREATE OR REPLACE FUNCTION private.rac_retry_failures() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT source_type, source_id FROM public.rac_generation_failures
            WHERE resolved_at IS NULL AND attempts < 10 AND last_attempt_at < now() - interval '1 minute'
            ORDER BY last_attempt_at LIMIT 20 FOR UPDATE SKIP LOCKED LOOP
    PERFORM private.rac_try(r.source_type, r.source_id); n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Recuperação manual (administrador) das falhas que atingiram o limite
CREATE OR REPLACE FUNCTION private.rac_failures_list()
RETURNS TABLE(id uuid, source_type text, source_id uuid, attempts integer, error_message text, last_attempt_at timestamptz, resolved_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT f.id, f.source_type, f.source_id, f.attempts, f.error_message, f.last_attempt_at, f.resolved_at
    FROM public.rac_generation_failures f WHERE private.rac_is_admin() ORDER BY f.resolved_at NULLS FIRST, f.last_attempt_at DESC LIMIT 500 $$;

CREATE OR REPLACE FUNCTION private.rac_failures_retry(p_ids uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF NOT private.rac_is_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  FOR r IN SELECT source_type, source_id FROM public.rac_generation_failures
            WHERE resolved_at IS NULL AND (p_ids IS NULL OR id = ANY(p_ids)) LIMIT 200 LOOP
    UPDATE public.rac_generation_failures SET attempts = 0 WHERE source_type = r.source_type AND source_id = r.source_id;
    PERFORM private.rac_try(r.source_type, r.source_id); n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- ---------- Gatilhos ----------
CREATE OR REPLACE FUNCTION private.rac_trg_products() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record;
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM public.tasks t, public.rac_settings c
                WHERE t.id = NEW.task_id AND t.task_type = 'checklist' AND t.created_at >= c.activated_at) THEN
      -- item novo/alterado pode completar o checklist: avalia todos os itens elegíveis dele
      FOR r IN SELECT p.id FROM public.products p WHERE p.task_id = NEW.task_id AND p.response_status IN ('atencao','nao_conforme') LOOP
        PERFORM private.rac_try('checklist_item', r.id);
      END LOOP;
    END IF;
    PERFORM private.rac_retry_failures();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rac: alimentacao por checklist nao concluida (%)', SQLSTATE;
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_feed_products AFTER INSERT OR UPDATE OF response_status, name, selected ON public.products
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_products();

CREATE OR REPLACE FUNCTION private.rac_trg_pops() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_exec uuid; v_seq integer;
BEGIN
  BEGIN
    IF NEW.status = 'servicada' AND NEW.final_service_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'servicada')
       AND now() >= (SELECT activated_at FROM public.rac_settings) THEN
      -- transição para serviçada = nova execução (vale para máquinas antigas)
      SELECT COALESCE(max(seq),0) + 1 INTO v_seq FROM public.rac_pop_executions WHERE pops_machine_id = NEW.id;
      INSERT INTO public.rac_pop_executions (pops_machine_id, seq, service_id, os_number, executed_at)
      VALUES (NEW.id, v_seq, NEW.final_service_id, NEW.os_number, NEW.executed_at) RETURNING id INTO v_exec;
      PERFORM private.rac_try('pop_execution', v_exec);
    ELSIF TG_OP = 'UPDATE' AND NEW.status = 'servicada' AND OLD.status = 'servicada' THEN
      -- correção de OS/data/serviço = edição da execução atual; nunca nova oportunidade
      UPDATE public.rac_pop_executions x SET os_number = NEW.os_number, executed_at = NEW.executed_at, service_id = NEW.final_service_id
       WHERE x.pops_machine_id = NEW.id AND x.seq = (SELECT max(seq) FROM public.rac_pop_executions WHERE pops_machine_id = NEW.id);
    END IF;
    PERFORM private.rac_retry_failures();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rac: alimentacao por POP nao concluida (%)', SQLSTATE;
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_feed_pops AFTER INSERT OR UPDATE OF status, final_service_id, executed_at, os_number ON public.pops_machines
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_pops();

CREATE OR REPLACE FUNCTION private.rac_trg_business() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.rac_opportunities WHERE crm_opportunity_id = NEW.id) THEN
    PERFORM private.rac_try('business', NEW.id);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'rac: sincronizacao com o funil nao concluida (%)', SQLSTATE;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_sync_business AFTER UPDATE OF status, valor_venda_fechada, valor_total_oportunidade ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_business();

-- Atividade: revisita quando concluída; motivo de perda do fluxo comercial; checklist completado
CREATE OR REPLACE FUNCTION private.rac_trg_tasks() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record;
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM public.rac_opportunity_events WHERE task_id = NEW.id) THEN
      PERFORM private.rac_apply_revisit(NEW.id);
      FOR r IN SELECT DISTINCT ro.crm_opportunity_id FROM public.rac_opportunities ro
                 JOIN public.opportunities op ON op.id = ro.crm_opportunity_id WHERE op.task_id = NEW.id LOOP
        PERFORM private.rac_try('business', r.crm_opportunity_id);
      END LOOP;
    END IF;
    IF NEW.task_type = 'checklist' AND NEW.created_at >= (SELECT activated_at FROM public.rac_settings) THEN
      FOR r IN SELECT p.id FROM public.products p WHERE p.task_id = NEW.id AND p.response_status IN ('atencao','nao_conforme') LOOP
        PERFORM private.rac_try('checklist_item', r.id);
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rac: atualizacao pela atividade nao concluida (%)', SQLSTATE;
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_from_tasks AFTER UPDATE OF status, start_date, start_time, prospect_notes, task_type, checklist_machine, clientcode, filial ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_tasks();

-- ---------- Registros de teste: IDs gravados na criação (mesmo se a vinculação falhar) ----------
CREATE OR REPLACE FUNCTION private.rac_trg_test_capture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_type text; v_code text; v_test_user uuid;
BEGIN
  IF TG_TABLE_NAME = 'tasks' THEN v_type := 'task'; v_code := NEW.clientcode;
  ELSIF TG_TABLE_NAME = 'visit_schedules' THEN v_type := 'visit_schedule'; v_code := NEW.client_code;
  ELSE v_type := 'opportunity'; SELECT clientcode INTO v_code FROM public.tasks WHERE id = NEW.task_id; END IF;
  IF private.rac_norm(v_code) = '999999' THEN
    SELECT test_user_id INTO v_test_user FROM public.rac_settings;
    IF v_test_user IS NULL OR auth.uid() IS DISTINCT FROM v_test_user THEN
      RAISE EXCEPTION 'Cliente 999999 reservado para a conta de teste autorizada' USING ERRCODE='42501';
    END IF;
    INSERT INTO public.rac_test_records (record_type, record_id) VALUES (v_type, NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rac_test_capture AFTER INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION private.rac_trg_test_capture();
CREATE TRIGGER rac_test_capture AFTER INSERT ON public.visit_schedules FOR EACH ROW EXECUTE FUNCTION private.rac_trg_test_capture();
CREATE TRIGGER rac_test_capture AFTER INSERT ON public.opportunities FOR EACH ROW EXECUTE FUNCTION private.rac_trg_test_capture();

-- Carga histórica preparada: NÃO executada e sem permissão de execução para usuários
CREATE OR REPLACE FUNCTION private.rac_backfill() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record; n integer := 0; v_exec uuid;
BEGIN
  FOR r IN SELECT p.id FROM public.products p JOIN public.tasks t ON t.id = p.task_id
            WHERE t.task_type = 'checklist' AND p.response_status IN ('atencao','nao_conforme') LOOP
    PERFORM private.rac_upsert_from_checklist_item(r.id, 'carga_historica'); n := n + 1; END LOOP;
  FOR r IN SELECT m.id, m.final_service_id, m.os_number, m.executed_at FROM public.pops_machines m
            WHERE m.active AND m.status = 'servicada' AND m.final_service_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.rac_pop_executions x WHERE x.pops_machine_id = m.id) LOOP
    INSERT INTO public.rac_pop_executions (pops_machine_id, seq, service_id, os_number, executed_at)
    VALUES (r.id, 1, r.final_service_id, r.os_number, r.executed_at) RETURNING id INTO v_exec;
    PERFORM private.rac_upsert_from_pop_execution(v_exec, 'carga_historica'); n := n + 1; END LOOP;
  UPDATE public.rac_settings SET historical_loaded_at = now();
  RETURN n;
END $$;

-- ---------- Leitura ----------
CREATE OR REPLACE FUNCTION private.rac_list(p_filial_ids uuid[], p_divisionals text[], p_responsible uuid,
  p_origin text, p_stage text, p_revisit text, p_search text, p_test boolean)
RETURNS SETOF public.rac_opportunities LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_f uuid[]; v_nofilial boolean; v_test_user uuid;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF COALESCE(p_test,false) THEN
    SELECT test_user_id INTO v_test_user FROM public.rac_settings;
    IF NOT (private.rac_is_admin() OR auth.uid() = v_test_user) THEN RAISE EXCEPTION 'Acesso negado aos testes' USING ERRCODE='42501'; END IF;
  END IF;
  v_f := private.rac_effective_filiais(p_filial_ids, p_divisionals);
  v_nofilial := private.rac_is_global() AND COALESCE(cardinality(p_filial_ids),0) = 0 AND COALESCE(cardinality(p_divisionals),0) = 0;
  RETURN QUERY SELECT o.* FROM public.rac_opportunities o
   WHERE (o.filial_id = ANY(v_f) OR (o.filial_id IS NULL AND v_nofilial))
     AND o.is_test = COALESCE(p_test,false)
     AND (p_responsible IS NULL OR o.responsible_user_id = p_responsible)
     AND (p_origin IS NULL OR o.origin = p_origin)
     AND (p_stage IS NULL OR o.stage = p_stage)
     AND (p_revisit IS NULL OR (p_revisit = 'revisitada') = (o.revisited_at IS NOT NULL))
     AND (NULLIF(trim(p_search),'') IS NULL OR o.client_code ILIKE '%'||trim(p_search)||'%' OR o.client_name ILIKE '%'||trim(p_search)||'%');
END $$;

-- Valores por negócio (uma linha por negócio) — somente negócios acessíveis ao usuário
CREATE OR REPLACE FUNCTION private.rac_business_values(p_ids uuid[])
RETURNS TABLE(id uuid, status text, total numeric, sold numeric, open_balance numeric, lost numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT op.id, op.status, COALESCE(op.valor_total_oportunidade,0),
         CASE WHEN op.status IN ('Venda Total','Venda Parcial') THEN COALESCE(op.valor_venda_fechada,0) ELSE 0 END,
         CASE WHEN op.status = 'Venda Parcial' THEN GREATEST(COALESCE(op.valor_total_oportunidade,0) - COALESCE(op.valor_venda_fechada,0),0)
              WHEN op.status = 'Prospect' THEN COALESCE(op.valor_total_oportunidade,0) ELSE 0 END,
         CASE WHEN op.status = 'Venda Perdida' THEN COALESCE(op.valor_total_oportunidade,0) ELSE 0 END
    FROM public.opportunities op
   WHERE private.rac_caller_ok() AND op.id = ANY(COALESCE(p_ids,'{}'))
     AND public.can_access_task_related_data(op.task_id) $$;

-- Atividades vinculadas (uma linha por atividade/agendamento), com a situação de realização
CREATE OR REPLACE FUNCTION private.rac_events_of(p_ids uuid[])
RETURNS TABLE(event_type text, task_id uuid, visit_schedule_id uuid, realized boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT DISTINCT e.event_type, e.task_id, e.visit_schedule_id,
         CASE WHEN e.task_id IS NOT NULL THEN private.rac_task_realized(t.status) ELSE vs.status = 'realizado' END
    FROM public.rac_opportunity_events e
    JOIN public.rac_opportunities o ON o.id = e.rac_opportunity_id
    LEFT JOIN public.tasks t ON t.id = e.task_id
    LEFT JOIN public.visit_schedules vs ON vs.id = e.visit_schedule_id
   WHERE e.rac_opportunity_id = ANY(COALESCE(p_ids,'{}'))
     AND e.event_type IN ('ligacao','visita','agendamento')
     AND private.rac_visible(o.filial_id) $$;

CREATE OR REPLACE FUNCTION public.get_rac_portfolio(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL,
  p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL,
  p_search text DEFAULT NULL, p_test boolean DEFAULT false, p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 1000)
RETURNS TABLE(id uuid, origin text, filial_id uuid, client_code text, client_key text, client_name text, machine_serial text,
  machine_model text, machine_key text, need text, family text, technical_status text, stage text, revisited_at date,
  crm_opportunity_id uuid, business_status text, business_total numeric, business_sold numeric, business_open_balance numeric,
  loss_reason text, responsible_user_id uuid, source_task_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  WITH l AS (
    SELECT * FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, p_test) x
     WHERE p_after_id IS NULL OR x.id > p_after_id
     ORDER BY x.id LIMIT LEAST(GREATEST(COALESCE(p_limit,1000),1),1000))
  SELECT l.id, l.origin, l.filial_id, l.client_code, l.client_key, l.client_name, l.machine_serial, l.machine_model, l.machine_key,
         l.need, l.family, l.technical_status, l.stage, l.revisited_at, l.crm_opportunity_id,
         b.status, b.total, b.sold, b.open_balance,
         l.loss_reason, l.responsible_user_id, l.source_task_id, l.created_at
    FROM l LEFT JOIN private.rac_business_values((SELECT array_agg(DISTINCT l2.crm_opportunity_id) FROM l l2)) b ON b.id = l.crm_opportunity_id
   ORDER BY l.id $$;

CREATE OR REPLACE FUNCTION public.get_rac_indicators(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL,
  p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL,
  p_search text DEFAULT NULL, p_test boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  WITH o AS (SELECT * FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, p_test)),
  ev AS (SELECT * FROM private.rac_events_of((SELECT array_agg(o2.id) FROM o o2))),
  v AS (SELECT * FROM private.rac_business_values((SELECT array_agg(DISTINCT o3.crm_opportunity_id) FROM o o3 WHERE o3.crm_opportunity_id IS NOT NULL)))
  SELECT jsonb_build_object(
    'clients_total', (SELECT count(DISTINCT client_key) FROM o),
    'clients_revisited', (SELECT count(DISTINCT client_key) FROM o WHERE revisited_at IS NOT NULL),
    'machines_total', (SELECT count(DISTINCT machine_key) FROM o),
    'machines_revisited', (SELECT count(DISTINCT machine_key) FROM o WHERE revisited_at IS NOT NULL),
    'total', (SELECT count(*) FROM o),
    'worked', (SELECT count(*) FROM o WHERE stage <> 'nova'),
    'open', (SELECT count(*) FROM o WHERE stage NOT IN ('realizada','perdida')),
    'negotiation', (SELECT count(*) FROM o WHERE stage = 'em_negociacao'),
    'partial', (SELECT count(*) FROM o WHERE stage = 'venda_parcial'),
    'won', (SELECT count(*) FROM o WHERE stage = 'realizada'),
    'lost', (SELECT count(*) FROM o WHERE stage = 'perdida'),
    'businesses', (SELECT count(*) FROM v),
    'sold_value', COALESCE((SELECT sum(sold) FROM v),0),
    'open_balance_value', COALESCE((SELECT sum(open_balance) FROM v),0),
    'lost_value', COALESCE((SELECT sum(lost) FROM v),0),
    'calls', (SELECT count(DISTINCT task_id) FROM ev WHERE event_type = 'ligacao' AND realized),
    'visits', (SELECT count(DISTINCT task_id) FROM ev WHERE event_type = 'visita' AND realized),
    'schedules', (SELECT count(DISTINCT visit_schedule_id) FROM ev WHERE event_type = 'agendamento' AND NOT realized)) $$;

CREATE OR REPLACE FUNCTION private.rac_history(p_id uuid) RETURNS SETOF public.rac_opportunity_events
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rac_opportunities o WHERE o.id = p_id AND private.rac_visible(o.filial_id)) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT * FROM public.rac_opportunity_events WHERE rac_opportunity_id = p_id ORDER BY created_at, id;
END $$;
CREATE OR REPLACE FUNCTION public.get_rac_opportunity_history(p_id uuid)
RETURNS TABLE(event_type text, task_id uuid, visit_schedule_id uuid, crm_opportunity_id uuid, activity_date date,
  from_stage text, to_stage text, note text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT e.event_type, e.task_id, e.visit_schedule_id, e.crm_opportunity_id, e.activity_date, e.from_stage, e.to_stage, e.note, e.created_at
    FROM private.rac_history(p_id) e $$;

-- Negócios existentes do mesmo cliente, acessíveis ao usuário, sem misturar teste e real
CREATE OR REPLACE FUNCTION private.rac_client_businesses(p_rac_id uuid)
RETURNS TABLE(id uuid, task_id uuid, status text, total numeric, sold numeric, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE o record;
BEGIN
  SELECT ro.id, ro.client_code, ro.filial_id, ro.is_test INTO o FROM public.rac_opportunities ro WHERE ro.id = p_rac_id;
  IF o.id IS NULL OR NOT private.rac_visible(o.filial_id) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF private.rac_norm(o.client_code) IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT op.id, op.task_id, op.status, op.valor_total_oportunidade, op.valor_venda_fechada, op.created_at
    FROM public.opportunities op JOIN public.tasks t ON t.id = op.task_id
   WHERE private.rac_norm(t.clientcode) = private.rac_norm(o.client_code)
     AND (private.rac_norm(t.clientcode) = '999999') = o.is_test
     AND public.can_access_task_related_data(op.task_id)
   ORDER BY op.created_at DESC LIMIT 200;
END $$;
CREATE OR REPLACE FUNCTION public.get_rac_client_businesses(p_rac_id uuid)
RETURNS TABLE(id uuid, task_id uuid, status text, total numeric, sold numeric, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT * FROM private.rac_client_businesses(p_rac_id) $$;

-- ---------- Escrita (idempotente) ----------
-- p_lines: [{"id": uuid, "worked": bool, "business_id": uuid|null, "loss_reason": text|null}]
CREATE OR REPLACE FUNCTION private.rac_register_activity(p_task_id uuid, p_lines jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t record; l jsonb; o record; b record; v_kind text; v_new text; v_biz uuid; v_loss text; v_test boolean;
        v_changed boolean; n integer := 0;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF NOT public.can_access_task_related_data(p_task_id) THEN RAISE EXCEPTION 'Acesso negado a atividade' USING ERRCODE='42501'; END IF;
  SELECT tk.id, tk.task_type, tk.clientcode, tk.start_date, tk.prospect_notes INTO t FROM public.tasks tk WHERE tk.id = p_task_id;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Atividade inexistente' USING ERRCODE='P0002'; END IF;
  IF private.rac_norm(t.clientcode) IS NULL THEN RAISE EXCEPTION 'Atividade sem codigo de cliente' USING ERRCODE='22023'; END IF;
  v_kind := private.rac_task_kind(t.task_type);
  IF v_kind IS NULL THEN RAISE EXCEPTION 'Tipo de atividade nao aceito' USING ERRCODE='22023'; END IF;
  v_test := private.rac_norm(t.clientcode) = '999999';
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines,'[]')) LOOP
    SELECT * INTO o FROM public.rac_opportunities ro WHERE ro.id = (l->>'id')::uuid FOR UPDATE;
    IF o.id IS NULL OR o.filial_id IS NULL OR NOT private.rac_visible(o.filial_id) THEN
      RAISE EXCEPTION 'Oportunidade fora do escopo' USING ERRCODE='42501'; END IF;
    IF private.rac_norm(o.client_code) IS NULL OR private.rac_norm(o.client_code) <> private.rac_norm(t.clientcode) THEN
      RAISE EXCEPTION 'Atividade de outro cliente' USING ERRCODE='22023'; END IF;
    IF o.is_test <> v_test THEN RAISE EXCEPTION 'Registro de teste nao pode ser vinculado a registro real' USING ERRCODE='22023'; END IF;
    IF NOT COALESCE((l->>'worked')::boolean, true) THEN CONTINUE; END IF;

    v_biz := NULLIF(l->>'business_id','')::uuid;
    v_loss := NULLIF(trim(COALESCE(l->>'loss_reason','')),'');
    v_new := o.stage;
    IF v_biz IS NOT NULL THEN
      SELECT op.id, op.status, op.task_id, op.valor_total_oportunidade AS total, op.valor_venda_fechada AS sold,
             tk.clientcode, NULLIF(trim(COALESCE(tk.prospect_notes,'')),'') AS flow_loss
        INTO b FROM public.opportunities op JOIN public.tasks tk ON tk.id = op.task_id WHERE op.id = v_biz;
      IF b.id IS NULL OR NOT public.can_access_task_related_data(b.task_id) THEN
        RAISE EXCEPTION 'Negocio fora do escopo' USING ERRCODE='42501'; END IF;
      IF private.rac_norm(b.clientcode) IS DISTINCT FROM private.rac_norm(o.client_code) THEN
        RAISE EXCEPTION 'Negocio de outro cliente' USING ERRCODE='22023'; END IF;
      v_loss := COALESCE(v_loss, b.flow_loss, o.loss_reason);
      IF b.status = 'Venda Total' AND COALESCE(b.sold,0) <= 0 THEN RAISE EXCEPTION 'Informe o valor vendido' USING ERRCODE='22023'; END IF;
      IF b.status = 'Venda Parcial' AND COALESCE(b.sold,0) <= 0 THEN RAISE EXCEPTION 'Informe o valor vendido da venda parcial' USING ERRCODE='22023'; END IF;
      IF b.status = 'Venda Perdida' AND v_loss IS NULL THEN RAISE EXCEPTION 'Informe o motivo da perda' USING ERRCODE='22023'; END IF;
      v_new := private.rac_stage_from_business(o.stage, b.status, b.sold, b.total, v_loss);
    ELSIF o.stage = 'nova' THEN
      v_new := 'em_atendimento';             -- ligação/visita nunca conclui nem reabre
    END IF;

    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, crm_opportunity_id, activity_date, from_stage, to_stage, created_by)
    VALUES (o.id, v_kind, p_task_id, v_biz, t.start_date, o.stage, v_new, auth.uid())
    ON CONFLICT DO NOTHING;
    v_changed := FOUND;
    IF v_biz IS NOT NULL AND v_biz IS DISTINCT FROM o.crm_opportunity_id THEN
      INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, crm_opportunity_id, from_stage, to_stage, created_by)
      VALUES (o.id, 'negocio', v_biz, o.stage, v_new, auth.uid());
      v_changed := true;
    END IF;
    IF v_changed THEN
      UPDATE public.rac_opportunities ro SET
        stage = v_new,
        crm_opportunity_id = COALESCE(v_biz, ro.crm_opportunity_id),
        loss_reason = CASE WHEN v_new = 'perdida' THEN v_loss ELSE ro.loss_reason END,
        concluded_at = CASE WHEN v_new IN ('realizada','perdida') THEN COALESCE(ro.concluded_at, now()) ELSE NULL END
      WHERE ro.id = o.id;
      IF v_new IS DISTINCT FROM o.stage THEN
        INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, from_stage, to_stage, created_by)
        VALUES (o.id, 'etapa', NULL, o.stage, v_new, auth.uid());
      END IF;
      n := n + 1;
    END IF;
  END LOOP;
  PERFORM private.rac_apply_revisit(p_task_id);   -- conta já se a visita estiver realizada; senão quando for concluída
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_register_activity(p_task_id uuid, p_lines jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_register_activity(p_task_id, p_lines) $$;

CREATE OR REPLACE FUNCTION private.rac_link_schedule(p_schedule_id uuid, p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE s record; n integer := 0; i uuid; o record;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT vs.id, vs.client_code, vs.filial_id, vs.seller_id, vs.planned_date INTO s FROM public.visit_schedules vs WHERE vs.id = p_schedule_id;
  IF s.id IS NULL OR NOT private.rac_can_see_schedule(s.seller_id, s.filial_id) THEN
    RAISE EXCEPTION 'Agendamento inexistente ou fora do escopo' USING ERRCODE='42501'; END IF;
  IF private.rac_norm(s.client_code) IS NULL OR s.filial_id IS NULL THEN
    RAISE EXCEPTION 'Agendamento sem cliente ou filial' USING ERRCODE='22023'; END IF;
  FOREACH i IN ARRAY COALESCE(p_ids,'{}') LOOP
    SELECT ro.id, ro.client_code, ro.filial_id, ro.is_test INTO o FROM public.rac_opportunities ro WHERE ro.id = i;
    IF o.id IS NULL OR o.filial_id IS NULL OR NOT private.rac_visible(o.filial_id)
       OR private.rac_norm(o.client_code) IS DISTINCT FROM private.rac_norm(s.client_code) THEN
      RAISE EXCEPTION 'Oportunidade fora do escopo ou de outro cliente' USING ERRCODE='42501'; END IF;
    IF o.is_test <> (private.rac_norm(s.client_code) = '999999') THEN
      RAISE EXCEPTION 'Registro de teste nao pode ser vinculado a registro real' USING ERRCODE='22023'; END IF;
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, visit_schedule_id, activity_date, created_by)
    VALUES (i, 'agendamento', p_schedule_id, s.planned_date, auth.uid()) ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_link_schedule(p_schedule_id uuid, p_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT private.rac_link_schedule(p_schedule_id, p_ids) $$;

CREATE OR REPLACE FUNCTION private.rac_schedule_links(p_schedule_id uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(e.rac_opportunity_id),'{}') FROM public.rac_opportunity_events e
    JOIN public.rac_opportunities o ON o.id = e.rac_opportunity_id
    JOIN public.visit_schedules vs ON vs.id = e.visit_schedule_id
   WHERE e.visit_schedule_id = p_schedule_id AND private.rac_visible(o.filial_id)
     AND private.rac_can_see_schedule(vs.seller_id, vs.filial_id) $$;
CREATE OR REPLACE FUNCTION public.get_rac_schedule_links(p_schedule_id uuid)
RETURNS TABLE(rac_opportunity_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT x FROM unnest(private.rac_schedule_links(p_schedule_id)) x $$;

-- Distribuição pelo supervisor/gerente/administrador, só para RAC ativo da filial
CREATE OR REPLACE FUNCTION private.rac_assign(p_ids uuid[], p_user uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE i uuid; o record; n integer := 0;
BEGIN
  IF NOT private.rac_is_manager() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  FOREACH i IN ARRAY COALESCE(p_ids,'{}') LOOP
    SELECT ro.id, ro.filial_id, ro.responsible_user_id INTO o FROM public.rac_opportunities ro WHERE ro.id = i FOR UPDATE;
    IF o.id IS NULL OR NOT private.rac_visible(o.filial_id) THEN RAISE EXCEPTION 'Oportunidade fora do escopo' USING ERRCODE='42501'; END IF;
    IF p_user IS NOT NULL AND NOT (p_user = ANY(private.rac_users_of_filial(o.filial_id))) THEN
      RAISE EXCEPTION 'Responsavel nao e RAC ativo desta filial' USING ERRCODE='22023'; END IF;
    IF o.responsible_user_id IS DISTINCT FROM p_user THEN
      UPDATE public.rac_opportunities SET responsible_user_id = p_user WHERE id = i;
      INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, note, created_by)
      VALUES (i, 'atribuicao', COALESCE(p_user::text,'sem responsavel'), auth.uid());
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rac_assign(p_ids uuid[], p_user uuid) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_assign(p_ids, p_user) $$;

CREATE OR REPLACE FUNCTION private.rac_responsibles(p_filial_ids uuid[], p_divisionals text[])
RETURNS TABLE(user_id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT DISTINCT u, p.name FROM unnest(private.rac_effective_filiais(p_filial_ids, p_divisionals)) f
    CROSS JOIN LATERAL unnest(private.rac_users_of_filial(f)) u
    JOIN public.profiles p ON p.user_id = u
   WHERE private.rac_caller_ok() ORDER BY p.name $$;
CREATE OR REPLACE FUNCTION public.get_rac_responsibles(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL)
RETURNS TABLE(user_id uuid, name text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$
  SELECT * FROM private.rac_responsibles(p_filial_ids, p_divisionals) $$;

CREATE OR REPLACE FUNCTION public.get_rac_failures()
RETURNS TABLE(id uuid, source_type text, source_id uuid, attempts integer, error_message text, last_attempt_at timestamptz, resolved_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT * FROM private.rac_failures_list() $$;
CREATE OR REPLACE FUNCTION public.rac_retry_failures(p_ids uuid[] DEFAULT NULL) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_failures_retry(p_ids) $$;

-- ---------- Teste controlado (somente administrador ativo; conta de teste única) ----------
CREATE OR REPLACE FUNCTION private.rac_test_configure(p_test_user uuid, p_filial_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NOT private.rac_is_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF p_test_user IS NOT NULL AND NOT (p_filial_id = ANY(COALESCE(public.get_user_filial_ids_internal(p_test_user),'{}'))) THEN
    RAISE EXCEPTION 'Conta de teste sem vinculo com a filial' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.tasks WHERE private.rac_norm(clientcode) = '999999'
               AND id NOT IN (SELECT record_id FROM public.rac_test_records WHERE record_type = 'task'))
     OR EXISTS (SELECT 1 FROM public.clients_master WHERE client_code_norm = '999999' OR client_code = '999999')
     OR EXISTS (SELECT 1 FROM public.client_equipment WHERE client_code = '999999')
     OR EXISTS (SELECT 1 FROM public.pops_machines WHERE pops_client_code_norm = '999999') THEN
    RAISE EXCEPTION 'Codigo 999999 pertence a cliente real' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.filiais WHERE id = p_filial_id AND nome = 'TESTE PIPELINE RAC') THEN
    RAISE EXCEPTION 'Use a filial exclusiva TESTE PIPELINE RAC' USING ERRCODE='22023'; END IF;
  INSERT INTO public.rac_test_records (record_type, record_id) VALUES ('filial', p_filial_id) ON CONFLICT DO NOTHING;
  UPDATE public.rac_settings SET test_user_id = p_test_user, test_filial_id = p_filial_id;
END $$;

CREATE OR REPLACE FUNCTION private.rac_test_seed() RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE ids uuid[]; c record;
BEGIN
  IF NOT private.rac_is_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT test_user_id, test_filial_id INTO c FROM public.rac_settings;
  IF c.test_user_id IS NULL OR c.test_filial_id IS NULL THEN RAISE EXCEPTION 'Configure a conta de teste' USING ERRCODE='22023'; END IF;
  WITH ins AS (
    INSERT INTO public.rac_opportunities (source_key, origin, filial_id, client_code, client_key, client_name, machine_serial, machine_model,
           machine_key, need, family, technical_status, is_test, generated_by, responsible_user_id)
    SELECT 'teste:'||gen_random_uuid(), v.origin, c.test_filial_id, '999999', 'cod:999999', 'TESTE PIPELINE RAC', v.serial, v.model,
           'sn:'||v.serial, v.need, v.family, v.tech, true, 'teste', c.test_user_id
      FROM (VALUES ('checklist','TESTERAC01','TESTE S680','TESTE PIPELINE RAC - Verificacao de Pneus','Pneus','nao_conforme'),
                   ('checklist','TESTERAC01','TESTE S680','TESTE PIPELINE RAC - Teste de Bateria','Baterias','atencao'),
                   ('pop','TESTERAC01','TESTE S680','TESTE PIPELINE RAC - Analise de Oleo executada','Analise de Oleo','pop'),
                   ('pop','TESTERAC02','TESTE 8R','TESTE PIPELINE RAC - Inspecao executada','Inspecao','pop')) v(origin,serial,model,need,family,tech)
    RETURNING id)
  SELECT array_agg(ins.id) INTO ids FROM ins;
  INSERT INTO public.rac_test_records (record_type, record_id) SELECT 'rac_opportunity', x FROM unnest(ids) x ON CONFLICT DO NOTHING;
  RETURN ids;
END $$;

CREATE OR REPLACE FUNCTION private.rac_test_records_list()
RETURNS TABLE(record_type text, record_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT r.record_type, r.record_id, r.created_at FROM public.rac_test_records r
   WHERE private.rac_is_admin() ORDER BY r.created_at $$;

-- Limpeza completa, exclusivamente pelos IDs registrados em rac_test_records.
CREATE OR REPLACE FUNCTION private.rac_test_cleanup() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r jsonb := '{}'; n integer; v_tasks uuid[]; v_sched uuid[]; v_opps uuid[]; v_rac uuid[]; v_fil uuid[];
BEGIN
  IF NOT private.rac_is_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT array_agg(record_id) FILTER (WHERE record_type='task'),
         array_agg(record_id) FILTER (WHERE record_type='visit_schedule'),
         array_agg(record_id) FILTER (WHERE record_type='opportunity'),
         array_agg(record_id) FILTER (WHERE record_type='rac_opportunity'),
         array_agg(record_id) FILTER (WHERE record_type='filial')
    INTO v_tasks, v_sched, v_opps, v_rac, v_fil FROM public.rac_test_records;
  v_tasks := COALESCE(v_tasks,'{}'); v_sched := COALESCE(v_sched,'{}'); v_opps := COALESCE(v_opps,'{}');
  v_rac := COALESCE(v_rac,'{}'); v_fil := COALESCE(v_fil,'{}');
  -- trava: nenhum ID registrado pode apontar para registro real
  IF EXISTS (SELECT 1 FROM public.tasks WHERE id = ANY(v_tasks) AND private.rac_norm(clientcode) IS DISTINCT FROM '999999')
     OR EXISTS (SELECT 1 FROM public.visit_schedules WHERE id = ANY(v_sched) AND private.rac_norm(client_code) IS DISTINCT FROM '999999')
     OR EXISTS (SELECT 1 FROM public.rac_opportunities WHERE id = ANY(v_rac) AND NOT is_test) THEN
    RAISE EXCEPTION 'Registro real encontrado entre os IDs de teste; limpeza cancelada' USING ERRCODE='22023'; END IF;
  DELETE FROM public.rac_opportunity_events WHERE rac_opportunity_id = ANY(v_rac) OR task_id = ANY(v_tasks); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('eventos', n);
  DELETE FROM public.rac_opportunities WHERE id = ANY(v_rac); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('oportunidades_rac', n);
  DELETE FROM public.rac_generation_failures WHERE source_id = ANY(v_tasks || v_opps); 
  DELETE FROM public.task_followups WHERE task_id = ANY(v_tasks); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('retornos', n);
  DELETE FROM public.opportunities WHERE id = ANY(v_opps) OR task_id = ANY(v_tasks); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('negocios', n);
  UPDATE public.visit_schedules SET reschedule_from_id = NULL WHERE reschedule_from_id = ANY(v_sched) AND NOT (id = ANY(v_sched));
  DELETE FROM public.visit_schedules WHERE id = ANY(v_sched); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('agendamentos', n);
  DELETE FROM public.tasks WHERE id = ANY(v_tasks); GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('atividades', n);  -- itens, lembretes e logs em cascata
  UPDATE public.rac_settings SET test_user_id = NULL, test_filial_id = NULL;
  DELETE FROM public.rac_test_records WHERE record_type <> 'filial';
  r := r || jsonb_build_object('filiais_teste_pendentes', cardinality(v_fil));  -- a filial de teste é removida com a conta de teste
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.rac_test_configure(p_test_user uuid, p_filial_id uuid) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_test_configure(p_test_user, p_filial_id) $$;
CREATE OR REPLACE FUNCTION public.rac_test_seed() RETURNS uuid[] LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_test_seed() $$;
CREATE OR REPLACE FUNCTION public.rac_test_cleanup() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_test_cleanup() $$;
CREATE OR REPLACE FUNCTION public.get_rac_test_records() RETURNS TABLE(record_type text, record_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT * FROM private.rac_test_records_list() $$;

-- ---------- Isolamento centralizado dos registros de teste ----------
-- Regra única: código de cliente 999999 = teste. Políticas restritivas escondem esses registros de
-- todos os usuários, exceto a conta de teste configurada; com zero registros de teste, nada muda.
CREATE OR REPLACE FUNCTION public.rac_is_test_code(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT NULLIF(upper(regexp_replace(COALESCE(p,''),'[^A-Za-z0-9]','','g')),'') = '999999' $$;
CREATE OR REPLACE FUNCTION public.rac_is_test_user() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT EXISTS (SELECT 1 FROM public.rac_settings WHERE test_user_id IS NOT NULL AND test_user_id = auth.uid()) $$;
CREATE POLICY rac_hide_test_tasks ON public.tasks AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT COALESCE(public.rac_is_test_code(clientcode),false) OR (SELECT public.rac_is_test_user()))
  WITH CHECK (NOT COALESCE(public.rac_is_test_code(clientcode),false) OR (SELECT public.rac_is_test_user()));
CREATE POLICY rac_hide_test_schedules ON public.visit_schedules AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT COALESCE(public.rac_is_test_code(client_code),false) OR (SELECT public.rac_is_test_user()))
  WITH CHECK (NOT COALESCE(public.rac_is_test_code(client_code),false) OR (SELECT public.rac_is_test_user()));

-- ---------- Permissões de execução ----------
DO $grants$
DECLARE f record;
BEGIN
  -- tudo que é rac_* fica sem acesso para public/anon/authenticated
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname IN ('private','public') AND (p.proname LIKE 'rac\_%' OR p.proname LIKE 'get\_rac\_%') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f.sig);
  END LOOP;
END $grants$;

-- wrappers públicos: só usuários autenticados
GRANT EXECUTE ON FUNCTION
  public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer),
  public.get_rac_indicators(uuid[],text[],uuid,text,text,text,text,boolean),
  public.get_rac_opportunity_history(uuid), public.get_rac_client_businesses(uuid),
  public.rac_register_activity(uuid,jsonb), public.rac_link_schedule(uuid,uuid[]), public.get_rac_schedule_links(uuid),
  public.rac_assign(uuid[],uuid), public.get_rac_responsibles(uuid[],text[]),
  public.get_rac_failures(), public.rac_retry_failures(uuid[]),
  public.rac_test_configure(uuid,uuid), public.rac_test_seed(), public.rac_test_cleanup(), public.get_rac_test_records(),
  public.rac_is_test_code(text), public.rac_is_test_user()
  TO authenticated;

-- privadas chamadas diretamente pelos wrappers INVOKER (todas validam escopo/papel internamente)
GRANT EXECUTE ON FUNCTION
  private.rac_list(uuid[],text[],uuid,text,text,text,text,boolean), private.rac_business_values(uuid[]),
  private.rac_events_of(uuid[]), private.rac_history(uuid), private.rac_client_businesses(uuid),
  private.rac_register_activity(uuid,jsonb), private.rac_link_schedule(uuid,uuid[]), private.rac_schedule_links(uuid),
  private.rac_assign(uuid[],uuid), private.rac_responsibles(uuid[],text[]),
  private.rac_failures_list(), private.rac_failures_retry(uuid[]),
  private.rac_test_configure(uuid,uuid), private.rac_test_seed(), private.rac_test_cleanup(), private.rac_test_records_list(),
  private.rac_filial_scope(), public.get_rac_filial_scope()
  TO authenticated;
