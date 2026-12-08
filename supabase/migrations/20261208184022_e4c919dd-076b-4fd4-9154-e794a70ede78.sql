CREATE POLICY "No direct access" ON public.notification_settings FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY "No direct access" ON public.notifications FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY "No direct access" ON public.notification_dispatch_log FOR ALL TO authenticated USING (false) WITH CHECK (false);
ALTER FUNCTION private.notification_needs_attention(jsonb,jsonb) SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION private.notification_settings_validate() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE k text; a text; x text;
BEGIN
  IF NEW.email_enabled THEN RAISE EXCEPTION 'Disparos de e-mail aguardam configuração e autorização do Resend'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN RAISE EXCEPTION 'Fuso horário inválido'; END IF;
  IF NEW.schedules IS NULL OR NEW.criteria IS NULL OR NEW.recipients IS NULL THEN RAISE EXCEPTION 'Configuração incompleta'; END IF;
  FOREACH k IN ARRAY ARRAY['weekly_plan','followup_alert','weekly_summary'] LOOP
    IF jsonb_typeof(NEW.schedules->k) IS DISTINCT FROM 'object' OR
       (NEW.schedules#>>ARRAY[k,'enabled']) IS NULL OR
       COALESCE((NEW.schedules#>>ARRAY[k,'dow'])::int,0) NOT BETWEEN 1 AND 7 OR
       COALESCE(NEW.schedules#>>ARRAY[k,'time'],'') !~ '^([01]\d|2[0-3]):[0-5]\d$' THEN RAISE EXCEPTION 'Agenda inválida'; END IF;
  END LOOP;
  IF COALESCE(NEW.criteria->>'mode','') NOT IN ('performance','pending','both') OR
     COALESCE((NEW.criteria->>'performance_below')::numeric,-1) NOT BETWEEN 0 AND 100 OR
     COALESCE((NEW.criteria->>'pending_min')::int,0) < 1 THEN RAISE EXCEPTION 'Critérios inválidos'; END IF;
  FOREACH a IN ARRAY ARRAY['divisionals','divisional_filial_ids','filial_ids','functions','user_ids'] LOOP
    IF jsonb_typeof(NEW.recipients->a) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Filtro inválido: %', a; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.recipients->a) i WHERE jsonb_typeof(i) <> 'string') THEN RAISE EXCEPTION 'Filtro inválido'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(NEW.recipients->'functions') f WHERE f NOT IN ('televendas','consultor','consultor_tecnico','rac','cpa','csa','cep','supervisor','gerente','outra')) THEN RAISE EXCEPTION 'Função operacional inválida'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(NEW.recipients->'divisionals') f WHERE f NOT IN ('MT','GO','PA','C&F')) THEN RAISE EXCEPTION 'Divisional inválida'; END IF;
  FOREACH a IN ARRAY ARRAY['filial_ids','divisional_filial_ids'] LOOP
    FOR x IN SELECT jsonb_array_elements_text(NEW.recipients->a) LOOP
      IF NOT EXISTS (SELECT 1 FROM public.filiais f WHERE f.id=x::uuid) THEN RAISE EXCEPTION 'Filial inválida'; END IF;
    END LOOP;
  END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(NEW.recipients->'user_ids') LOOP
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=x::uuid) THEN RAISE EXCEPTION 'Colaborador inválido'; END IF;
  END LOOP;
  IF NEW.sender_email IS NOT NULL AND NEW.sender_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'E-mail do remetente inválido'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_notification_settings BEFORE UPDATE ON public.notification_settings FOR EACH ROW EXECUTE FUNCTION private.notification_settings_validate();
REVOKE ALL ON FUNCTION private.notification_settings_validate() FROM public,anon,authenticated;

-- Os dois filtros de filial/divisional combinam por interseção, não por união.
CREATE OR REPLACE FUNCTION private.notification_recipient_matches(p_user uuid, r jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH f AS (
    SELECT p.filial_id AS id FROM public.profiles p WHERE p.user_id = p_user AND p.filial_id IS NOT NULL
    UNION SELECT uf.filial_id FROM public.user_filiais uf WHERE uf.user_id = p_user AND uf.active
  )
  SELECT p_user IS NOT NULL AND r IS NOT NULL
     AND (jsonb_array_length(COALESCE(r->'user_ids','[]')) = 0 OR (r->'user_ids') ? p_user::text)
     AND (jsonb_array_length(COALESCE(r->'filial_ids','[]')) = 0 OR EXISTS (SELECT 1 FROM f WHERE (r->'filial_ids') ? f.id::text))
     AND (jsonb_array_length(COALESCE(r->'divisionals','[]')) = 0 OR EXISTS (SELECT 1 FROM f WHERE (r->'divisional_filial_ids') ? f.id::text))
     AND (jsonb_array_length(COALESCE(r->'functions','[]')) = 0 OR (r->'functions') ? private.my_day_operational_function(p_user));
$$;

-- Acrescenta metas completas de planejamento sem mudar as metas/contagens do Meu Dia.
DO $patch$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('private.notification_payload(uuid,text)'::regprocedure) INTO d;
  d := replace(d, 'IF p_user IS NULL OR p_kind NOT IN', 'IF p_user IS NULL OR p_kind IS NULL OR p_kind NOT IN');
  d := replace(d, 'RETURN jsonb_build_object(''kind'', p_kind', 'RETURN jsonb_build_object(''planning'', CASE WHEN p_kind = ''weekly_plan'' THEN (
    SELECT jsonb_build_object(''visits'', sum(private.my_day_commercial_period_goal(private.my_day_operational_function(q.user_id), q.role::text, ''visita'', date_trunc(''week'',now() AT TIME ZONE ''America/Sao_Paulo'')::date, date_trunc(''week'',now() AT TIME ZONE ''America/Sao_Paulo'')::date+6, ''current_week'')),
                             ''calls'', sum(private.my_day_commercial_period_goal(private.my_day_operational_function(q.user_id), q.role::text, ''ligacao'', date_trunc(''week'',now() AT TIME ZONE ''America/Sao_Paulo'')::date, date_trunc(''week'',now() AT TIME ZONE ''America/Sao_Paulo'')::date+6, ''current_week'')))
    FROM public.profiles q WHERE (NOT v_team AND q.user_id=p_user) OR (v_team AND q.user_id IN (SELECT (x->>''user_id'')::uuid FROM jsonb_array_elements(v_panel->''rows'') x))
  ) ELSE NULL END, ''kind'', p_kind');
  EXECUTE d;
  SELECT pg_get_functiondef('private.notifications_run(text,uuid,boolean)'::regprocedure) INTO d;
  d := replace(d, 'IF p_kind NOT IN', 'IF p_kind IS NULL OR p_kind NOT IN');
  EXECUTE d;
END $patch$;

-- SECURITY INVOKER no público; a verificação ativa/aprovada permanece dentro da função privada.
DO $move$
DECLARE x record; d text; names text;
BEGIN
  FOR x IN SELECT p.oid, p.proname, pg_get_function_arguments(p.oid) args, pg_get_function_result(p.oid) result,
    pg_get_function_identity_arguments(p.oid) identity_args, p.proargnames
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
     AND p.proname IN ('get_report_unique_clients','notifications_list','notifications_unread_count','notifications_mark_read',
      'notification_settings_get','notification_settings_save','notification_dispatch_history','notification_users_without_email',
      'notification_preview','notification_send_test','notification_recipients_preview')
  LOOP
    SELECT pg_get_functiondef(x.oid) INTO d;
    d := replace(d, 'FUNCTION public.'||x.proname, 'FUNCTION private.'||x.proname);
    EXECUTE d;
    SELECT string_agg(a, ',') INTO names FROM unnest(x.proargnames) WITH ORDINALITY z(a,i)
      WHERE i <= (SELECT pronargs FROM pg_proc WHERE oid=x.oid);
    EXECUTE format('CREATE OR REPLACE FUNCTION public.%I(%s) RETURNS %s LANGUAGE sql %s SECURITY INVOKER SET search_path=public,pg_temp AS %L',
      x.proname,x.args,x.result,CASE WHEN x.proname IN ('notification_settings_save','notification_preview','notification_send_test','notifications_mark_read') THEN 'VOLATILE' ELSE 'STABLE' END,
      'SELECT * FROM private.'||x.proname||'('||COALESCE(names,'')||')');
    EXECUTE format('REVOKE ALL ON FUNCTION private.%I(%s) FROM public,anon',x.proname,x.identity_args);
    EXECUTE format('GRANT EXECUTE ON FUNCTION private.%I(%s) TO authenticated',x.proname,x.identity_args);
  END LOOP;
END $move$;

-- Testes sem escrever dados nem gerar notificações.
DO $test$
DECLARE a uuid; bad uuid; p jsonb; r jsonb; k text; c integer;
BEGIN
  SELECT user_id INTO a FROM public.profiles WHERE user_id='b6543a7f-3b83-42dc-aa69-930dcb56b21d' AND approval_status='approved' AND employment_status='active';
  IF a IS NULL THEN RAISE EXCEPTION 'Administrador real ausente'; END IF;
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  FOREACH k IN ARRAY ARRAY['weekly_plan','followup_alert','weekly_summary'] LOOP
    p := public.notification_preview(k, a);
    IF p->>'scope' <> 'team' OR jsonb_array_length(p#>'{panel,rows}') < 1 OR p->'unique_clients' IS NULL THEN RAISE EXCEPTION 'Prévia incompleta: %',k; END IF;
  END LOOP;
  IF p#>'{panel,commercial_periods,current_week,commercial_rows}' IS NULL THEN RAISE EXCEPTION 'Período sem percentuais'; END IF;
  p := jsonb_build_object('scope','individual','panel',jsonb_build_object('commercial_periods',jsonb_build_object('current_week',jsonb_build_object('commercial_rows',jsonb_build_array(jsonb_build_object('user_id','a','visits',jsonb_build_object('goal',NULL,'realized',0),'calls',jsonb_build_object('goal',20,'realized',10)))))));
  IF NOT private.notification_needs_attention(p,'{"mode":"performance","performance_below":70,"pending_min":1}') THEN RAISE EXCEPTION '50%% deveria alertar'; END IF;
  IF private.notification_needs_attention(p,'{"mode":"performance","performance_below":40,"pending_min":1}') THEN RAISE EXCEPTION '50%% não deveria alertar'; END IF;
  IF private.notification_needs_attention(p,'{"mode":"pending","performance_below":70,"pending_min":1}') THEN RAISE EXCEPTION 'Sem pendências'; END IF;
  BEGIN PERFORM public.notification_preview(NULL,NULL); RAISE EXCEPTION 'Falhou: tipo nulo aceito'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'Falhou:%' THEN RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub','',true);
  BEGIN PERFORM public.notifications_list(NULL); RAISE EXCEPTION 'Falhou: anônimo aceito'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.notification_settings_get(); RAISE EXCEPTION 'Falhou: anônimo admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT user_id INTO bad FROM public.profiles WHERE approval_status<>'approved' OR employment_status<>'active' LIMIT 1;
  IF bad IS NOT NULL THEN
    PERFORM set_config('request.jwt.claim.sub',bad::text,true);
    BEGIN PERFORM public.notifications_list(); RAISE EXCEPTION 'Falhou: inativo aceito'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM public.notification_settings_get(); RAISE EXCEPTION 'Falhou: inativo admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END IF;
  IF EXISTS (SELECT 1 FROM public.notification_settings WHERE email_enabled OR internal_enabled) THEN RAISE EXCEPTION 'Disparos ativados'; END IF;
END $test$;