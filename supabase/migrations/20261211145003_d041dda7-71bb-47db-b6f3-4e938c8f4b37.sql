DO $patch$
DECLARE d text; old text; new text; sig text; predicates text[]:=ARRAY['WHERE vs.seller_id = p_user_id','WHERE f.responsible_user_id = p_user_id','WHERE tr.user_id = p_user_id','WHERE t.created_by = p_user_id']; replacements text[]:=ARRAY['WHERE vs.seller_id = p_user_id AND (p_filial_ids IS NULL OR vs.filial_id=ANY(p_filial_ids))','WHERE f.responsible_user_id = p_user_id AND (p_filial_ids IS NULL OR f.filial_id=ANY(p_filial_ids))','WHERE tr.user_id = p_user_id AND (p_filial_ids IS NULL OR tr.filial_id=ANY(p_filial_ids))','WHERE t.created_by = p_user_id AND (p_filial_ids IS NULL OR lower(trim(t.filial)) IN (SELECT lower(trim(fi.nome)) FROM public.filiais fi WHERE fi.id=ANY(p_filial_ids)))']; i integer;
BEGIN
 d:=pg_get_functiondef('public.my_day_assert_target(uuid,uuid)'::regprocedure);
 old:='AND (v_filial IS NULL OR NOT (v_filial = ANY(v_eff))) THEN';
 IF position(old in d)=0 THEN RAISE EXCEPTION 'Pré-condição my_day_assert_target ausente'; END IF;
 d:=replace(d,old,'AND (v_filial IS NULL OR NOT (v_filial = ANY(v_eff))) AND NOT EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id=p_user_id AND uf.active AND uf.filial_id=ANY(v_eff)) THEN'); EXECUTE d;

 d:=pg_get_functiondef('private.my_day_realized_count(uuid[],public.followup_activity_type,date,date)'::regprocedure);
 IF position('p_end date)' in d)=0 OR position('AND f.activity_type = p_activity' in d)=0 THEN RAISE EXCEPTION 'Pré-condição my_day_realized_count ausente'; END IF;
 d:=replace(d,'p_end date)','p_end date, p_filial_ids uuid[] DEFAULT NULL::uuid[])');
 d:=replace(d,'AND f.activity_type = p_activity','AND f.activity_type = p_activity AND (p_filial_ids IS NULL OR f.filial_id=ANY(p_filial_ids))'); EXECUTE d;
 REVOKE ALL ON FUNCTION private.my_day_realized_count(uuid[],public.followup_activity_type,date,date,uuid[]) FROM PUBLIC,anon,authenticated;
 GRANT EXECUTE ON FUNCTION private.my_day_realized_count(uuid[],public.followup_activity_type,date,date,uuid[]) TO service_role;

 FOREACH sig IN ARRAY ARRAY['public.my_day_summary_build(uuid,text)','public.my_day_details_build(uuid,text,text,integer,integer)'] LOOP
  d:=pg_get_functiondef(sig::regprocedure);
  old:=CASE WHEN sig LIKE '%summary%' THEN 'p_role text)' ELSE 'p_offset integer)' END;
  new:=CASE WHEN sig LIKE '%summary%' THEN 'p_role text, p_filial_ids uuid[] DEFAULT NULL::uuid[])' ELSE 'p_offset integer, p_filial_ids uuid[] DEFAULT NULL::uuid[])' END;
  IF position(old in d)=0 THEN RAISE EXCEPTION 'Assinatura ausente %',sig; END IF;
  d:=replace(d,old,new);
  FOR i IN 1..4 LOOP
   IF position(predicates[i] in d)=0 THEN RAISE EXCEPTION 'Predicado ausente % em %',predicates[i],sig; END IF;
   d:=replace(d,predicates[i],replacements[i]);
  END LOOP;
  IF sig LIKE '%summary%' THEN
   IF position(',v_today)' in d)=0 THEN RAISE EXCEPTION 'Contagem central ausente'; END IF;
   d:=replace(d,',v_today)',',v_today,p_filial_ids)');
  END IF;
  EXECUTE d;
 END LOOP;
 REVOKE ALL ON FUNCTION public.my_day_summary_build(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated;
 GRANT EXECUTE ON FUNCTION public.my_day_summary_build(uuid,text,uuid[]) TO service_role;
 REVOKE ALL ON FUNCTION public.my_day_details_build(uuid,text,text,integer,integer,uuid[]) FROM PUBLIC,anon,authenticated;
 GRANT EXECUTE ON FUNCTION public.my_day_details_build(uuid,text,text,integer,integer,uuid[]) TO service_role;
END $patch$;

CREATE FUNCTION private.get_my_day_user_summary(p_user_id uuid,p_filial_id uuid DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ DECLARE t record; result jsonb; ids uuid[]; s record; BEGIN
 PERFORM private.assert_active_approved_caller();
 SELECT user_id,role INTO t FROM public.my_day_assert_target(p_user_id,p_filial_id) LIMIT 1;
 SELECT user_id,role,filial_id,scope INTO s FROM public.my_day_scope() LIMIT 1;
 ids:=CASE WHEN s.scope='global' THEN CASE WHEN p_filial_id IS NULL THEN NULL ELSE ARRAY[p_filial_id] END ELSE public.effective_filial_ids(p_filial_id) END;
 IF p_filial_ids IS NOT NULL THEN ids:=ARRAY(SELECT DISTINCT x FROM unnest(p_filial_ids) x WHERE x IS NOT NULL AND (ids IS NULL OR x=ANY(ids))); END IF;
 result:=public.my_day_summary_build(t.user_id,t.role,ids);
 RETURN jsonb_set(result,'{trainings}',private.my_day_scheduled_training_block(t.user_id),true);
END $$;
REVOKE ALL ON FUNCTION private.get_my_day_user_summary(uuid,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_user_summary(uuid,uuid,uuid[]) TO authenticated,service_role;
CREATE FUNCTION public.get_my_day_user_summary(p_user_id uuid,p_filial_id uuid DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public','pg_temp'
AS $$ SELECT private.get_my_day_user_summary(p_user_id,p_filial_id,p_filial_ids) $$;
REVOKE ALL ON FUNCTION public.get_my_day_user_summary(uuid,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_user_summary(uuid,uuid,uuid[]) TO authenticated,service_role;

CREATE FUNCTION public.get_my_day_user_details(p_user_id uuid,p_block text,p_bucket text,p_limit integer DEFAULT 50,p_offset integer DEFAULT 0,p_filial_id uuid DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ DECLARE t record; ids uuid[]; s record; BEGIN
 PERFORM private.assert_active_approved_caller();
 SELECT user_id,role INTO t FROM public.my_day_assert_target(p_user_id,p_filial_id) LIMIT 1;
 SELECT user_id,role,filial_id,scope INTO s FROM public.my_day_scope() LIMIT 1;
 ids:=CASE WHEN s.scope='global' THEN CASE WHEN p_filial_id IS NULL THEN NULL ELSE ARRAY[p_filial_id] END ELSE public.effective_filial_ids(p_filial_id) END;
 IF p_filial_ids IS NOT NULL THEN ids:=ARRAY(SELECT DISTINCT x FROM unnest(p_filial_ids) x WHERE x IS NOT NULL AND (ids IS NULL OR x=ANY(ids))); END IF;
 RETURN public.my_day_details_build(t.user_id,p_block,p_bucket,p_limit,p_offset,ids);
END $$;
REVOKE ALL ON FUNCTION public.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[]) TO authenticated,service_role;

DROP FUNCTION public.get_my_day_user_summary(uuid,uuid);
DROP FUNCTION private.get_my_day_user_summary(uuid,uuid);
DROP FUNCTION public.get_my_day_user_details(uuid,text,text,integer,integer,uuid);
DROP FUNCTION public.my_day_summary_build(uuid,text);
DROP FUNCTION public.my_day_details_build(uuid,text,text,integer,integer);
DROP FUNCTION private.my_day_realized_count(uuid[],public.followup_activity_type,date,date);

DO $$ BEGIN
 IF to_regprocedure('public.get_my_day_summary()') IS NULL OR to_regprocedure('public.get_my_day_details(text,text,integer,integer)') IS NULL OR to_regprocedure('private.notification_payload(uuid,text)') IS NULL THEN RAISE EXCEPTION 'Chamada existente removida'; END IF;
 IF to_regprocedure('public.my_day_summary_build(uuid,text,uuid[])') IS NULL OR to_regprocedure('public.my_day_details_build(uuid,text,text,integer,integer,uuid[])') IS NULL THEN RAISE EXCEPTION 'Substituição incompleta'; END IF;
END $$;