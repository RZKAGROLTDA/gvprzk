BEGIN;
CREATE TEMP TABLE commercial_goals_validation(baseline jsonb,other_config text,before_ms numeric,other_individual jsonb) ON COMMIT DROP;
DO $before$
DECLARE caller uuid; baseline jsonb; others text; started timestamptz; times numeric[]:=ARRAY[]::numeric[]; elapsed numeric; i int; individual_goals jsonb;
BEGIN
 SELECT p.user_id INTO caller FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.user_id AND r.role='manager'
 WHERE p.approval_status='approved' AND p.employment_status='active' ORDER BY p.user_id LIMIT 1;
 IF caller IS NULL THEN RAISE EXCEPTION 'Não há gerente ativo para validar o escopo real'; END IF;
 PERFORM set_config('request.jwt.claim.sub',caller::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',caller,'role','authenticated')::text,true);
 FOR i IN 1..3 LOOP started:=clock_timestamp(); baseline:=private.get_my_day_team_summary(NULL,NULL,NULL); times:=array_append(times,extract(epoch FROM clock_timestamp()-started)*1000); END LOOP;
 SELECT value INTO elapsed FROM unnest(times) value ORDER BY value OFFSET 1 LIMIT 1;
 SELECT COALESCE(jsonb_object_agg(r->>'user_id',private.get_my_day_user_summary((r->>'user_id')::uuid,NULL)->'goals'),'{}'::jsonb) INTO individual_goals FROM jsonb_array_elements(baseline->'rows') r WHERE r->>'operational_role' NOT IN('televendas','rac','csa','cpa','consultor');
 SELECT md5(COALESCE(jsonb_agg(to_jsonb(g)-'operational_function'-'applicable' ORDER BY g.id)::text,'')) INTO others FROM public.activity_goal_settings g
 WHERE g.role IS NOT NULL;
 INSERT INTO commercial_goals_validation VALUES(baseline,others,elapsed,individual_goals);
END
$before$;
-- Reutiliza a configuração existente. Somente Televendas não possui enum de cargo.
ALTER TABLE public.activity_goal_settings ALTER COLUMN role DROP NOT NULL;
ALTER TABLE public.activity_goal_settings ADD COLUMN IF NOT EXISTS operational_function text;
ALTER TABLE public.activity_goal_settings ADD COLUMN IF NOT EXISTS applicable boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS activity_goal_operational_unique ON public.activity_goal_settings(operational_function,activity_type) WHERE operational_function IS NOT NULL;
INSERT INTO public.activity_goal_settings(role,operational_function,activity_type,target_value,period_type,weekdays_only,active,applicable)
VALUES (NULL,'televendas','visita',0,'daily',true,true,false),(NULL,'televendas','ligacao',20,'daily',true,true,true),
(NULL,'rac','visita',3,'daily',true,true,true),(NULL,'rac','ligacao',3,'daily',true,true,true),
(NULL,'csa','visita',3,'daily',true,true,true),(NULL,'csa','ligacao',3,'daily',true,true,true),
(NULL,'consultor','visita',3,'weekly',false,true,true),(NULL,'consultor','ligacao',3,'daily',true,true,true),
(NULL,'cpa','visita',0,'daily',true,true,false),(NULL,'cpa','ligacao',5,'daily',true,true,true)
ON CONFLICT(operational_function,activity_type) WHERE operational_function IS NOT NULL DO UPDATE SET target_value=excluded.target_value,period_type=excluded.period_type,weekdays_only=excluded.weekdays_only,active=excluded.active,applicable=excluded.applicable,updated_at=now();
-- Uma fonte de configuração para visão individual e equipe; não contém valores de metas.
CREATE OR REPLACE FUNCTION private.my_day_activity_goal(p_function text,p_activity public.goal_activity_type,p_legacy_role text DEFAULT NULL)
RETURNS TABLE(target_value integer,period_type public.goal_period_type,weekdays_only boolean,applicable boolean)
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN g.applicable THEN g.target_value ELSE NULL END,g.period_type,g.weekdays_only,g.applicable
 FROM public.activity_goal_settings g
 WHERE g.active AND g.activity_type=p_activity AND (
   g.operational_function=p_function OR (g.operational_function IS NULL AND g.role::text=COALESCE(p_legacy_role,CASE p_function
     WHEN 'consultor' THEN 'consultant' WHEN 'consultor_tecnico' THEN 'technical_consultant'
     WHEN 'gerente' THEN 'manager' WHEN 'outra' THEN NULL ELSE p_function END)))
 ORDER BY g.operational_function NULLS LAST LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.my_day_activity_goal(text,public.goal_activity_type,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.my_day_activity_goal(text,public.goal_activity_type,text) TO service_role;
DO $patch$
DECLARE original text; updated text;
BEGIN
 SELECT pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure) INTO original;
 updated:=original;
 updated:=replace(updated,'  v_sched      jsonb;','  v_raw_ids uuid[];\n  v_operational_function text;\n  v_sched      jsonb;');
 updated:=replace(updated,'BEGIN','BEGIN\n  v_operational_function := private.my_day_operational_function(p_user_id);\n  SELECT array_agg(raw_id) INTO v_raw_ids FROM (SELECT p_user_id AS raw_id UNION SELECT alias_user_id FROM public.user_account_links WHERE primary_user_id=p_user_id AND v_operational_function IN(''televendas'',''rac'',''csa'',''cpa'',''consultor'')) ids;');
 updated:=replace(updated,E'  SELECT target_value, period_type, weekdays_only INTO g_vis\n  FROM public.activity_goal_settings\n  WHERE active AND activity_type = ''visita'' AND role::text = p_role;',E'  SELECT target_value, period_type, weekdays_only, applicable INTO g_vis FROM private.my_day_activity_goal(v_operational_function,''visita'',p_role);');
 updated:=replace(updated,E'  SELECT target_value, period_type, weekdays_only INTO g_lig\n  FROM public.activity_goal_settings\n  WHERE active AND activity_type = ''ligacao'' AND role::text = p_role;',E'  SELECT target_value, period_type, weekdays_only, applicable INTO g_lig FROM private.my_day_activity_goal(v_operational_function,''ligacao'',p_role);');
 -- Somente contagens de metas, não modifica blocos de próximas ações.
 updated:=replace(split_part(updated,'  WITH s AS (',1),'WHERE t.created_by = p_user_id','WHERE t.created_by = ANY(v_raw_ids)') || '  WITH s AS (' || split_part(updated,'  WITH s AS (',2);
 updated:=replace(updated,'AND t.start_date >= v_win_start',E'AND t.start_date >= CASE WHEN v_operational_function=''consultor'' AND g_vis.period_type=''weekly'' AND t.task_type IN(''visita'',''technical_visit'') THEN v_week_start ELSE v_win_start END');
 updated:=replace(updated,'WHEN g_vis.weekdays_only AND v_is_weekend THEN 0','WHEN (g_vis.period_type=''daily'' OR v_operational_function<>''consultor'') AND g_vis.weekdays_only AND v_is_weekend THEN 0');
 updated:=replace(updated,E'    WHEN g_vis.period_type = ''weekly'' THEN\n',E'    WHEN g_vis.period_type = ''weekly'' AND v_operational_function=''consultor'' THEN g_vis.target_value\n    WHEN g_vis.period_type = ''weekly'' THEN\n');
 updated:=replace(updated,'''meta'', v_vis_target,','''nao_se_aplica'', NOT COALESCE(g_vis.applicable,true), ''meta'', v_vis_target,');
 updated:=replace(updated,'''meta'', v_lig_target,','''nao_se_aplica'', NOT COALESCE(g_lig.applicable,true), ''meta'', v_lig_target,');
 updated:=replace(updated,'''sem_meta_hoje'', COALESCE(g_vis.weekdays_only AND v_is_weekend, false)','''sem_meta_hoje'', COALESCE((g_vis.period_type=''daily'' OR v_operational_function<>''consultor'') AND g_vis.weekdays_only AND v_is_weekend, false)');
 updated:=replace(updated,'\n',E'\n');
 IF updated=original OR updated LIKE '%role::text = p_role%' OR updated NOT LIKE '%INTO g_vis FROM private.my_day_activity_goal%' THEN RAISE EXCEPTION 'Contrato do resumo individual mudou'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure) INTO original;
 updated:=original;
 updated:=replace(updated,'LEFT JOIN public.activity_goal_settings gv ON gv.active AND gv.activity_type=''visita'' AND gv.role::text=f.role LEFT JOIN public.activity_goal_settings gl ON gl.active AND gl.activity_type=''ligacao'' AND gl.role::text=f.role',
 'LEFT JOIN LATERAL private.my_day_activity_goal(f.operational_role,''visita'',f.role) gv ON true LEFT JOIN LATERAL private.my_day_activity_goal(f.operational_role,''ligacao'',f.role) gl ON true');
 updated:=replace(updated,'gv.target_value AS meta_visitas','NOT COALESCE(gv.applicable,true) AS visitas_nao_se_aplica,gv.target_value AS meta_visitas');
 updated:=replace(updated,'OR private.my_day_operational_function(p.user_id)=''televendas''','OR private.my_day_operational_function(p.user_id) IN(''televendas'',''rac'',''csa'',''cpa'',''consultor'')');
 updated:=replace(updated,'WHEN m.visitas_weekdays_only AND v_is_weekend THEN 0','WHEN (m.visitas_period=''daily'' OR m.operational_role<>''consultor'') AND m.visitas_weekdays_only AND v_is_weekend THEN 0');
 updated:=replace(updated,'WHEN m.visitas_period=''weekly'' THEN CASE WHEN','WHEN m.visitas_period=''weekly'' AND m.operational_role=''consultor'' THEN m.meta_visitas WHEN m.visitas_period=''weekly'' THEN CASE WHEN');
 updated:=replace(updated,'COALESCE(tc.vis_win,0) AS visitas_semana','CASE WHEN m.visitas_period=''weekly'' AND m.operational_role=''consultor'' THEN COALESCE(tc.vis_week,0) ELSE COALESCE(tc.vis_win,0) END AS visitas_semana');
 updated:=replace(updated,'''visitas_meta'',meta_visitas_hoje_base','''visitas_nao_se_aplica'',visitas_nao_se_aplica,''visitas_meta'',meta_visitas_hoje_base');
 IF updated=original OR updated LIKE '%gv.role::text=f.role%' OR updated NOT LIKE '%enriched AS MATERIALIZED%' THEN RAISE EXCEPTION 'Contrato do resumo otimizado mudou'; END IF;
 EXECUTE updated;
END
$patch$;
-- Validação somente leitura de colaboradores e atividades REAIS dentro da mesma transação.
-- Falha em qualquer comparação cancela toda a migração; não cria dados de exemplo.
DO $after$
DECLARE before_team jsonb; after_team jsonb; r jsonb; old_row jsonb; individual jsonb; others text; n integer:=0; started timestamptz; times numeric[]:=ARRAY[]::numeric[]; after_ms numeric; i int; expected_calls int; expected_visits int; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; weekend boolean; elapsed_wd int; total_wd int;
BEGIN
 SELECT baseline INTO before_team FROM commercial_goals_validation;
 FOR i IN 1..3 LOOP started:=clock_timestamp(); after_team:=private.get_my_day_team_summary(NULL,NULL,NULL); times:=array_append(times,extract(epoch FROM clock_timestamp()-started)*1000); END LOOP;
 SELECT value INTO after_ms FROM unnest(times) value ORDER BY value OFFSET 1 LIMIT 1;
 IF after_ms>GREATEST((SELECT before_ms*1.5 FROM commercial_goals_validation),(SELECT before_ms+300 FROM commercial_goals_validation)) THEN RAISE EXCEPTION 'Regressão de performance: % ms',after_ms; END IF;
 weekend:=extract(isodow FROM today)>=6;
 SELECT count(*) FILTER(WHERE extract(isodow FROM d)<=5) INTO elapsed_wd FROM generate_series(GREATEST(today-(extract(isodow FROM today)::int-1),date_trunc('month',today)::date)::timestamp,today::timestamp,interval '1 day') d;
 SELECT count(*) FILTER(WHERE extract(isodow FROM d)<=5) INTO total_wd FROM generate_series(GREATEST(today-(extract(isodow FROM today)::int-1),date_trunc('month',today)::date)::timestamp,LEAST(today-(extract(isodow FROM today)::int-1)+6,(date_trunc('month',today)+interval '1 month - 1 day')::date)::timestamp,interval '1 day') d;
 FOR old_row IN SELECT value FROM jsonb_array_elements(before_team->'rows') LOOP
   SELECT value INTO r FROM jsonb_array_elements(after_team->'rows') WHERE value->>'user_id'=old_row->>'user_id';
   IF r IS NULL THEN RAISE EXCEPTION 'Colaborador anterior desapareceu da equipe'; END IF;
   IF (r->'training_progress') IS DISTINCT FROM (old_row->'training_progress') OR
      (r->'retornos_atrasados') IS DISTINCT FROM (old_row->'retornos_atrasados') OR
      (r->'acoes_atrasadas') IS DISTINCT FROM (old_row->'acoes_atrasadas') OR
      (r->'visitas_atrasadas') IS DISTINCT FROM (old_row->'visitas_atrasadas') THEN
     RAISE EXCEPTION 'Blocos não comerciais foram alterados';
   END IF;
 END LOOP;
 FOR r IN SELECT value FROM jsonb_array_elements(after_team->'rows') LOOP
   individual:=private.get_my_day_user_summary((r->>'user_id')::uuid,NULL)->'goals';
   IF individual->'visitas'->'meta' IS DISTINCT FROM r->'visitas_meta' OR
      individual->'visitas'->'pendencia_semana' IS DISTINCT FROM r->'visitas_pendencia_semana' OR
      individual->'ligacoes'->'meta' IS DISTINCT FROM r->'ligacoes_meta' OR
      individual->'ligacoes'->'pendencia_semana' IS DISTINCT FROM r->'ligacoes_pendencia_semana' THEN
      RAISE EXCEPTION 'Metas individuais e da equipe divergentes';
   END IF;
   IF r->>'operational_role' IN('televendas','cpa') AND
     (r->>'visitas_meta' IS NOT NULL OR r->>'visitas_pendencia_semana' IS NOT NULL OR r->>'visitas_nao_se_aplica'<>'true') THEN
     RAISE EXCEPTION 'Visitas não aplicáveis geraram meta ou pendência';
   END IF;
   IF r->>'operational_role' IN('televendas','rac','csa','cpa','consultor') THEN
     expected_calls:=CASE r->>'operational_role' WHEN 'televendas' THEN 20 WHEN 'cpa' THEN 5 ELSE 3 END;
     expected_visits:=CASE WHEN r->>'operational_role' IN('televendas','cpa') THEN NULL ELSE 3 END;
     IF (r->>'ligacoes_meta_hoje')::int IS DISTINCT FROM (CASE WHEN weekend THEN 0 ELSE expected_calls END) OR
        (r->>'ligacoes_meta_semana')::int IS DISTINCT FROM expected_calls*elapsed_wd OR
        (r->>'visitas_meta')::int IS DISTINCT FROM (CASE WHEN expected_visits IS NULL THEN NULL WHEN weekend AND r->>'operational_role'<>'consultor' THEN 0 ELSE 3 END) OR
        (r->>'visitas_meta_semana_total')::int IS DISTINCT FROM (CASE WHEN expected_visits IS NULL THEN NULL WHEN r->>'operational_role'='consultor' THEN 3 ELSE 3*total_wd END) OR
        (r->>'visitas_meta_semana')::int IS DISTINCT FROM (CASE WHEN expected_visits IS NULL THEN NULL WHEN r->>'operational_role'='consultor' THEN 3 ELSE 3*elapsed_wd END) OR
        (r->>'visitas_meta_hoje')::int IS DISTINCT FROM (CASE WHEN expected_visits IS NULL OR r->>'operational_role'='consultor' THEN NULL WHEN weekend THEN 0 ELSE 3 END) THEN
        RAISE EXCEPTION 'Valor esperado por função operacional divergente';
     END IF;
   ELSE
     SELECT value INTO old_row FROM jsonb_array_elements(before_team->'rows') WHERE value->>'user_id'=r->>'user_id';
     IF old_row IS NOT NULL AND (jsonb_build_array(r->'visitas_meta',r->'visitas_meta_hoje',r->'visitas_meta_semana',r->'visitas_meta_semana_total',r->'visitas_pendencia_semana',r->'ligacoes_meta',r->'ligacoes_meta_hoje',r->'ligacoes_meta_semana',r->'ligacoes_pendencia_semana') IS DISTINCT FROM jsonb_build_array(old_row->'visitas_meta',old_row->'visitas_meta_hoje',old_row->'visitas_meta_semana',old_row->'visitas_meta_semana_total',old_row->'visitas_pendencia_semana',old_row->'ligacoes_meta',old_row->'ligacoes_meta_hoje',old_row->'ligacoes_meta_semana',old_row->'ligacoes_pendencia_semana')) THEN
        RAISE EXCEPTION 'Metas efetivas de outra função alteradas';
     END IF;
     IF (SELECT other_individual->(r->>'user_id') FROM commercial_goals_validation) IS DISTINCT FROM ((individual-'visitas'-'ligacoes') || jsonb_build_object('visitas',(individual->'visitas')-'nao_se_aplica','ligacoes',(individual->'ligacoes')-'nao_se_aplica')) THEN
        RAISE EXCEPTION 'Meta individual de outra função alterada';
     END IF;
   END IF;
   n:=n+1;
 END LOOP;
 IF n=0 THEN RAISE EXCEPTION 'Não houve colaboradores reais para validar'; END IF;
 IF (after_team->'kpis'->>'visitas_pendencia_semana')::int IS DISTINCT FROM
    (SELECT sum(COALESCE((value->>'visitas_pendencia_semana')::int,0))::int FROM jsonb_array_elements(after_team->'rows')) OR
    (after_team->'kpis'->>'ligacoes_pendencia_semana')::int IS DISTINCT FROM
    (SELECT sum(COALESCE((value->>'ligacoes_pendencia_semana')::int,0))::int FROM jsonb_array_elements(after_team->'rows')) THEN
    RAISE EXCEPTION 'Consolidação divergente';
 END IF;
 SELECT md5(COALESCE(jsonb_agg(to_jsonb(g)-'operational_function'-'applicable' ORDER BY g.id)::text,'')) INTO others FROM public.activity_goal_settings g
 WHERE g.role IS NOT NULL;
 IF others IS DISTINCT FROM (SELECT other_config FROM commercial_goals_validation) THEN RAISE EXCEPTION 'Configuração de outra função alterada'; END IF;
 RAISE NOTICE 'Metas validadas em % colaboradores; valores por função, metas efetivas das demais funções e blocos preservados; performance % ms antes / % ms depois',n,(SELECT before_ms FROM commercial_goals_validation),after_ms;
END
$after$;
COMMIT;
