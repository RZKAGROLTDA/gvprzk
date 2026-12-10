-- ===== Isolamento dos registros de teste nos indicadores (SECURITY DEFINER) =====
-- As funções de indicadores passam a pertencer ao papel interno gvps_metrics (sem login, sem BYPASSRLS).
-- Para esse papel, toda tabela é lida integralmente (policy USING true), exceto os registros de teste,
-- identificados por uma única regra central (private.rac_row_is_test_*). Corpo, filtros, metas e permissões
-- das funções não mudam. Sem teste configurado, o filtro é desligado por um teste único por consulta.
DO $r$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gvps_metrics') THEN
    CREATE ROLE gvps_metrics NOLOGIN NOINHERIT NOBYPASSRLS;
  END IF;
END $r$;
GRANT gvps_metrics TO postgres;
GRANT USAGE ON SCHEMA public, private, auth TO gvps_metrics;
GRANT CREATE ON SCHEMA public, private TO gvps_metrics;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO gvps_metrics;
GRANT SELECT ON ALL TABLES IN SCHEMA private TO gvps_metrics;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO gvps_metrics;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO gvps_metrics;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.role(), auth.jwt() TO gvps_metrics;

-- Regra central de teste
CREATE OR REPLACE FUNCTION private.rac_test_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT EXISTS (SELECT 1 FROM public.rac_settings WHERE test_user_id IS NOT NULL OR test_filial_id IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.rac_test_records) $$;
CREATE OR REPLACE FUNCTION private.rac_test_user() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT test_user_id FROM public.rac_settings LIMIT 1 $$;
CREATE OR REPLACE FUNCTION private.rac_test_filial() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE((SELECT test_filial_id FROM public.rac_settings LIMIT 1),
                  (SELECT id FROM public.filiais WHERE nome = 'TESTE PIPELINE RAC' LIMIT 1)) $$;
CREATE OR REPLACE FUNCTION private.rac_test_ids(p_type text) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(array_agg(record_id),'{}') FROM public.rac_test_records WHERE record_type = p_type $$;
CREATE OR REPLACE FUNCTION public.rac_is_test_code(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE(NULLIF(upper(regexp_replace(COALESCE(p,''),'[^A-Za-z0-9]','','g')),'') = '999999', false) $$;
CREATE OR REPLACE FUNCTION public.rac_is_test_filial_name(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT lower(btrim(COALESCE(p,''))) = 'teste pipeline rac' $$;
GRANT EXECUTE ON FUNCTION private.rac_test_active(), private.rac_test_user(), private.rac_test_filial(),
  private.rac_test_ids(text), public.rac_is_test_code(text), public.rac_is_test_filial_name(text) TO gvps_metrics;

-- Policies do papel de indicadores: leitura integral, exceto teste
DO $p$
DECLARE t record; v_using text;
BEGIN
  FOR t IN SELECT c.relnamespace::regnamespace::text sch, c.relname FROM pg_class c
            WHERE c.relkind IN ('r','p') AND c.relrowsecurity AND c.relnamespace::regnamespace::text IN ('public','private') LOOP
    v_using := CASE t.relname
      WHEN 'tasks' THEN $u$NOT (public.rac_is_test_code(clientcode) OR public.rac_is_test_filial_name(filial) OR public.rac_is_test_filial_name(filial_atendida)
            OR created_by = (SELECT private.rac_test_user()) OR id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'task_followups' THEN $u$NOT (public.rac_is_test_code(client_code) OR filial_id = (SELECT private.rac_test_filial())
            OR responsible_user_id = (SELECT private.rac_test_user()) OR created_by = (SELECT private.rac_test_user())
            OR task_id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'visit_schedules' THEN $u$NOT (public.rac_is_test_code(client_code) OR filial_id = (SELECT private.rac_test_filial())
            OR seller_id = (SELECT private.rac_test_user()) OR created_by = (SELECT private.rac_test_user())
            OR id = ANY((SELECT private.rac_test_ids('visit_schedule'))) OR realized_task_id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'opportunities' THEN $u$NOT (id = ANY((SELECT private.rac_test_ids('opportunity'))) OR task_id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'opportunity_items' THEN $u$NOT (opportunity_id = ANY((SELECT private.rac_test_ids('opportunity'))))$u$
      WHEN 'products' THEN $u$NOT (task_id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'task_equipment' THEN $u$NOT (task_id = ANY((SELECT private.rac_test_ids('task'))))$u$
      WHEN 'profiles' THEN $u$user_id IS DISTINCT FROM (SELECT private.rac_test_user())$u$
      WHEN 'user_roles' THEN $u$user_id IS DISTINCT FROM (SELECT private.rac_test_user())$u$
      WHEN 'user_filiais' THEN $u$user_id IS DISTINCT FROM (SELECT private.rac_test_user()) AND filial_id IS DISTINCT FROM (SELECT private.rac_test_filial())$u$
      WHEN 'user_account_links' THEN $u$alias_user_id IS DISTINCT FROM (SELECT private.rac_test_user()) AND primary_user_id IS DISTINCT FROM (SELECT private.rac_test_user())$u$
      WHEN 'filiais' THEN $u$id IS DISTINCT FROM (SELECT private.rac_test_filial()) AND NOT public.rac_is_test_filial_name(nome)$u$
      WHEN 'trainings' THEN $u$user_id IS DISTINCT FROM (SELECT private.rac_test_user())$u$
      ELSE 'true' END;
    IF v_using <> 'true' THEN v_using := '(SELECT NOT private.rac_test_active()) OR ' || v_using; END IF;
    EXECUTE format('DROP POLICY IF EXISTS gvps_metrics_read ON %I.%I', t.sch, t.relname);
    EXECUTE format('CREATE POLICY gvps_metrics_read ON %I.%I FOR SELECT TO gvps_metrics USING (%s)', t.sch, t.relname, v_using);
  END LOOP;
END $p$;

-- Funções de indicadores passam a ler como gvps_metrics (corpo inalterado)
DO $o$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE p.prosecdef AND (n.nspname, p.proname) IN (
              ('private','get_my_day_commercial_panel'),('private','get_my_day_team_summary'),('private','get_report_unique_clients'),
              ('public','get_activity_metrics_v2'),('public','get_clients_overview_v2'),('public','get_consolidated_sales_counts'),
              ('public','get_funnel_metrics_v2'),('public','get_management_activity_export'),('public','get_management_client_details'),
              ('public','get_management_product_analysis'),('public','get_management_seller_summary'),('public','get_my_day_activity_detail'),
              ('public','get_performance_by_filial'),('public','get_performance_by_filial_v2'),('public','get_performance_by_seller'),
              ('public','get_performance_by_seller_v2'),('public','get_reports_dataset_v2'),('public','get_sales_funnel_counts'),
              ('public','get_service_opportunities_details'),('public','get_service_opportunities_summary'),('public','get_tasks_metrics_v2'),
              ('public','get_weekly_followups_agenda'),('public','my_day_details_build'),('public','my_day_summary_build'),
              ('public','get_supervisor_filial_tasks')) LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO gvps_metrics', f.sig);
  END LOOP;
END $o$;
