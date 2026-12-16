DO $$
DECLARE
 v_admin uuid; v_mgr uuid; v_sup uuid; v_own uuid; v_cons uuid;
 v_a uuid; v_s uuid; v_e uuid; v_n integer; v_before integer; v_ok boolean; v_owner text; v_tbl text;
BEGIN
 SELECT pg_get_userbyid(p.proowner), p.prosecdef INTO v_owner, v_ok FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='private' AND p.proname='delete_announcement';
 SELECT pg_get_userbyid(c.relowner) INTO v_tbl FROM pg_class c WHERE c.oid='public.announcements'::regclass;
 IF v_owner IS DISTINCT FROM v_tbl OR NOT coalesce(v_ok,false) THEN RAISE EXCEPTION 'ANN_DEL_TEST F0: dono da função (%) difere do dono da tabela (%)', v_owner, v_tbl; END IF;

 SELECT ur.user_id INTO v_admin FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id WHERE ur.role='admin' AND p.approval_status='approved' AND p.employment_status='active' AND public.has_role(ur.user_id,'admin') LIMIT 1;
 SELECT ur.user_id INTO v_mgr FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id WHERE ur.role='manager' AND p.approval_status='approved' AND p.employment_status='active' AND public.has_role(ur.user_id,'manager') AND NOT public.has_role(ur.user_id,'admin') LIMIT 1;
 SELECT ur.user_id, p.filial_id INTO v_sup, v_own FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id WHERE ur.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active' AND p.filial_id IS NOT NULL AND public.has_role(ur.user_id,'supervisor') AND NOT public.has_role(ur.user_id,'admin') AND NOT public.has_role(ur.user_id,'manager') LIMIT 1;
 SELECT p.user_id INTO v_cons FROM public.profiles p WHERE p.approval_status='approved' AND p.employment_status='active' AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id=p.user_id AND x.role IN ('admin','manager','supervisor')) LIMIT 1;
 IF v_admin IS NULL OR v_mgr IS NULL OR v_sup IS NULL OR v_cons IS NULL THEN RAISE EXCEPTION 'ANN_DEL_TEST: perfis indisponíveis'; END IF;
 SELECT count(*) INTO v_before FROM public.announcements WHERE deleted_at IS NULL;

 BEGIN
 SET LOCAL ROLE authenticated;
 -- administrador cria: vigente (com imagem), vencido; supervisor cria o próprio
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_admin,'role','authenticated')::text,true);
 INSERT INTO public.announcements(title,ends_on) VALUES ('ANN_DEL_TEST vigente',current_date+1) RETURNING id INTO v_a;
 INSERT INTO public.announcements(title,starts_on,ends_on) VALUES ('ANN_DEL_TEST vencido',current_date-3,current_date-1) RETURNING id INTO v_e;
 INSERT INTO storage.objects(bucket_id,name,owner) VALUES ('announcements',v_a::text||'/image.png',v_admin);
 UPDATE public.announcements SET image_path=v_a::text||'/image.png' WHERE id=v_a;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_a::text||'/image.png';
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_DEL_TEST F1: imagem do comunicado ativo não visível'; END IF;
 -- administrador não manipula os campos diretamente
 v_ok := false;
 BEGIN UPDATE public.announcements SET deleted_at=now(), deleted_by=v_admin WHERE id=v_a; v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F2: administrador alterou deleted_at diretamente'; END IF;
 -- exclusão física bloqueada
 v_ok := false;
 BEGIN DELETE FROM public.announcements WHERE id=v_a; GET DIAGNOSTICS v_n = ROW_COUNT; v_ok := v_n > 0; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F3: exclusão física permitida'; END IF;

 -- gerente
 PERFORM set_config('request.jwt.claim.sub',v_mgr::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_mgr,'role','authenticated')::text,true);
 v_ok := false;
 BEGIN PERFORM public.delete_announcement(v_a); v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F4: gerente excluiu'; END IF;
 v_ok := false;
 BEGIN UPDATE public.announcements SET deleted_at=now() WHERE id=v_a; v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F5: gerente alterou deleted_at diretamente'; END IF;
 -- gerente continua editando e desativando/reativando
 UPDATE public.announcements SET active=false, title='ANN_DEL_TEST vigente editado' WHERE id=v_a; GET DIAGNOSTICS v_n = ROW_COUNT;
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_DEL_TEST F6: edição/desativação deixou de funcionar'; END IF;
 UPDATE public.announcements SET active=true WHERE id=v_a;

 -- supervisor: cria o próprio, edita, mas não exclui nem o próprio
 PERFORM set_config('request.jwt.claim.sub',v_sup::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_sup,'role','authenticated')::text,true);
 INSERT INTO public.announcements(title,ends_on,target_filial_ids) VALUES ('ANN_DEL_TEST supervisor',current_date+1,ARRAY[v_own]) RETURNING id INTO v_s;
 v_ok := false;
 BEGIN PERFORM public.delete_announcement(v_s); v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F7: supervisor excluiu'; END IF;
 v_ok := false;
 BEGIN UPDATE public.announcements SET deleted_at=now() WHERE id=v_s; v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F8: supervisor alterou deleted_at diretamente'; END IF;
 UPDATE public.announcements SET active=false WHERE id=v_s; GET DIAGNOSTICS v_n = ROW_COUNT;
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_DEL_TEST F9: supervisor deixou de desativar o próprio'; END IF;

 -- usuário comum
 PERFORM set_config('request.jwt.claim.sub',v_cons::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_cons,'role','authenticated')::text,true);
 v_ok := false;
 BEGIN PERFORM public.delete_announcement(v_a); v_ok := true; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF v_ok THEN RAISE EXCEPTION 'ANN_DEL_TEST F10: usuário comum excluiu'; END IF;
 SELECT count(*) INTO v_n FROM public.announcements WHERE id=v_a;
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_DEL_TEST F11: vigente para todos não visível ao usuário comum'; END IF;

 -- administrador exclui vigente, vencido e desativado
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_admin,'role','authenticated')::text,true);
 IF NOT public.delete_announcement(v_a) THEN RAISE EXCEPTION 'ANN_DEL_TEST F12: administrador não excluiu vigente'; END IF;
 IF NOT public.delete_announcement(v_e) THEN RAISE EXCEPTION 'ANN_DEL_TEST F13: administrador não excluiu vencido'; END IF;
 IF NOT public.delete_announcement(v_s) THEN RAISE EXCEPTION 'ANN_DEL_TEST F14: administrador não excluiu desativado'; END IF;
 IF public.delete_announcement(v_a) THEN RAISE EXCEPTION 'ANN_DEL_TEST F15: excluiu duas vezes'; END IF;
 SELECT count(*) INTO v_n FROM public.announcements WHERE id IN (v_a,v_e,v_s);
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_DEL_TEST F16: excluído ainda visível ao administrador'; END IF;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_a::text||'/image.png';
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_DEL_TEST F17: imagem de comunicado excluído ainda visível'; END IF;
 UPDATE public.announcements SET active=true WHERE id IN (v_a,v_e,v_s); GET DIAGNOSTICS v_n = ROW_COUNT;
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_DEL_TEST F18: excluído ainda editável'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v_cons::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_cons,'role','authenticated')::text,true);
 SELECT count(*) INTO v_n FROM public.announcements WHERE id IN (v_a,v_e,v_s);
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_DEL_TEST F19: excluído visível ao usuário comum'; END IF;

 -- histórico preservado (linha continua no banco) e comunicados reais intactos
 RESET ROLE;
 SELECT count(*) INTO v_n FROM public.announcements WHERE id IN (v_a,v_e,v_s) AND deleted_at IS NOT NULL AND deleted_by=v_admin;
 IF v_n <> 3 THEN RAISE EXCEPTION 'ANN_DEL_TEST F20: histórico da exclusão não preservado'; END IF;
 SELECT count(*) INTO v_n FROM public.announcements WHERE deleted_at IS NULL;
 IF v_n <> v_before THEN RAISE EXCEPTION 'ANN_DEL_TEST F21: comunicados reais afetados'; END IF;

 RAISE EXCEPTION 'ANN_DEL_TEST_ROLLBACK' USING ERRCODE='P0998';
 EXCEPTION WHEN SQLSTATE 'P0998' THEN
 IF SQLERRM <> 'ANN_DEL_TEST_ROLLBACK' THEN RAISE; END IF;
 END;
 SELECT count(*) INTO v_n FROM public.announcements WHERE title LIKE 'ANN_DEL_TEST%';
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_DEL_TEST: registros de teste não revertidos'; END IF;
 RAISE NOTICE 'ANN_DEL_TEST: 22 verificações aprovadas, registros revertidos';
END $$;