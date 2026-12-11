DO $test$
DECLARE uid uuid; mineiros uuid; querencia uuid; ids uuid[]; period text; panel jsonb; row_count integer; unique_count integer; actual_vis integer; actual_calls integer; expected_vis integer; expected_calls integer; d1 date; d2 date;
BEGIN
 SELECT p.user_id INTO STRICT uid FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.user_id WHERE p.name='Robson GIl' AND r.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active';
 SELECT id INTO STRICT mineiros FROM public.filiais WHERE nome='Mineiros';
 SELECT id INTO STRICT querencia FROM public.filiais WHERE nome='Querência';
 PERFORM set_config('request.jwt.claim.sub',uid::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 FOREACH ids SLICE 1 IN ARRAY ARRAY[ARRAY[mineiros,mineiros],ARRAY[querencia,querencia],ARRAY[mineiros,querencia]] LOOP
   FOREACH period IN ARRAY ARRAY['current_week','previous_week','current_month'] LOOP
     panel:=public.get_my_day_commercial_panel(period,true,ids);
     SELECT count(*),count(DISTINCT x->>'user_id') INTO row_count,unique_count FROM jsonb_array_elements(panel->'rows') x;
     IF row_count<>unique_count THEN RAISE EXCEPTION 'Colaboradores duplicados'; END IF;
     d1:=(panel->'commercial_window'->>'start')::date; d2:=(panel->'commercial_window'->>'end')::date;
     SELECT coalesce(sum((x->'visits'->>'realized')::int),0),coalesce(sum((x->'calls'->>'realized')::int),0) INTO actual_vis,actual_calls FROM jsonb_array_elements(panel->'commercial_rows') x;
     WITH members AS (SELECT (x->>'user_id')::uuid id FROM jsonb_array_elements(panel->'rows') x), raw AS (SELECT id FROM members UNION SELECT l.alias_user_id FROM public.user_account_links l JOIN members m ON m.id=l.primary_user_id)
     SELECT count(DISTINCT coalesce(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita'),count(DISTINCT coalesce(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao') INTO expected_vis,expected_calls
     FROM public.task_followups f WHERE f.responsible_user_id IN(SELECT id FROM raw) AND f.filial_id=ANY(ids) AND f.activity_date::date BETWEEN d1 AND d2;
     IF actual_vis<>expected_vis OR actual_calls<>expected_calls THEN RAISE EXCEPTION 'Diferença Meu Dia x CRM: % %, Meu Dia %/% CRM %/%', ids,period,actual_vis,actual_calls,expected_vis,expected_calls; END IF;
     RESET ROLE;
     IF EXISTS (SELECT 1 FROM jsonb_array_elements(panel->'rows') x WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=(x->>'user_id')::uuid AND (p.filial_id=ANY(ids) OR EXISTS(SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=p.user_id AND uf.active AND uf.filial_id=ANY(ids))))) THEN RAISE EXCEPTION 'Colaborador fora das filiais'; END IF;
     SET LOCAL ROLE authenticated;
   END LOOP;
 END LOOP;
 panel:=public.get_my_day_commercial_panel('current_month',true,ARRAY[]::uuid[]);
 IF jsonb_array_length(panel->'rows')<>0 OR jsonb_array_length(panel->'commercial_rows')<>0 THEN RAISE EXCEPTION 'Seleção vazia retornou dados'; END IF;
 RESET ROLE;
END $test$;