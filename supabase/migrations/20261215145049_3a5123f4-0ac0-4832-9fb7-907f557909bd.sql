DO $$
DECLARE
  v_admin uuid; v_sup uuid; v_cons uuid; v_own uuid; v_other uuid; v_cf uuid;
  v_a uuid; v_c uuid; v_s uuid; v_n int;
BEGIN
  SELECT ur.user_id INTO v_admin FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id
   WHERE ur.role IN ('admin','manager') AND p.approval_status='approved' AND p.employment_status='active' LIMIT 1;
  SELECT ur.user_id, p.filial_id INTO v_sup, v_own FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id
   WHERE ur.role='supervisor' AND p.approval_status='approved' AND p.employment_status='active' AND p.filial_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id=ur.user_id AND x.role IN ('admin','manager')) LIMIT 1;
  SELECT ur.user_id, p.filial_id INTO v_cons, v_cf FROM public.user_roles ur JOIN public.profiles p ON p.user_id=ur.user_id
   WHERE p.approval_status='approved' AND p.employment_status='active' AND p.filial_id IS NOT NULL AND p.filial_id <> v_own
     AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id=ur.user_id AND x.role IN ('admin','manager','supervisor'))
     AND NOT EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=ur.user_id AND uf.active AND uf.filial_id = v_own) LIMIT 1;
  SELECT f.id INTO v_other FROM public.filiais f
   WHERE f.id <> v_own AND NOT EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=v_sup AND uf.active AND uf.filial_id=f.id) LIMIT 1;
  IF v_admin IS NULL OR v_sup IS NULL OR v_cons IS NULL OR v_other IS NULL THEN
    RAISE EXCEPTION 'ANN_TEST: perfis de teste não encontrados';
  END IF;

  BEGIN
    SET LOCAL ROLE authenticated;

    -- ADMIN/GERENTE
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub',v_admin,'role','authenticated')::text, true);
    INSERT INTO public.announcements(title, ends_on, target_filial_ids, created_by, author_global)
      VALUES ('ANN_TEST admin', current_date+1, ARRAY[v_own], v_sup, false) RETURNING id INTO v_a;
    IF NOT EXISTS (SELECT 1 FROM public.announcements WHERE id=v_a AND created_by=v_admin AND author_global) THEN
      RAISE EXCEPTION 'ANN_TEST F1: autoria não foi definida pelo banco'; END IF;
    INSERT INTO public.announcements(title, ends_on, target_filial_ids) VALUES ('ANN_TEST cons', current_date+1, ARRAY[v_cf]) RETURNING id INTO v_c;
    INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_a::text||'/img.png', v_admin);
    INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_c::text||'/doc.pdf', v_admin);
    UPDATE public.announcements SET image_path = v_a::text||'/img.png' WHERE id=v_a;
    UPDATE public.announcements SET attachment_path = v_c::text||'/doc.pdf' WHERE id=v_c;
    -- substituição de imagem
    INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_a::text||'/img2.png', v_admin);
    UPDATE public.announcements SET image_path = v_a::text||'/img2.png' WHERE id=v_a;
    SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name = v_a::text||'/img.png';
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F2: imagem substituída ainda legível'; END IF;
    BEGIN
      UPDATE public.announcements SET image_path = v_a::text||'/img2.png' WHERE id=v_c;
      RAISE EXCEPTION 'ANN_TEST F3: caminho de outro comunicado foi aceito';
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN
      UPDATE public.announcements SET ends_on = starts_on - 1 WHERE id=v_c;
      RAISE EXCEPTION 'ANN_TEST F4: término anterior ao início foi aceito';
    EXCEPTION WHEN check_violation THEN NULL; END;

    -- SUPERVISOR
    PERFORM set_config('request.jwt.claim.sub', v_sup::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub',v_sup,'role','authenticated')::text, true);
    SELECT count(*) INTO v_n FROM public.announcements WHERE id=v_a;
    IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_TEST F5: supervisor não vê comunicado da sua filial'; END IF;
    SELECT count(*) INTO v_n FROM public.announcements WHERE id=v_c;
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F6: supervisor vê comunicado de outra filial'; END IF;
    UPDATE public.announcements SET active=false, title='x' WHERE id=v_a;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F7: supervisor alterou comunicado de administrador'; END IF;
    SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name = v_a::text||'/img2.png';
    IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_TEST F8: supervisor não abre anexo do comunicado visível'; END IF;
    SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements' AND name = v_c::text||'/doc.pdf';
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F9: supervisor abre anexo de outra filial'; END IF;
    BEGIN
      INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_a::text||'/sup.png', v_sup);
      RAISE EXCEPTION 'ANN_TEST F10: supervisor enviou arquivo para comunicado de administrador';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO public.announcements(title, ends_on) VALUES ('ANN_TEST sup todos', current_date+1);
      RAISE EXCEPTION 'ANN_TEST F11: supervisor publicou para todos';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO public.announcements(title, ends_on, target_filial_ids) VALUES ('ANN_TEST sup fora', current_date+1, ARRAY[v_own, v_other]);
      RAISE EXCEPTION 'ANN_TEST F12: supervisor publicou para filial fora da abrangência';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    INSERT INTO public.announcements(title, ends_on, target_filial_ids, author_global) VALUES ('ANN_TEST sup', current_date+1, ARRAY[v_own], true) RETURNING id INTO v_s;
    UPDATE public.announcements SET created_by = v_admin, author_global = true, title='ANN_TEST sup 2' WHERE id=v_s;
    IF NOT EXISTS (SELECT 1 FROM public.announcements WHERE id=v_s AND created_by=v_sup AND NOT author_global AND title='ANN_TEST sup 2') THEN
      RAISE EXCEPTION 'ANN_TEST F13: autoria do supervisor foi alterada ou edição própria falhou'; END IF;
    INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_s::text||'/a.pdf', v_sup);
    UPDATE public.announcements SET attachment_path = v_s::text||'/a.pdf' WHERE id=v_s;
    BEGIN
      UPDATE public.announcements SET target_filial_ids = ARRAY[v_other] WHERE id=v_s;
      RAISE EXCEPTION 'ANN_TEST F14: supervisor moveu comunicado para fora da abrangência';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    UPDATE public.announcements SET active=false WHERE id=v_s;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_TEST F15: supervisor não desativou o próprio comunicado'; END IF;

    -- CONSULTOR (outra filial)
    PERFORM set_config('request.jwt.claim.sub', v_cons::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub',v_cons,'role','authenticated')::text, true);
    SELECT count(*) INTO v_n FROM public.announcements WHERE id IN (v_a, v_c, v_s);
    IF v_n <> 1 OR NOT EXISTS (SELECT 1 FROM public.announcements WHERE id=v_c) THEN
      RAISE EXCEPTION 'ANN_TEST F16: consultor não vê apenas o comunicado destinado a ele (%)', v_n; END IF;
    SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id='announcements';
    IF v_n <> 1 THEN RAISE EXCEPTION 'ANN_TEST F17: consultor acessa % arquivos (esperado 1)', v_n; END IF;
    UPDATE public.announcements SET title='x' WHERE id=v_c;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F18: consultor editou comunicado'; END IF;
    BEGIN
      INSERT INTO public.announcements(title, ends_on, target_filial_ids) VALUES ('ANN_TEST cons', current_date+1, ARRAY[v_cf]);
      RAISE EXCEPTION 'ANN_TEST F19: consultor publicou comunicado';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO storage.objects(bucket_id, name, owner) VALUES ('announcements', v_c::text||'/c.png', v_cons);
      RAISE EXCEPTION 'ANN_TEST F20: consultor enviou arquivo';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;

    -- VIGÊNCIA: admin encerra o comunicado; consultor deixa de ver o comunicado e o anexo
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub',v_admin,'role','authenticated')::text, true);
    UPDATE public.announcements SET starts_on = current_date-5, ends_on = current_date-1 WHERE id=v_c;
    SELECT count(*) INTO v_n FROM public.announcements WHERE id IN (v_a, v_c, v_s);
    IF v_n <> 3 THEN RAISE EXCEPTION 'ANN_TEST F21: administrador não vê o histórico completo (%)', v_n; END IF;
    PERFORM set_config('request.jwt.claim.sub', v_cons::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub',v_cons,'role','authenticated')::text, true);
    SELECT (SELECT count(*) FROM public.announcements WHERE id=v_c) + (SELECT count(*) FROM storage.objects WHERE bucket_id='announcements') INTO v_n;
    IF v_n <> 0 THEN RAISE EXCEPTION 'ANN_TEST F22: comunicado vencido ou seu anexo ainda visível'; END IF;

    RAISE EXCEPTION 'ANN_TEST_ROLLBACK' USING ERRCODE = 'P0999';
  EXCEPTION WHEN SQLSTATE 'P0999' THEN
    IF SQLERRM <> 'ANN_TEST_ROLLBACK' THEN RAISE; END IF;
  END;
END $$;