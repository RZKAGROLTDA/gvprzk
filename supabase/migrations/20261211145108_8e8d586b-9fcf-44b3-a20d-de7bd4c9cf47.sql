DO $$ DECLARE d text; BEGIN
 d:=pg_get_functiondef('public.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[])'::regprocedure);
 d:=replace(d,'FUNCTION public.get_my_day_user_details','FUNCTION private.get_my_day_user_details');
 EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION private.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_user_details(uuid,text,text,integer,integer,uuid,uuid[]) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_my_day_user_details(p_user_id uuid,p_block text,p_bucket text,p_limit integer DEFAULT 50,p_offset integer DEFAULT 0,p_filial_id uuid DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $$ SELECT private.get_my_day_user_details(p_user_id,p_block,p_bucket,p_limit,p_offset,p_filial_id,p_filial_ids) $$;