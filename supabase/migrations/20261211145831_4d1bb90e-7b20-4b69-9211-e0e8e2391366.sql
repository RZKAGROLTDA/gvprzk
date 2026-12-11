DO $$ DECLARE d text; old text; BEGIN
 d:=pg_get_functiondef('public.get_my_day_activity_detail(uuid,text,uuid,uuid)'::regprocedure);
 old:='p_filial_id uuid DEFAULT NULL::uuid)';
 IF position(old in d)=0 OR position('IF NOT t.is_self AND coalesce(array_length(v_eff,1),0) > 0 THEN' in d)=0 OR position('IF p_block = ''visit_schedules'' THEN' in d)=0 THEN RAISE EXCEPTION 'Pré-condição de detalhe ausente'; END IF;
 d:=replace(d,'FUNCTION public.get_my_day_activity_detail','FUNCTION private.get_my_day_activity_detail');
 d:=replace(d,old,'p_filial_id uuid DEFAULT NULL::uuid, p_filial_ids uuid[] DEFAULT NULL::uuid[])');
 d:=replace(d,'IF p_block = ''visit_schedules'' THEN', 'IF p_filial_ids IS NOT NULL THEN
   IF t.is_self THEN v_eff:=public.effective_filial_ids(p_filial_id); END IF;
   v_eff:=ARRAY(SELECT DISTINCT x FROM unnest(p_filial_ids) x WHERE x IS NOT NULL AND (v_eff IS NULL OR x=ANY(v_eff)));
   IF cardinality(v_eff)=0 THEN RAISE EXCEPTION ''Atividade não encontrada'' USING ERRCODE=''P0002''; END IF;
 END IF;
 IF p_block = ''visit_schedules'' THEN');
 d:=replace(d,'IF NOT t.is_self AND coalesce(array_length(v_eff,1),0) > 0 THEN','IF (NOT t.is_self OR p_filial_ids IS NOT NULL) AND coalesce(array_length(v_eff,1),0) > 0 THEN');
 EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION private.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[]) TO authenticated,service_role;
DROP FUNCTION public.get_my_day_activity_detail(uuid,text,uuid,uuid);
CREATE FUNCTION public.get_my_day_activity_detail(p_user_id uuid,p_block text,p_id uuid,p_filial_id uuid DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $$ SELECT private.get_my_day_activity_detail(p_user_id,p_block,p_id,p_filial_id,p_filial_ids) $$;
REVOKE ALL ON FUNCTION public.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[]) TO authenticated,service_role;