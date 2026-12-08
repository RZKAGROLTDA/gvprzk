-- Execução atômica: qualquer validação que falhe reverte toda a migração.
CREATE TEMP TABLE _mgr_before(user_id text, kept jsonb) ON COMMIT DROP;
DO $pre$ BEGIN
 PERFORM set_config('request.jwt.claim.sub','b6543a7f-3b83-42dc-aa69-930dcb56b21d',true), set_config('request.jwt.claims','{"sub":"b6543a7f-3b83-42dc-aa69-930dcb56b21d","role":"authenticated"}',true);
 INSERT INTO _mgr_before SELECT x->>'user_id', x - ARRAY['visitas_realizado','ligacoes_realizado','visitas_hoje','ligacoes_hoje','visitas_semana','ligacoes_semana','visitas_pendencia_semana','ligacoes_pendencia_semana','meta_atingida','training_progress']
 FROM jsonb_array_elements(private.get_my_day_team_summary(NULL,NULL,NULL)->'rows') x;
END $pre$;

DO $patch$
DECLARE d text; n int;
BEGIN
 d:=pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure);
 n:=(length(d)-length(replace(d,'count(*) FILTER(WHERE t.task_type IN(','')))/length('count(*) FILTER(WHERE t.task_type IN(');
 IF n<>5 THEN RAISE EXCEPTION 'equipe: esperado 5 contagens, encontrado %',n; END IF;
 EXECUTE replace(d,'count(*) FILTER(WHERE t.task_type IN(','count(*) FILTER(WHERE COALESCE(t.status,''pending'') IN(''closed'',''completed'') AND t.task_type IN(');
 d:=pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure);
 n:=(length(d)-length(replace(d,'AND t.task_type IN (','')))/length('AND t.task_type IN (');
 IF n<>6 THEN RAISE EXCEPTION 'individual: esperado 6 contagens, encontrado %',n; END IF;
 EXECUTE replace(d,'AND t.task_type IN (','AND COALESCE(t.status,''pending'') IN(''closed'',''completed'') AND t.task_type IN (');
END $patch$;
-- Critério aprovado: realizadas = status closed/completed (pendentes excluídas) em todas as contagens comerciais do Meu Dia.
-- Sem alterações em metas, registros, permissões existentes ou treinamentos.
CREATE OR REPLACE FUNCTION private.my_day_commercial_period_goal(p_function text,p_role text,p_activity public.goal_activity_type,p_start date,p_end date,p_period text)
RETURNS numeric LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN NOT g.applicable OR g.target_value IS NULL THEN NULL
   WHEN g.period_type='weekly' AND p_period<>'current_month' THEN g.target_value
   WHEN g.period_type='weekly' THEN g.target_value*(
     SELECT COALESCE(sum(part.days::numeric/full_week.days),0)
     FROM (SELECT DISTINCT date_trunc('week',d)::date AS week_start FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) w
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(w.week_start::timestamp,(w.week_start+6)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) full_week
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(GREATEST(w.week_start,p_start)::timestamp,
       LEAST(w.week_start+6,(date_trunc('month',p_start)+interval '1 month - 1 day')::date)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) part)
   ELSE g.target_value*(SELECT count(*) FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
     WHERE NOT g.weekdays_only OR extract(isodow FROM d)<=5) END
 FROM private.my_day_activity_goal(p_function,p_activity,p_role) g;
$$;
REVOKE ALL ON FUNCTION private.my_day_commercial_period_goal(text,text,public.goal_activity_type,date,date,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_week date:=date_trunc('week',v_today)::date;
 v_base jsonb; v_members jsonb; v_periods jsonb;
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_period IS NULL OR p_period NOT IN ('current_week','previous_week','current_month') OR p_team IS NULL THEN
   RAISE EXCEPTION 'Período inválido' USING ERRCODE='22023';
 END IF;
 IF p_team THEN
   -- Reutiliza exatamente o resumo autorizado, sem novas consultas de treinamento.
   v_base:=private.get_my_day_team_summary(NULL,NULL,NULL);
   v_members:=v_base->'rows';
 ELSE
   v_base:=public.get_my_day_summary();
   v_members:=jsonb_build_array(jsonb_build_object('user_id',v_base->'user'->>'user_id','role',v_base->'user'->>'role'));
 END IF;
 WITH periods AS MATERIALIZED (
   SELECT period,start_date,end_date FROM (VALUES
     ('current_week',v_week,v_today),('previous_week',v_week-7,v_week-1),('current_month',date_trunc('month',v_today)::date,v_today)) p(period,start_date,end_date)
 ), members AS MATERIALIZED (
   SELECT DISTINCT (m->>'user_id')::uuid AS user_id,m->>'role' AS role FROM jsonb_array_elements(v_members) m
 ), ids AS (
   SELECT user_id AS member_id,user_id AS raw_id FROM members
   UNION SELECT m.user_id,l.alias_user_id FROM members m JOIN public.user_account_links l ON l.primary_user_id=m.user_id
 ), activity AS MATERIALIZED (
   -- Uma varredura para todos os colaboradores e períodos. IDs vinculados únicos.
   SELECT i.member_id,t.id,t.start_date,t.task_type FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id
   WHERE t.start_date>=LEAST(v_week-7,date_trunc('month',v_today)::date) AND t.start_date<=v_today
     AND t.task_type IN('visita','technical_visit','ligacao','prospection')
     AND COALESCE(t.status,'pending') IN('closed','completed')
 ), counts AS (
   SELECT a.member_id,p.period,
     count(*) FILTER(WHERE a.task_type IN('visita','technical_visit')) AS visits,
     count(*) FILTER(WHERE a.task_type IN('ligacao','prospection')) AS calls
   FROM activity a JOIN periods p ON a.start_date>=p.start_date AND a.start_date<=p.end_date GROUP BY a.member_id,p.period
 ), enriched AS MATERIALIZED (
   SELECT m.user_id,m.role,private.my_day_operational_function(m.user_id) AS operational_function FROM members m
 ), payload AS (
   SELECT p.period,p.start_date,p.end_date,
     COALESCE(jsonb_agg(jsonb_build_object('user_id',m.user_id,
       'visits',jsonb_build_object('realized',COALESCE(c.visits,0),'goal',private.my_day_commercial_period_goal(m.operational_function,m.role,'visita',p.start_date,p.end_date,p.period)),
       'calls',jsonb_build_object('realized',COALESCE(c.calls,0),'goal',private.my_day_commercial_period_goal(m.operational_function,m.role,'ligacao',p.start_date,p.end_date,p.period))) ORDER BY m.user_id)
       FILTER(WHERE m.user_id IS NOT NULL),'[]'::jsonb) AS rows
   FROM periods p LEFT JOIN enriched m ON true LEFT JOIN counts c ON c.member_id=m.user_id AND c.period=p.period GROUP BY p.period,p.start_date,p.end_date
 )
 SELECT jsonb_object_agg(period,jsonb_build_object('commercial_rows',rows,'commercial_window',jsonb_build_object('start',start_date,'end',end_date,
   'elapsed_weekdays',(SELECT count(*) FROM generate_series(start_date::timestamp,end_date::timestamp,interval '1 day') d WHERE extract(isodow FROM d)<=5)))) INTO v_periods FROM payload;
 RETURN v_base || (v_periods->p_period) || jsonb_build_object('commercial_periods',v_periods);
END;
$$;
REVOKE ALL ON FUNCTION private.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$ SELECT private.get_my_day_commercial_panel(p_period,p_team); $$;
REVOKE ALL ON FUNCTION public.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;

DO $check$
DECLARE mgr uuid:='b6543a7f-3b83-42dc-aa69-930dcb56b21d'; u uuid; fn text; per text; team jsonb; tpanel jsonb; ipanel jsonb; r jsonb; tr jsonb; ir jsonb;
 t0 timestamptz; ms numeric; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; v_s date; v_e date; dv int; dc int; n int:=0; fns text[]:='{}';
BEGIN
 PERFORM set_config('request.jwt.claim.sub',mgr::text,true), set_config('request.jwt.claims',json_build_object('sub',mgr,'role','authenticated')::text,true);
 team:=private.get_my_day_team_summary(NULL,NULL,NULL);
 -- 1) Pendências, atrasos, agendamentos, metas e treinamentos idênticos ao estado anterior
 IF (SELECT count(*) FROM _mgr_before)<>jsonb_array_length(team->'rows') THEN RAISE EXCEPTION 'Quantidade de colaboradores mudou'; END IF;
 IF EXISTS(SELECT 1 FROM _mgr_before b LEFT JOIN jsonb_array_elements(team->'rows') x ON x->>'user_id'=b.user_id
   WHERE x IS NULL OR b.kept IS DISTINCT FROM (x - ARRAY['visitas_realizado','ligacoes_realizado','visitas_hoje','ligacoes_hoje','visitas_semana','ligacoes_semana','visitas_pendencia_semana','ligacoes_pendencia_semana','meta_atingida','training_progress'])) THEN
   RAISE EXCEPTION 'Pendências, metas ou treinamentos foram alterados'; END IF;
 t0:=clock_timestamp(); tpanel:=private.get_my_day_commercial_panel('current_week',true); ms:=extract(epoch FROM clock_timestamp()-t0)*1000;
 IF ms>3000 THEN RAISE EXCEPTION 'Painel lento: % ms',ms; END IF;
 -- 2) Minha equipe: realizadas de cada colaborador, visitas e ligações, nos três períodos, iguais à recontagem só de concluídas
 FOR tr IN SELECT x FROM jsonb_array_elements(team->'rows') x LOOP
  u:=(tr->>'user_id')::uuid;
  FOREACH per IN ARRAY ARRAY['current_week','previous_week','current_month'] LOOP
   v_s:=(tpanel->'commercial_periods'->per->'commercial_window'->>'start')::date; v_e:=(tpanel->'commercial_periods'->per->'commercial_window'->>'end')::date;
   SELECT count(*) FILTER(WHERE t.task_type IN('visita','technical_visit')),count(*) FILTER(WHERE t.task_type IN('ligacao','prospection')) INTO dv,dc
   FROM public.tasks t WHERE t.created_by IN (SELECT u UNION SELECT alias_user_id FROM public.user_account_links WHERE primary_user_id=u)
     AND t.start_date BETWEEN v_s AND v_e AND COALESCE(t.status,'pending') IN('closed','completed');
   SELECT x INTO r FROM jsonb_array_elements(tpanel->'commercial_periods'->per->'commercial_rows') x WHERE x->>'user_id'=u::text;
   IF r IS NULL OR (r->'visits'->>'realized')::int<>dv OR (r->'calls'->>'realized')::int<>dc THEN RAISE EXCEPTION 'Divergência % em %',u,per; END IF;
  END LOOP;
  -- Minha equipe (indicador existente) = painel na semana quando a janela não cruza o mês
  IF (team->'week_window'->>'start')::date=(team->>'week_start')::date THEN
   SELECT x INTO r FROM jsonb_array_elements(tpanel->'commercial_periods'->'current_week'->'commercial_rows') x WHERE x->>'user_id'=u::text;
   IF (r->'calls'->>'realized')::int<>(tr->>'ligacoes_semana')::int THEN RAISE EXCEPTION 'Ligações divergentes %',u; END IF;
   IF tr->>'operational_role'='consultor' AND (r->'visits'->>'realized')::int<>(tr->>'visitas_semana')::int THEN RAISE EXCEPTION 'Visitas divergentes %',u; END IF;
  END IF;
  -- Metas não aplicáveis: CPA e Televendas sem meta de visitas
  IF tr->>'operational_role' IN('cpa','televendas') AND (r->'visits'->>'goal') IS NOT NULL THEN RAISE EXCEPTION 'Meta de visitas indevida %',u; END IF;
 END LOOP;
 -- 3) Minha visão de colaboradores reais de cada função = Minha equipe, três períodos
 FOR u,fn IN SELECT DISTINCT ON (x->>'operational_role') (x->>'user_id')::uuid, x->>'operational_role' FROM jsonb_array_elements(team->'rows') x
   WHERE x->>'operational_role' IN('rac','csa','cpa','consultor','televendas') ORDER BY x->>'operational_role',x->>'name' LOOP
  PERFORM set_config('request.jwt.claim.sub',u::text,true), set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
  ipanel:=private.get_my_day_commercial_panel('current_week',false);
  FOREACH per IN ARRAY ARRAY['current_week','previous_week','current_month'] LOOP
   ir:=ipanel->'commercial_periods'->per->'commercial_rows'->0;
   SELECT x INTO r FROM jsonb_array_elements(tpanel->'commercial_periods'->per->'commercial_rows') x WHERE x->>'user_id'=u::text;
   IF ir->>'user_id'<>u::text OR ir->'visits' IS DISTINCT FROM r->'visits' OR ir->'calls' IS DISTINCT FROM r->'calls' THEN
     RAISE EXCEPTION 'Minha visão difere de Minha equipe: % (%) em %',u,fn,per; END IF;
  END LOOP;
  fns:=fns||fn; n:=n+1;
 END LOOP;
 IF NOT (fns @> ARRAY['cpa','televendas']) THEN RAISE EXCEPTION 'Faltou CPA ou Televendas na validação: %',fns; END IF;
 RAISE NOTICE 'OK: % colaboradores, funções %, painel % ms',jsonb_array_length(team->'rows'),fns,round(ms);
END $check$;
