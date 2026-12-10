DO $V$
DECLARE v_calls text[] := ARRAY[$c$public.get_activity_metrics_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL)$c$,$c$public.get_clients_overview_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,1000,0)$c$,$c$public.get_consolidated_sales_counts('2026-01-01'::date::timestamptz,'2026-12-31'::date::timestamptz,NULL,NULL,NULL,NULL)$c$,$c$public.get_funnel_metrics_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL)$c$,$c$public.get_management_client_details('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL,NULL)$c$,$c$public.get_management_product_analysis('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL)$c$,$c$public.get_management_seller_summary('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL,NULL)$c$,$c$public.get_management_activity_export('visitas','2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1000)$c$,$c$public.get_performance_by_filial('2026-01-01'::date,'2026-12-31'::date)$c$,$c$public.get_performance_by_filial_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL)$c$,$c$public.get_performance_by_seller('2026-01-01'::date,'2026-12-31'::date)$c$,$c$public.get_performance_by_seller_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL)$c$,$c$public.get_reports_dataset_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,1000,0,NULL,NULL)$c$,$c$public.get_sales_funnel_counts()$c$,$c$public.get_service_opportunities_summary('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL,NULL,NULL)$c$,$c$public.get_service_opportunities_details('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1000,0,NULL)$c$,$c$public.get_tasks_metrics_v2('2026-01-01'::date,'2026-12-31'::date,NULL,NULL)$c$,$c$public.get_weekly_followups_agenda('2026-01-01'::date,'2026-12-31'::date,NULL,NULL,NULL,NULL)$c$,$c$private.get_report_unique_clients('2026-01-01'::date,'2026-12-31'::date,NULL,NULL)$c$,$c$public.my_day_summary_build('7c4cb176-3730-41de-b1e7-58bdb92da9e9'::uuid,'admin')$c$,$c$public.my_day_details_build('7c4cb176-3730-41de-b1e7-58bdb92da9e9'::uuid,'atividades',NULL,100,0)$c$,$c$private.get_my_day_team_summary(NULL,NULL,NULL)$c$,$c$private.get_my_day_commercial_panel('month',true)$c$,$c$private.get_my_day_commercial_panel('week',false)$c$,$c$public.get_supervisor_filial_tasks()$c$]; c text; v_fake uuid := gen_random_uuid(); v_fil uuid; v_t1 uuid; v_t2 uuid; n_diff1 int; n_diff2 int; n_diff3 int; n_err int; rep text;
BEGIN
  CREATE TABLE IF NOT EXISTS public.rac_settings (id boolean PRIMARY KEY DEFAULT true, activated_at timestamptz DEFAULT now(), historical_loaded_at timestamptz, test_user_id uuid, test_filial_id uuid);
  INSERT INTO public.rac_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
  CREATE TABLE IF NOT EXISTS public.rac_test_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_type text NOT NULL, record_id uuid NOT NULL, created_at timestamptz DEFAULT now(), UNIQUE(record_type, record_id));
  CREATE TEMP TABLE h (fn text, phase int, hash text) ON COMMIT DROP;
  EXECUTE $f$CREATE FUNCTION pg_temp.hh(p text) RETURNS text LANGUAGE plpgsql AS $b$
    DECLARE r text; BEGIN
      EXECUTE format('SELECT md5(COALESCE(string_agg(x::text, ''|'' ORDER BY x::text),'''')) || '':'' || count(*) FROM %s x', p) INTO r;
      RETURN r; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:'||SQLSTATE||':'||left(SQLERRM,80); END $b$$f$;
  PERFORM set_config('request.jwt.claim.sub', '7c4cb176-3730-41de-b1e7-58bdb92da9e9'::uuid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub','7c4cb176-3730-41de-b1e7-58bdb92da9e9'::uuid::text,'role','authenticated')::text, true);
  FOREACH c IN ARRAY v_calls LOOP INSERT INTO h VALUES (c, 0, pg_temp.hh(c)); END LOOP;
  -- dados de teste (fase "durante")
  INSERT INTO public.filiais (nome) VALUES ('TESTE PIPELINE RAC') RETURNING id INTO v_fil;
  UPDATE public.rac_settings SET test_user_id = v_fake, test_filial_id = v_fil;
  INSERT INTO public.tasks (name, responsible, client, clientcode, property, start_date, end_date, start_time, end_time, priority, status, task_type, filial, created_by, sales_value)
  VALUES ('TESTE PIPELINE RAC visita','TESTE PIPELINE RAC','TESTE PIPELINE RAC','999999','TESTE','2026-11-10','2026-11-10','09:00','10:00','medium','closed','visita','TESTE PIPELINE RAC', v_fake, 1000) RETURNING id INTO v_t1;
  INSERT INTO public.tasks (name, responsible, client, clientcode, property, start_date, end_date, start_time, end_time, priority, status, task_type, filial, created_by)
  VALUES ('TESTE PIPELINE RAC ligacao','TESTE PIPELINE RAC','TESTE PIPELINE RAC','999999','TESTE','2026-11-11','2026-11-11','09:00','10:00','medium','closed','ligacao','TESTE PIPELINE RAC', v_fake) RETURNING id INTO v_t2;
  INSERT INTO public.rac_test_records (record_type, record_id) VALUES ('task', v_t1), ('task', v_t2), ('filial', v_fil);
  FOREACH c IN ARRAY v_calls LOOP INSERT INTO h VALUES (c, 1, pg_temp.hh(c)); END LOOP;
  -- isolamento
  EXECUTE $ISO$-- ===== Isolamento dos registros de teste nos indicadores (SECURITY DEFINER) =====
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
$ISO$;
  FOREACH c IN ARRAY v_calls LOOP INSERT INTO h VALUES (c, 2, pg_temp.hh(c)); END LOOP;
  -- depois da limpeza
  DELETE FROM public.task_followups WHERE task_id IN (v_t1, v_t2);
  DELETE FROM public.tasks WHERE id IN (v_t1, v_t2);
  DELETE FROM public.rac_test_records; UPDATE public.rac_settings SET test_user_id = NULL, test_filial_id = NULL;
  DELETE FROM public.filiais WHERE id = v_fil;
  FOREACH c IN ARRAY v_calls LOOP INSERT INTO h VALUES (c, 3, pg_temp.hh(c)); END LOOP;
  SELECT count(*) FILTER (WHERE a.hash <> b.hash) INTO n_diff1 FROM h a JOIN h b ON a.fn=b.fn AND a.phase=0 AND b.phase=1;
  SELECT count(*) FILTER (WHERE a.hash <> b.hash) INTO n_diff2 FROM h a JOIN h b ON a.fn=b.fn AND a.phase=0 AND b.phase=2;
  SELECT count(*) FILTER (WHERE a.hash <> b.hash) INTO n_diff3 FROM h a JOIN h b ON a.fn=b.fn AND a.phase=0 AND b.phase=3;
  SELECT count(*) INTO n_err FROM h WHERE phase=0 AND hash LIKE 'ERR:%';
  SELECT string_agg(split_part(split_part(a.fn,'(',1),'.',2) || ' [antes ' || split_part(a.hash,':',2) || CASE WHEN a.hash LIKE 'ERR:%' THEN ' ERRO '||split_part(a.hash,':',2)||' '||split_part(a.hash,':',3) ELSE '' END
         || '] sem_iso=' || (a.hash = b.hash) || ' com_iso=' || (a.hash = c2.hash) || ' depois=' || (a.hash = d.hash), E'\n' ORDER BY a.fn)
    INTO rep FROM h a JOIN h b ON b.fn=a.fn AND b.phase=1 JOIN h c2 ON c2.fn=a.fn AND c2.phase=2 JOIN h d ON d.fn=a.fn AND d.phase=3 WHERE a.phase=0;
  RAISE EXCEPTION 'RAC_ISOLAMENTO_RESULTADO alterados_sem_isolamento=% alterados_com_isolamento=% alterados_depois=% erros_base=%%%', n_diff1, n_diff2, n_diff3, n_err, E'\n', rep;
END $V$;