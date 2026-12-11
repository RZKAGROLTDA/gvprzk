DO $test$
DECLARE uid uuid; member_id uuid; mineiros uuid; querencia uuid; panel jsonb; summary jsonb; details jsonb; result jsonb; block text; bucket text; ids uuid[]; period text; actual_vis integer;actual_calls integer;expected_vis integer;expected_calls integer;d1 date;d2 date;
BEGIN
 SELECT p.user_id INTO STRICT uid FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.user_id WHERE p.name='Robson GIl' AND r.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active';
 SELECT p.user_id INTO STRICT member_id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.user_id WHERE p.name='Robson Ferro' AND r.role='rac' AND p.approval_status='approved' AND p.employment_status='active';
 SELECT id INTO STRICT mineiros FROM public.filiais WHERE nome='Mineiros'; SELECT id INTO STRICT querencia FROM public.filiais WHERE nome='Querência';
 PERFORM set_config('request.jwt.claim.sub',uid::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 summary:=public.get_my_day_summary();
 IF summary->'goals' IS NULL THEN RAISE EXCEPTION 'Minha visão interrompida'; END IF;
 panel:=public.get_my_day_commercial_panel('current_week',false);
 IF panel->'commercial_rows' IS NULL THEN RAISE EXCEPTION 'Painel individual interrompido'; END IF;
 panel:=public.get_my_day_team_summary(NULL,NULL,NULL);
 IF panel->'rows' IS NULL THEN RAISE EXCEPTION 'Minha equipe interrompida'; END IF;
 panel:=public.get_my_day_commercial_panel('current_month',true);
 IF panel->'commercial_rows' IS NULL THEN RAISE EXCEPTION 'Compartilhamento interrompido'; END IF;
 summary:=public.get_my_day_user_summary(member_id,mineiros);
 summary:=public.get_my_day_user_summary(member_id,mineiros,ARRAY[mineiros]);
 FOREACH block IN ARRAY ARRAY['visit_schedules','returns','open_tasks'] LOOP
  FOREACH bucket IN ARRAY ARRAY['overdue','today','upcoming'] LOOP
   details:=public.get_my_day_user_details(member_id,block,bucket,20,0,mineiros,ARRAY[mineiros]);
   IF (summary->block->>(bucket||'_count'))::int<>(details->>'total_count')::int THEN RAISE EXCEPTION 'Resumo/detalhes divergentes % %',block,bucket; END IF;
   details:=public.get_my_day_details(block,bucket,20,0);
  END LOOP;
 END LOOP;
 summary:=public.get_my_day_user_summary(member_id,NULL,ARRAY[]::uuid[]);
 IF (summary->'goals'->'visitas'->>'realizado_hoje')::int<>0 OR (summary->'goals'->'ligacoes'->>'realizado_hoje')::int<>0 THEN RAISE EXCEPTION 'Detalhe com filtro vazio exibiu atividades'; END IF;
 details:=public.get_my_day_user_details(member_id,'returns','overdue',20,0,NULL,ARRAY[]::uuid[]);
 IF (details->>'total_count')::int<>0 THEN RAISE EXCEPTION 'Detalhe vazio retornou registros'; END IF;
 FOREACH ids SLICE 1 IN ARRAY ARRAY[ARRAY[mineiros,mineiros],ARRAY[querencia,querencia],ARRAY[mineiros,querencia]] LOOP
  FOREACH period IN ARRAY ARRAY['current_week','previous_week','current_month'] LOOP
   panel:=public.get_my_day_commercial_panel(period,true,ids);
   d1:=(panel->'commercial_window'->>'start')::date; d2:=(panel->'commercial_window'->>'end')::date;
   SELECT coalesce(sum((x->'visits'->>'realized')::int),0),coalesce(sum((x->'calls'->>'realized')::int),0) INTO actual_vis,actual_calls FROM jsonb_array_elements(panel->'commercial_rows') x;
   WITH members AS (SELECT (x->>'user_id')::uuid id FROM jsonb_array_elements(panel->'rows') x), raw AS (SELECT id FROM members UNION SELECT l.alias_user_id FROM public.user_account_links l JOIN members m ON m.id=l.primary_user_id)
   SELECT count(DISTINCT coalesce(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita'),count(DISTINCT coalesce(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao') INTO expected_vis,expected_calls FROM public.task_followups f WHERE f.responsible_user_id IN(SELECT id FROM raw) AND f.filial_id=ANY(ids) AND f.activity_date::date BETWEEN d1 AND d2;
   IF actual_vis<>expected_vis OR actual_calls<>expected_calls THEN RAISE EXCEPTION 'CRM/Meu Dia divergentes % %, %/% contra %/%',ids,period,actual_vis,actual_calls,expected_vis,expected_calls; END IF;
  END LOOP;
 END LOOP;
 RESET ROLE;
 result:=private.notification_payload(uid,'weekly_summary');
 IF result IS NULL THEN RAISE EXCEPTION 'Resumo de notificação interrompido'; END IF;
END $test$;