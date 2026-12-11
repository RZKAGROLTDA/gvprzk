DO $patch$ DECLARE d text; sig text; BEGIN
 d:=pg_get_functiondef('public.my_day_assert_target(uuid,uuid)'::regprocedure);
 IF position('v_eff := public.effective_filial_ids(NULL);' in d)=0 THEN RAISE EXCEPTION 'Pré-condição de escopo ausente'; END IF;
 d:=replace(d,'v_eff := public.effective_filial_ids(NULL);','v_eff := CASE WHEN s.scope=''global'' THEN NULL ELSE public.get_user_filial_ids_internal(s.user_id) END;');
 d:=replace(d,'IF array_length(v_eff, 1) IS NOT NULL','IF s.scope<>''global'' AND coalesce(cardinality(v_eff),0)=0 THEN RAISE EXCEPTION ''Acesso negado: sem filial autorizada'' USING ERRCODE=''42501''; END IF;
   IF array_length(v_eff, 1) IS NOT NULL'); EXECUTE d;
 FOREACH sig IN ARRAY ARRAY['private.get_my_day_user_summary(uuid,uuid,uuid[])','private.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[])'] LOOP
  d:=pg_get_functiondef(sig::regprocedure);
  IF position('ELSE public.effective_filial_ids(p_filial_id) END' in d)=0 THEN RAISE EXCEPTION 'Pré-condição de seleção ausente %',sig; END IF;
  d:=replace(d,'ELSE public.effective_filial_ids(p_filial_id) END','ELSE CASE WHEN p_filial_id IS NULL THEN public.get_user_filial_ids_internal(s.user_id) ELSE public.effective_filial_ids(p_filial_id) END END'); EXECUTE d;
 END LOOP;
 d:=pg_get_functiondef('private.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[])'::regprocedure);
 IF position('public.effective_filial_ids(p_filial_id)' in d)=0 THEN RAISE EXCEPTION 'Pré-condição da atividade ausente'; END IF;
 d:=replace(d,'public.effective_filial_ids(p_filial_id)','CASE WHEN p_filial_id IS NULL THEN CASE WHEN public.has_role(auth.uid(),''admin'') OR public.has_role(auth.uid(),''manager'') THEN NULL ELSE public.get_user_filial_ids_internal(auth.uid()) END ELSE public.effective_filial_ids(p_filial_id) END'); EXECUTE d;
END $patch$;

DO $test$ DECLARE uid uuid; who uuid; activity uuid; mineiros uuid;querencia uuid;result jsonb; BEGIN
 SELECT p.user_id INTO STRICT uid FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.user_id WHERE p.name='Robson GIl' AND r.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active';
 SELECT id INTO STRICT mineiros FROM public.filiais WHERE nome='Mineiros'; SELECT id INTO STRICT querencia FROM public.filiais WHERE nome='Querência';
 SELECT f.id,f.responsible_user_id INTO activity,who FROM public.task_followups f JOIN public.profiles p ON p.user_id=f.responsible_user_id WHERE f.filial_id=mineiros AND p.filial_id=mineiros AND p.approval_status='approved' AND p.employment_status='active' ORDER BY f.id LIMIT 1;
 IF activity IS NULL THEN RAISE EXCEPTION 'Sem atividade real para verificação'; END IF;
 PERFORM set_config('request.jwt.claim.sub',uid::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true); SET LOCAL ROLE authenticated;
 result:=public.get_my_day_activity_detail(who,'returns',activity,mineiros,ARRAY[mineiros]);
 IF result->>'id'<>activity::text THEN RAISE EXCEPTION 'Detalhe incorreto'; END IF;
 result:=public.get_my_day_activity_detail(who,'returns',activity,mineiros);
 IF result->>'id'<>activity::text THEN RAISE EXCEPTION 'Chamada antiga interrompida'; END IF;
 result:=public.get_my_day_activity_detail(who,'returns',activity,NULL,ARRAY[mineiros,querencia]);
 IF result->>'id'<>activity::text THEN RAISE EXCEPTION 'Detalhe multifilial incorreto'; END IF;
 result:=public.get_my_day_user_summary(who,NULL,ARRAY[mineiros,querencia]);
 IF result->'goals' IS NULL THEN RAISE EXCEPTION 'Resumo multifilial interrompido'; END IF;
 BEGIN
  PERFORM public.get_my_day_activity_detail(who,'returns',activity,NULL,ARRAY[querencia]);
  RAISE EXCEPTION 'Aceitou filial não selecionada' USING ERRCODE='ZX901';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN IF SQLERRM<>'Atividade não encontrada' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.get_my_day_activity_detail(who,'returns',activity,NULL,ARRAY[]::uuid[]);
  RAISE EXCEPTION 'Aceitou filtro vazio' USING ERRCODE='ZX901';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN IF SQLERRM<>'Atividade não encontrada' THEN RAISE; END IF;
 END;
 RESET ROLE;
END $test$;