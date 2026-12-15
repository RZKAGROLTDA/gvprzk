DO $$
DECLARE
 v_admin uuid; v_sup uuid; v_cons uuid; v_own uuid; v_cf uuid;
 v_a uuid; v_c uuid; v_n integer;
BEGIN
 SELECT ur.user_id INTO v_admin FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id WHERE ur.role IN ('admin','manager') AND p.approval_status='approved' AND p.employment_status='active' LIMIT 1;
 SELECT ur.user_id, p.filial_id INTO v_sup, v_own FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id WHERE ur.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active' AND p.filial_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id=ur.user_id AND x.role IN ('admin','manager')) LIMIT 1;
 SELECT p.user_id, p.filial_id INTO v_cons, v_cf FROM public.profiles p WHERE p.approval_status='approved' AND p.employment_status='active' AND p.filial_id IS NOT NULL AND p.filial_id <> v_own AND NOT EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=v_sup AND uf.active AND uf.filial_id=p.filial_id) AND NOT EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=p.user_id AND uf.active AND uf.filial_id=v_own) AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id=p.user_id AND x.role IN ('admin','manager','supervisor')) LIMIT 1;
 IF v_admin IS NULL OR v_sup IS NULL OR v_cons IS NULL THEN RAISE EXCEPTION 'ANN_READ_TEST: perfis indisponíveis'; END IF;
 BEGIN
 SET LOCAL ROLE authenticated;
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_admin,'role','authenticated')::text,true);
 INSERT INTO public.announcements(title,ends_on,target_filial_ids) VALUES ('ANN_READ_TEST',current_date+1,ARRAY[v_own]) RETURNING id INTO v_a;
 INSERT INTO public.announcements(title,ends_on,target_filial_ids) VALUES ('ANN_READ_TEST',current_date+1,ARRAY[v_cf]) RETURNING id INTO v_c;
 INSERT INTO storage.objects(bucket_id,name,owner) VALUES ('announcements',v_a::text||'/image.png',v_admin),('announcements',v_a::text||'/old.png',v_admin),('announcements',v_c::text||'/document.pdf',v_admin);
 UPDATE public.announcements SET image_path=v_a::text||'/image.png' WHERE id=v_a;
 UPDATE public.announcements SET attachment_path=v_c::text||'/document.pdf' WHERE id=v_c;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name IN (v_a::text||'/image.png',v_c::text||'/document.pdf');
 IF v_n <> 2 THEN RAISE EXCEPTION 'ANN_READ_TEST F1: gestor sem acesso'; END IF;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_a::text||'/old.png';
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_READ_TEST F2: arquivo não vinculado visível'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v_sup::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_sup,'role','authenticated')::text,true);
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_a::text||'/image.png';
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_READ_TEST F3: supervisor sem acesso próprio'; END IF;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_c::text||'/document.pdf';
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_READ_TEST F4: supervisor acessa outra filial'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v_cons::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_cons,'role','authenticated')::text,true);
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name IN (v_a::text||'/image.png',v_c::text||'/document.pdf');
 IF v_n <> 1 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='announcements' AND name=v_c::text||'/document.pdf') THEN RAISE EXCEPTION 'ANN_READ_TEST F5: público incorreto'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_admin,'role','authenticated')::text,true);
 UPDATE public.announcements SET starts_on=current_date-2,ends_on=current_date-1 WHERE id=v_c;
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_c::text||'/document.pdf';
 IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_READ_TEST F6: histórico do gestor bloqueado'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v_cons::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',v_cons,'role','authenticated')::text,true);
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name=v_c::text||'/document.pdf';
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_READ_TEST F7: vencido visível ao usuário'; END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);
 PERFORM set_config('request.jwt.claims','{}',true);
 SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name IN (v_a::text||'/image.png',v_c::text||'/document.pdf');
 IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_READ_TEST F8: acesso sem sessão'; END IF;
 RAISE EXCEPTION 'ANN_READ_TEST_ROLLBACK' USING ERRCODE='P0998';
 EXCEPTION WHEN SQLSTATE 'P0998' THEN
 IF SQLERRM <> 'ANN_READ_TEST_ROLLBACK' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'ANN_READ_TEST: 8 verificações aprovadas, registros revertidos';
END $$;