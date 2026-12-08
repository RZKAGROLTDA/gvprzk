REVOKE ALL ON TABLE public.notifications, public.notification_settings, public.notification_dispatch_log FROM public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.report_distinct_client_count(p_clients jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 WITH items AS (
   SELECT NULLIF(lower(btrim(r->>'client_code')),'') AS code,
     NULLIF(translate(lower(regexp_replace(btrim(r->>'client_name'),'\s+',' ','g')),
      'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'') AS name
   FROM jsonb_array_elements(COALESCE(p_clients,'[]')) r
 ), names AS (
   SELECT name, min(code) AS code, count(DISTINCT code) AS codes FROM items WHERE name IS NOT NULL AND code IS NOT NULL GROUP BY name
 )
 SELECT count(DISTINCT CASE WHEN i.code IS NOT NULL THEN 'c:'||i.code
   WHEN i.name IS NOT NULL AND n.codes=1 THEN 'c:'||n.code
   WHEN i.name IS NOT NULL THEN 'n:'||i.name ELSE NULL END)::integer
 FROM items i LEFT JOIN names n ON n.name=i.name;
$$;
REVOKE ALL ON FUNCTION private.report_distinct_client_count(jsonb) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.get_report_unique_clients(p_start_date date, p_end_date date, p_filial_ids uuid[] DEFAULT NULL, p_user_ids uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_global boolean; v_sup boolean; v_allowed uuid[]; v_n integer;
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date<p_start_date THEN RAISE EXCEPTION 'Período inválido'; END IF;
 IF p_filial_ids IS NOT NULL AND array_position(p_filial_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Filial inválida'; END IF;
 IF p_user_ids IS NOT NULL AND array_position(p_user_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Colaborador inválido'; END IF;
 v_global := public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager');
 v_sup := public.has_role(v_uid,'supervisor');
 v_allowed := COALESCE(public.get_user_filial_ids_internal(v_uid),'{}');
 IF NOT v_global AND p_filial_ids IS NOT NULL AND EXISTS (SELECT 1 FROM unnest(p_filial_ids) f WHERE NOT f=ANY(v_allowed)) THEN
  RAISE EXCEPTION 'Acesso negado: filial não autorizada' USING ERRCODE='42501';
 END IF;
 SELECT private.report_distinct_client_count(COALESCE(jsonb_agg(jsonb_build_object('client_code',tf.client_code,'client_name',tf.client_name)),'[]')) INTO v_n
 FROM public.task_followups tf WHERE tf.activity_date::date BETWEEN p_start_date AND p_end_date
  AND (p_filial_ids IS NULL OR tf.filial_id=ANY(p_filial_ids))
  AND (p_user_ids IS NULL OR tf.responsible_user_id=ANY(p_user_ids))
  AND (v_global OR tf.responsible_user_id=v_uid OR (v_sup AND tf.filial_id=ANY(v_allowed)));
 RETURN v_n;
END $$;

DO $patch$
DECLARE d text;
BEGIN
 SELECT pg_get_functiondef('private.notification_payload(uuid,text)'::regprocedure) INTO d;
 d := replace(d,'v_unique := (v_funnel->0->>''unique_clients'')::int;', 'v_unique := public.get_report_unique_clients(v_start,v_end,CASE WHEN NOT v_team THEN NULL ELSE v_filiais END,CASE WHEN NOT v_team THEN ARRAY[p_user] ELSE NULL END);');
 d := replace(d,'''planning'', CASE WHEN', '''authorized_filial_ids'', CASE WHEN v_team AND NOT v_global THEN to_jsonb(v_filiais) ELSE NULL END, ''origin_scope'', CASE WHEN v_team AND v_global THEN ''global'' WHEN v_team THEN ''branches'' ELSE ''individual'' END, ''planning'', CASE WHEN');
 EXECUTE d;
END $patch$;

-- Um histórico de equipe nunca amplia o acesso atual do destinatário.
CREATE OR REPLACE FUNCTION private.notification_visible(p_owner uuid,p_scope text,p_payload jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE allowed uuid[]; original uuid[];
BEGIN
 IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RETURN false; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid() AND p.approval_status='approved' AND p.employment_status='active') THEN RETURN false; END IF;
 IF p_scope='individual' THEN RETURN true; END IF;
 IF p_scope IS DISTINCT FROM 'team' THEN RETURN false; END IF;
 IF public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') THEN RETURN true; END IF;
 IF NOT public.has_role(auth.uid(),'supervisor') OR p_payload->>'origin_scope' IS DISTINCT FROM 'branches' THEN RETURN false; END IF;
 allowed := COALESCE(public.get_user_filial_ids_internal(auth.uid()),'{}');
 SELECT array_agg(x::uuid) INTO original FROM jsonb_array_elements_text(COALESCE(p_payload->'authorized_filial_ids','[]')) x;
 IF COALESCE(cardinality(original),0)=0 OR NOT original <@ allowed THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload#>'{panel,rows}','[]')) r
    WHERE NOT COALESCE(public.get_user_filial_ids_internal((r->>'user_id')::uuid),'{}') && allowed) THEN RETURN false; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION private.notification_visible(uuid,text,jsonb) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.notifications_list(p_limit integer DEFAULT 30)
RETURNS TABLE(id uuid,kind text,scope text,title text,link text,payload jsonb,is_test boolean,read_at timestamptz,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM private.assert_active_approved_caller();
 RETURN QUERY SELECT n.id,n.kind,n.scope,n.title,n.link,n.payload,n.is_test,n.read_at,n.created_at
 FROM public.notifications n WHERE n.user_id=auth.uid() AND private.notification_visible(n.user_id,n.scope,n.payload)
 ORDER BY n.created_at DESC LIMIT least(greatest(COALESCE(p_limit,30),1),100);
END $$;
CREATE OR REPLACE FUNCTION private.notifications_unread_count() RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM private.assert_active_approved_caller();
 RETURN (SELECT count(*) FROM public.notifications n WHERE n.user_id=auth.uid() AND n.read_at IS NULL AND private.notification_visible(n.user_id,n.scope,n.payload));
END $$;
CREATE OR REPLACE FUNCTION private.notifications_mark_read(p_ids uuid[] DEFAULT NULL,p_all boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF NOT COALESCE(p_all,false) AND (p_ids IS NULL OR cardinality(p_ids)=0 OR array_position(p_ids,NULL) IS NOT NULL) THEN RAISE EXCEPTION 'Informe as notificações'; END IF;
 UPDATE public.notifications x SET read_at=now() WHERE x.user_id=auth.uid() AND x.read_at IS NULL
  AND private.notification_visible(x.user_id,x.scope,x.payload) AND (COALESCE(p_all,false) OR x.id=ANY(p_ids));
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;

DO $tests$
DECLARE a uuid := 'b6543a7f-3b83-42dc-aa69-930dcb56b21d'; other uuid; supervisor uuid; branch uuid;
 mine uuid; theirs uuid; history uuid; p jsonb; n int; before_count int; after_count int; reverted boolean := false; t timestamptz;
BEGIN
 IF private.report_distinct_client_count('[{"client_code":" C01 ","client_name":"João Silva"},{"client_code":null,"client_name":"  JOAO   SILVA "}]')<>1 THEN RAISE EXCEPTION 'Código e nome duplicaram o mesmo cliente'; END IF;
 IF private.report_distinct_client_count('[{"client_code":"C01","client_name":"A"},{"client_code":"c01","client_name":"B"}]')<>1 THEN RAISE EXCEPTION 'Mesmo código duplicado'; END IF;
 IF private.report_distinct_client_count('[{"client_name":"Maria Souza"},{"client_name":" MARIA  SOUZA "}]')<>1 THEN RAISE EXCEPTION 'Mesmo nome duplicado'; END IF;
 IF private.report_distinct_client_count('[{"client_code":"C01","client_name":"Maria"},{"client_code":"C02","client_name":"Maria"}]')<>2 THEN RAISE EXCEPTION 'Clientes de códigos diferentes fundidos'; END IF;
 IF private.report_distinct_client_count('[{"client_code":" ","client_name":" "},{}]')<>0 THEN RAISE EXCEPTION 'Cliente vazio contado'; END IF;
 IF has_table_privilege('authenticated','public.notifications','SELECT') OR has_table_privilege('anon','public.notifications','SELECT') THEN RAISE EXCEPTION 'Leitura direta permitida'; END IF;
 SELECT p0.user_id INTO other FROM public.profiles p0 WHERE p0.user_id<>a AND p0.approval_status='approved' AND p0.employment_status='active' LIMIT 1;
 SELECT p0.user_id,uf.filial_id INTO supervisor,branch FROM public.profiles p0 JOIN public.user_filiais uf ON uf.user_id=p0.user_id AND uf.active
 WHERE public.has_role(p0.user_id,'supervisor') AND NOT public.has_role(p0.user_id,'admin') AND NOT public.has_role(p0.user_id,'manager')
  AND p0.approval_status='approved' AND p0.employment_status='active' AND uf.filial_id IS DISTINCT FROM p0.filial_id LIMIT 1;
 IF other IS NULL OR supervisor IS NULL THEN RAISE EXCEPTION 'Usuários reais insuficientes para os testes'; END IF;
 SELECT count(*) INTO before_count FROM public.notifications;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  t := clock_timestamp();
  p := public.notification_preview('weekly_summary',a);
  INSERT INTO public.notifications(user_id,kind,scope,title,payload,dedupe_key,is_test) VALUES(a,'weekly_summary','team','Teste de histórico',p,'final-test-mine',true) RETURNING id INTO mine;
  INSERT INTO public.notifications(user_id,kind,scope,title,payload,dedupe_key,is_test) VALUES(other,'weekly_summary','individual','Teste de outro usuário',jsonb_build_object('scope','individual'),'final-test-other',true) RETURNING id INTO theirs;
  -- Uma notificação realmente gravada para outra pessoa, não um UUID inexistente.
  IF EXISTS (SELECT 1 FROM public.notifications_list(100) q WHERE q.id=theirs) THEN RAISE EXCEPTION 'Leitura de terceiro permitida'; END IF;
  IF public.notifications_mark_read(ARRAY[theirs],false)<>0 THEN RAISE EXCEPTION 'Alteração de terceiro permitida'; END IF;
  IF (SELECT read_at IS NOT NULL FROM public.notifications WHERE id=theirs) THEN RAISE EXCEPTION 'Notificação de terceiro foi alterada'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications_list(100) q WHERE q.id=mine) THEN RAISE EXCEPTION 'Dono não lê própria notificação'; END IF;
  -- Perda real de função (mudanças revertidas junto com o teste).
  DELETE FROM public.user_roles WHERE user_id=a AND role IN ('admin','manager','supervisor');
  IF EXISTS (SELECT 1 FROM public.notifications_list(100) q WHERE q.id=mine) THEN RAISE EXCEPTION 'Histórico visível após perda de função'; END IF;
  IF public.notifications_mark_read(ARRAY[mine],false)<>0 THEN RAISE EXCEPTION 'Histórico alterável após perda de função'; END IF;
  -- Supervisor real, com um histórico do vínculo adicional atual.
  PERFORM set_config('request.jwt.claim.sub',supervisor::text,true);
  p := jsonb_build_object('origin_scope','branches','authorized_filial_ids',jsonb_build_array(branch),'panel',jsonb_build_object('rows','[]'::jsonb));
  INSERT INTO public.notifications(user_id,kind,scope,title,payload,dedupe_key,is_test) VALUES(supervisor,'weekly_summary','team','Teste de filial adicional',p,'final-test-branch',true) RETURNING id INTO history;
  IF NOT EXISTS (SELECT 1 FROM public.notifications_list(100) q WHERE q.id=history) THEN RAISE EXCEPTION 'Histórico autorizado não acessível'; END IF;
  UPDATE public.user_filiais SET active=false WHERE user_id=supervisor AND filial_id=branch AND active;
  IF EXISTS (SELECT 1 FROM public.notifications_list(100) q WHERE q.id=history) THEN RAISE EXCEPTION 'Histórico visível após remover filial'; END IF;
  IF public.notifications_mark_read(ARRAY[history],false)<>0 THEN RAISE EXCEPTION 'Histórico alterável após remover filial'; END IF;
  -- Restaura contexto de administrador para geração/idempotência, sem depender de cargos removidos.
  PERFORM set_config('request.jwt.claim.sub',other::text,true);
  IF public.notifications_mark_read(ARRAY[theirs],false)<>1 THEN RAISE EXCEPTION 'Dono não consegue marcar notificação'; END IF;
  IF public.notifications_mark_read(ARRAY[theirs],false)<>0 THEN RAISE EXCEPTION 'Leitura repetida alterou de novo'; END IF;
  INSERT INTO public.notifications(user_id,kind,scope,title,payload,dedupe_key,is_test) VALUES(other,'weekly_summary','individual','Duplicidade',jsonb_build_object('scope','individual'),'final-test-other',true) ON CONFLICT(user_id,dedupe_key) DO NOTHING;
  IF (SELECT count(*) FROM public.notifications WHERE user_id=other AND dedupe_key='final-test-other')<>1 THEN RAISE EXCEPTION 'Duplicidade permitida'; END IF;
  RAISE NOTICE 'Validações finais aprovadas em % ms; reversão deliberada dos registros e vínculos',extract(epoch FROM clock_timestamp()-t)*1000;
  RAISE SQLSTATE 'ZX901' USING MESSAGE='GVPS_FINAL_TEST_ROLLBACK_ONLY';
 EXCEPTION WHEN SQLSTATE 'ZX901' THEN
  IF SQLERRM <> 'GVPS_FINAL_TEST_ROLLBACK_ONLY' THEN RAISE; END IF;
  reverted := true;
 END;
 -- Qualquer outro erro propaga e impede a migração; só a sentinela exata é tratada.
 IF NOT reverted THEN RAISE EXCEPTION 'Reversão não confirmada'; END IF;
 SELECT count(*) INTO after_count FROM public.notifications;
 IF after_count<>before_count OR EXISTS(SELECT 1 FROM public.notifications WHERE dedupe_key IN ('final-test-mine','final-test-other','final-test-branch')) THEN RAISE EXCEPTION 'Registros de teste não revertidos'; END IF;
 IF NOT public.has_role(a,'admin') THEN RAISE EXCEPTION 'Cargo de teste não restaurado'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_filiais WHERE user_id=supervisor AND filial_id=branch AND active) THEN RAISE EXCEPTION 'Vínculo de teste não restaurado'; END IF;
 IF EXISTS(SELECT 1 FROM public.notification_settings WHERE email_enabled OR internal_enabled) OR EXISTS(SELECT 1 FROM cron.job WHERE jobname LIKE 'gvps-notifications-%' AND active) THEN RAISE EXCEPTION 'Disparos indevidamente ligados'; END IF;
END $tests$;